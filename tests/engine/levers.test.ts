import { describe, expect, it } from "vitest";
import {
  calculateBaseCost,
  calculateBatchSavings,
  calculateCachingSavings,
  calculateCommittedCapacityDiscount,
  calculateModelDowngrade,
  calculateModelRouting,
} from "@/lib/engine";
import { EngineOptionsSchema, type EngineWorkload } from "@/lib/schemas";

const defaultOptions = EngineOptionsSchema.parse({
  calculationDate: "2026-12-13",
});

describe("Individual optimization levers", () => {
  it("calculates prompt caching for fee-free providers and marks missing write/storage inputs as incomplete", () => {
    // OpenAI gpt-6.2-sol has no cache-write or storage fees:
    // 100k * 2000 in = 200M ($400 std); 50% repeated = 100M cached ($10) + 100M uncached ($200) = $210 -> saves $190
    const openaiWorkload: EngineWorkload = {
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 100_000,
      avgInputTokens: 2_000,
      avgOutputTokens: 200,
      taskType: "chat",
      qualityRequirement: "good_enough_is_fine",
      repeatedPrefixPercent: 50,
      deferrable24hPercent: 0,
    };
    const openaiBase = calculateBaseCost({
      workload: openaiWorkload,
      options: defaultOptions,
    });
    const openaiCaching = calculateCachingSavings({
      workload: openaiWorkload,
      monthlyInputTokens: openaiBase.monthlyInputTokens,
      baselineTotalMonthlyCost: openaiBase.totalMonthlyCost,
      resolvedPricing: openaiBase.resolvedPricing,
      options: defaultOptions,
    });

    expect(openaiCaching.status).toBe("complete");
    expect(openaiCaching.isReliable).toBe(true);
    expect(openaiCaching.applicable).toBe(true);
    expect(openaiCaching.monthlySavings).toBe(190);

    // Anthropic claude-sonnet-5-5 charges $2.50/1M for cache writes.
    // Without explicit cacheWriteShareOfRepeatedPrefix -> MUST mark incomplete and return $0 with warning.
    const claudeWorkload: EngineWorkload = {
      ...openaiWorkload,
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
    };
    const claudeBase = calculateBaseCost({
      workload: claudeWorkload,
      options: defaultOptions,
    });
    const missingWriteShare = calculateCachingSavings({
      workload: claudeWorkload,
      monthlyInputTokens: claudeBase.monthlyInputTokens,
      baselineTotalMonthlyCost: claudeBase.totalMonthlyCost,
      resolvedPricing: claudeBase.resolvedPricing,
      options: defaultOptions,
    });

    expect(missingWriteShare.status).toBe("incomplete");
    expect(missingWriteShare.isReliable).toBe(false);
    expect(missingWriteShare.applicable).toBe(false);
    expect(missingWriteShare.monthlySavings).toBe(0);
    expect(missingWriteShare.warnings[0]).toContain("cacheWriteShareOfRepeatedPrefix");

    // With explicit cacheWriteShareOfRepeatedPrefix = 0.05:
    // 5M * $2.50 = $12.50 write; 95M * $0.10 = $9.50 read; 100M * $2.00 = $200 uncached -> $222 -> saves $178
    const explicitWriteOptions = EngineOptionsSchema.parse({
      calculationDate: "2026-12-13",
      caching: { cacheWriteShareOfRepeatedPrefix: 0.05 },
    });
    const explicitClaudeCaching = calculateCachingSavings({
      workload: claudeWorkload,
      monthlyInputTokens: claudeBase.monthlyInputTokens,
      baselineTotalMonthlyCost: claudeBase.totalMonthlyCost,
      resolvedPricing: claudeBase.resolvedPricing,
      options: explicitWriteOptions,
    });

    expect(explicitClaudeCaching.status).toBe("complete");
    expect(explicitClaudeCaching.isReliable).toBe(true);
    expect(explicitClaudeCaching.cacheWriteCost).toBe(12.5);
    expect(explicitClaudeCaching.cacheReadCost).toBe(9.5);
    expect(explicitClaudeCaching.monthlySavings).toBe(178);
  });

  it("marks missing Gemini 3.8 Flash cache-storage duration as incomplete and computes exact storage fee when provided", () => {
    // Gemini 3.8 Flash (2026-12-13 intro): $0.75/1M in, $0.075/1M cached, $0.50/1M/hr storage
    // 100k req * 10,000 in = 1,000M input tokens ($750 standard input)
    // 50% prefix = 5,000 tokens/req; 500M cached tokens ($37.50) + 500M uncached ($375)
    const flashWorkload: EngineWorkload = {
      provider: "google",
      modelId: "gemini-3.8-flash",
      monthlyRequests: 100_000,
      avgInputTokens: 10_000,
      avgOutputTokens: 200,
      taskType: "classification_extraction",
      qualityRequirement: "good_enough_is_fine",
      repeatedPrefixPercent: 50,
      deferrable24hPercent: 0,
    };
    const flashBase = calculateBaseCost({
      workload: flashWorkload,
      options: defaultOptions,
    });

    // Missing cacheStorageHoursPerMonth -> incomplete, $0 savings, explicit warning
    const missingStorage = calculateCachingSavings({
      workload: flashWorkload,
      monthlyInputTokens: flashBase.monthlyInputTokens,
      baselineTotalMonthlyCost: flashBase.totalMonthlyCost,
      resolvedPricing: flashBase.resolvedPricing,
      options: defaultOptions,
    });
    expect(missingStorage.status).toBe("incomplete");
    expect(missingStorage.isReliable).toBe(false);
    expect(missingStorage.applicable).toBe(false);
    expect(missingStorage.monthlySavings).toBe(0);
    expect(missingStorage.warnings[0]).toContain("cacheStorageHoursPerMonth");

    // Explicit 720 hours/month storage:
    // Storage = (5,000 / 1,000,000) * $0.50 * 720 = 0.005 * 360 = $1.80
    // Optimized input = $375 + $37.50 + $1.80 = $414.30 -> Savings = $750 - $414.30 = $335.70
    const withStorage = calculateCachingSavings({
      workload: flashWorkload,
      monthlyInputTokens: flashBase.monthlyInputTokens,
      baselineTotalMonthlyCost: flashBase.totalMonthlyCost,
      resolvedPricing: flashBase.resolvedPricing,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        caching: { cacheStorageHoursPerMonth: 720 },
      }),
    });
    expect(withStorage.status).toBe("complete");
    expect(withStorage.isReliable).toBe(true);
    expect(withStorage.cacheStorageCost).toBe(1.8);
    expect(withStorage.optimizedInputCost).toBe(414.3);
    expect(withStorage.monthlySavings).toBe(335.7);
  });

  it("skips prompt caching when prefix is below Gemini 4 implicit minimum (4,096 tokens) or rate is unknown", () => {
    const shortPrefixWorkload: EngineWorkload = {
      provider: "google",
      modelId: "gemini-4-carbon",
      monthlyRequests: 100_000,
      avgInputTokens: 2_000,
      avgOutputTokens: 200,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 50,
      deferrable24hPercent: 0,
    };
    const shortBase = calculateBaseCost({
      workload: shortPrefixWorkload,
      options: defaultOptions,
    });
    const shortCache = calculateCachingSavings({
      workload: shortPrefixWorkload,
      monthlyInputTokens: shortBase.monthlyInputTokens,
      baselineTotalMonthlyCost: shortBase.totalMonthlyCost,
      resolvedPricing: shortBase.resolvedPricing,
      options: defaultOptions,
    });
    expect(shortCache.status).toBe("unavailable");
    expect(shortCache.applicable).toBe(false);
    expect(shortCache.monthlySavings).toBe(0);

    const unknownCacheWorkload: EngineWorkload = {
      provider: "mistral",
      modelId: "mistral-small-2603",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "classification_extraction",
      qualityRequirement: "good_enough_is_fine",
      repeatedPrefixPercent: 80,
      deferrable24hPercent: 0,
    };
    const unknownBase = calculateBaseCost({
      workload: unknownCacheWorkload,
      options: defaultOptions,
    });
    const unknownCache = calculateCachingSavings({
      workload: unknownCacheWorkload,
      monthlyInputTokens: unknownBase.monthlyInputTokens,
      baselineTotalMonthlyCost: unknownBase.totalMonthlyCost,
      resolvedPricing: unknownBase.resolvedPricing,
      options: defaultOptions,
    });
    expect(unknownCache.status).toBe("unavailable");
    expect(unknownCache.isReliable).toBe(false);
    expect(unknownCache.warnings.length).toBeGreaterThan(0);
    expect(unknownCache.monthlySavings).toBe(0);
  });

  it("calculates batch savings accurately and avoids assuming 50% for Together AI, DeepSeek, or gpt-6-luna", () => {
    const openaiWorkload: EngineWorkload = {
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 40,
    };
    const openaiBase = calculateBaseCost({
      workload: openaiWorkload,
      options: defaultOptions,
    });
    const openaiBatch = calculateBatchSavings({
      workload: openaiWorkload,
      monthlyInputTokens: openaiBase.monthlyInputTokens,
      monthlyOutputTokens: openaiBase.monthlyOutputTokens,
      baselineTotalMonthlyCost: openaiBase.totalMonthlyCost,
      resolvedPricing: openaiBase.resolvedPricing,
    });
    expect(openaiBatch.applicable).toBe(true);
    expect(openaiBatch.monthlySavings).toBe(320);

    const togetherWorkload: EngineWorkload = {
      ...openaiWorkload,
      provider: "together",
      modelId: "Qwen/Qwen4-Max",
      deferrable24hPercent: 100,
    };
    const togetherBase = calculateBaseCost({
      workload: togetherWorkload,
      options: defaultOptions,
    });
    const togetherBatch = calculateBatchSavings({
      workload: togetherWorkload,
      monthlyInputTokens: togetherBase.monthlyInputTokens,
      monthlyOutputTokens: togetherBase.monthlyOutputTokens,
      baselineTotalMonthlyCost: togetherBase.totalMonthlyCost,
      resolvedPricing: togetherBase.resolvedPricing,
    });
    expect(togetherBatch.applicable).toBe(false);
    expect(togetherBatch.monthlySavings).toBe(0);

    const lunaWorkload: EngineWorkload = {
      ...openaiWorkload,
      provider: "openai",
      modelId: "gpt-6-luna",
      deferrable24hPercent: 100,
    };
    const lunaBase = calculateBaseCost({
      workload: lunaWorkload,
      options: defaultOptions,
    });
    const lunaBatch = calculateBatchSavings({
      workload: lunaWorkload,
      monthlyInputTokens: lunaBase.monthlyInputTokens,
      monthlyOutputTokens: lunaBase.monthlyOutputTokens,
      baselineTotalMonthlyCost: lunaBase.totalMonthlyCost,
      resolvedPricing: lunaBase.resolvedPricing,
    });
    expect(lunaBatch.applicable).toBe(false);
    expect(lunaBatch.monthlySavings).toBe(0);
  });

  it("enforces quality-tier restrictions, excludes deprecated models, and caps alternatives at 3", () => {
    const highQualityWorkload: EngineWorkload = {
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 0,
    };

    const base = calculateBaseCost({
      workload: highQualityWorkload,
      options: defaultOptions,
    });
    const downgrade = calculateModelDowngrade({
      workload: highQualityWorkload,
      baseline: base,
      options: defaultOptions,
    });

    expect(downgrade.applicable).toBe(true);
    expect(downgrade.alternatives.length).toBeLessThanOrEqual(3);
    expect(downgrade.alternatives.length).toBeGreaterThanOrEqual(1);

    for (let i = 1; i < downgrade.alternatives.length; i += 1) {
      expect(downgrade.alternatives[i]!.monthlyEstimatedCost).toBeGreaterThanOrEqual(
        downgrade.alternatives[i - 1]!.monthlyEstimatedCost
      );
    }

    for (const alt of downgrade.alternatives) {
      expect(alt.tier).toBe("high");
      expect(alt.modelId).not.toBe("gemini-4-argon");
      expect(alt.estimatedMonthlySavings).toBeGreaterThan(0);
    }
  });

  it("enforces quality/availability/task/context rules for routing and rejects invalid secondary models", () => {
    const workload: EngineWorkload = {
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "classification_extraction",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 0,
    };
    const base = calculateBaseCost({
      workload,
      options: defaultOptions,
    });

    // Default 0% split -> never invents a routing percentage
    const unconfiguredRouting = calculateModelRouting({
      workload,
      workloadKey: "workload-1",
      baseline: base,
      options: defaultOptions,
    });
    expect(unconfiguredRouting.applicable).toBe(false);
    expect(unconfiguredRouting.routingPercentage).toBe(0);
    expect(unconfiguredRouting.monthlySavings).toBe(0);

    // Explicit 60% routing honoring qualityRequirement ("high"):
    // Cheapest "high" model supporting classification is mistral-large-4:
    //   100M * $0.70 + 20M * $2.10 = $70 + $42 = $112
    // Primary gpt-6.2-astra: 40% * $1,600 = $640; Secondary: 60% * $112 = $67.20
    // Routed = $707.20; Savings = $1,600 - $707.20 = $892.80
    const configuredRouting = calculateModelRouting({
      workload,
      workloadKey: "workload-1",
      baseline: base,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        routing: { splitPercentByTask: { classification_extraction: 60 } },
      }),
    });
    expect(configuredRouting.applicable).toBe(true);
    expect(configuredRouting.secondaryPortion?.modelId).toBe("mistral-large-4");
    expect(configuredRouting.secondaryPortion?.tier).toBe("high");
    expect(configuredRouting.primaryPortion?.monthlyCost).toBe(640);
    expect(configuredRouting.secondaryPortion?.monthlyCost).toBe(67.2);
    expect(configuredRouting.routedMonthlyCost).toBe(707.2);
    expect(configuredRouting.monthlySavings).toBe(892.8);

    // Invalid secondary model: below quality floor (gpt-6-luna is economical < high)
    const invalidQualitySecondary = calculateModelRouting({
      workload,
      workloadKey: "workload-1",
      baseline: base,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        routing: {
          defaultSplitPercent: 50,
          secondaryModel: { provider: "openai", modelId: "gpt-6-luna" },
        },
      }),
    });
    expect(invalidQualitySecondary.applicable).toBe(false);
    expect(invalidQualitySecondary.eligibleForRouting).toBe(false);
    expect(invalidQualitySecondary.monthlySavings).toBe(0);
    expect(invalidQualitySecondary.reason).toContain('quality floor');

    // Invalid secondary model: deprecated gemini-4-argon
    const deprecatedSecondary = calculateModelRouting({
      workload,
      workloadKey: "workload-1",
      baseline: base,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        routing: {
          defaultSplitPercent: 50,
          secondaryModel: { provider: "google", modelId: "gemini-4-argon" },
        },
      }),
    });
    expect(deprecatedSecondary.applicable).toBe(false);
    expect(deprecatedSecondary.eligibleForRouting).toBe(false);
    expect(deprecatedSecondary.reason).toContain("deprecated");
  });

  it("applies configurable Meterline committed-capacity discount once", () => {
    const defaultDiscount = calculateCommittedCapacityDiscount({
      eligibleSpendBeforeDiscount: 500,
      provider: "openai",
      options: defaultOptions,
    });
    expect(defaultDiscount.applicable).toBe(true);
    expect(defaultDiscount.discountRate).toBe(0.2);
    expect(defaultDiscount.monthlyDiscountAmount).toBe(100);
    expect(defaultDiscount.monthlyCostAfterDiscount).toBe(400);

    const customDiscount = calculateCommittedCapacityDiscount({
      eligibleSpendBeforeDiscount: 500,
      provider: "openai",
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        committedCapacity: { enabled: true, discountRate: 0.15 },
      }),
    });
    expect(customDiscount.monthlyDiscountAmount).toBe(75);
    expect(customDiscount.monthlyCostAfterDiscount).toBe(425);
  });

  it("changes downgrade suitability across must_stay_frontier, good_enough_is_fine, cheapest_that_works, task types, and Together AI open-weight", () => {
    const frontierWorkload: EngineWorkload = {
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 0,
    };

    const frontierBase = calculateBaseCost({
      workload: frontierWorkload,
      options: defaultOptions,
    });
    const frontierDowngrade = calculateModelDowngrade({
      workload: frontierWorkload,
      baseline: frontierBase,
      options: defaultOptions,
    });
    expect(frontierDowngrade.applicable).toBe(true);
    for (const alt of frontierDowngrade.alternatives) {
      expect(alt.tier).toBe("high");
    }

    // "good_enough_is_fine" permits balanced mid-tier models too, excluding economical models
    const goodEnoughDowngrade = calculateModelDowngrade({
      workload: { ...frontierWorkload, qualityRequirement: "good_enough_is_fine" },
      baseline: frontierBase,
      options: defaultOptions,
    });
    expect(goodEnoughDowngrade.applicable).toBe(true);
    expect(
      goodEnoughDowngrade.alternatives.some((alt) => alt.tier === "balanced")
    ).toBe(true);
    for (const alt of goodEnoughDowngrade.alternatives) {
      expect(alt.tier).not.toBe("economical");
    }

    // "cheapest_that_works" on code_generation excludes non-coding lightweight models (gpt-6-luna, ministral-3b-2512)
    // and considers task-capable economical/hosted open-weight models like Qwen/Qwen3.5-9B or deepseek-flash
    const cheapestCodeDowngrade = calculateModelDowngrade({
      workload: {
        ...frontierWorkload,
        taskType: "code_generation",
        qualityRequirement: "cheapest_that_works",
      },
      baseline: frontierBase,
      options: { ...defaultOptions, maxAlternativesPerWorkload: 3 },
    });
    expect(cheapestCodeDowngrade.applicable).toBe(true);
    const codeIds = cheapestCodeDowngrade.alternatives.map((a) => a.modelId);
    expect(codeIds).not.toContain("gpt-6-luna");
    expect(codeIds).not.toContain("ministral-3b-2512");
    expect(
      cheapestCodeDowngrade.alternatives.some((a) => a.provider === "together" || a.tier === "economical")
    ).toBe(true);
  });
});
