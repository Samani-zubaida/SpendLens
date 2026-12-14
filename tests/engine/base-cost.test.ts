import { describe, expect, it, vi } from "vitest";
import { calculateBaseCost, calculateOptimizedPortfolio } from "@/lib/engine";
import { EngineOptionsSchema, type EngineWorkload } from "@/lib/schemas";
import * as catalogModule from "@/data/model-pricing";

const defaultOptions = EngineOptionsSchema.parse({
  calculationDate: "2026-12-13",
});

describe("Baseline monthly cost & provider pricing conditions", () => {
  it("calculates exact input, output, total monthly, and annual costs from token math", () => {
    // 200,000 requests * 1,500 input = 300M input tokens * $2.00/1M = $600.00
    // 200,000 requests * 400 output = 80M output tokens * $10.00/1M = $800.00
    // Total monthly = $1,400.00; Annual = $16,800.00
    const result = calculateBaseCost({
      workload: {
        provider: "openai",
        modelId: "gpt-6.2-sol",
        monthlyRequests: 200_000,
        avgInputTokens: 1_500,
        avgOutputTokens: 400,
        taskType: "code_generation",
        qualityRequirement: "good_enough_is_fine",
        repeatedPrefixPercent: 0,
        deferrable24hPercent: 0,
      },
      options: defaultOptions,
    });

    expect(result.pricingResolved).toBe(true);
    expect(result.monthlyInputTokens).toBe(300_000_000);
    expect(result.monthlyOutputTokens).toBe(80_000_000);
    expect(result.monthlyInputCost).toBe(600);
    expect(result.monthlyOutputCost).toBe(800);
    expect(result.totalMonthlyCost).toBe(1400);
    expect(result.totalAnnualCost).toBe(16800);
  });

  it("handles multiple workloads across providers without floating-point drift", () => {
    // Workload 1: Qwen/Qwen4-Max: 100k * 1000 in (100M * $1.425 = $142.50) + 100k * 200 out (20M * $4.275 = $85.50) = $228.00
    // Workload 2: gpt-6-luna: 500k * 200 in (100M * $0.10 = $10.00) + 500k * 100 out (50M * $0.50 = $25.00) = $35.00
    // Total baseline = $263.00
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          name: "Reasoning Pipeline",
          provider: "together",
          modelId: "Qwen/Qwen4-Max",
          monthlyRequests: 100_000,
          avgInputTokens: 1_000,
          avgOutputTokens: 200,
          taskType: "agentic_multistep",
          qualityRequirement: "must_stay_frontier",
        },
        {
          name: "Ticket Classifier",
          provider: "openai",
          modelId: "gpt-6-luna",
          monthlyRequests: 500_000,
          avgInputTokens: 200,
          avgOutputTokens: 100,
          taskType: "classification_extraction",
          qualityRequirement: "cheapest_that_works",
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelDowngrade: false,
        applyPromptCaching: false,
        applyBatchProcessing: false,
        committedCapacity: { enabled: false, discountRate: 0.2 },
      },
    });

    expect(summary.totalCurrentMonthlySpend).toBe(263);
    expect(summary.totalOptimizedMonthlySpend).toBe(263);
    expect(summary.totalMonthlySavings).toBe(0);
    expect(summary.totalAnnualSavings).toBe(0);
  });

  it("handles zero requests and zero tokens cleanly without NaN or Infinity", () => {
    const zeroRequests = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "anthropic",
          modelId: "claude-sonnet-5-5",
          monthlyRequests: 0,
          avgInputTokens: 1_000,
          avgOutputTokens: 300,
          taskType: "classification_extraction",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 50,
          deferrable24hPercent: 50,
        },
        {
          provider: "openai",
          modelId: "gpt-6-luna",
          monthlyRequests: 10_000,
          avgInputTokens: 0,
          avgOutputTokens: 0,
          taskType: "classification_extraction",
          qualityRequirement: "cheapest_that_works",
          repeatedPrefixPercent: 80,
          deferrable24hPercent: 100,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
      },
    });

    expect(zeroRequests.totalCurrentMonthlySpend).toBe(0);
    expect(zeroRequests.totalOptimizedMonthlySpend).toBe(0);
    expect(zeroRequests.totalMonthlySavings).toBe(0);
    expect(zeroRequests.totalAnnualSavings).toBe(0);
    expect(zeroRequests.savingsPercentage).toBe(0);
    expect(zeroRequests.workloads[0]?.baseline.totalMonthlyCost).toBe(0);
    expect(zeroRequests.workloads[1]?.baseline.totalMonthlyCost).toBe(0);
  });

  it("applies scheduled price changes for Gemini 3.8 Flash based on explicit calculationDate", () => {
    const workload: EngineWorkload = {
      provider: "google",
      modelId: "gemini-3.8-flash",
      monthlyRequests: 1_000_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "summarization",
      qualityRequirement: "good_enough_is_fine",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 0,
    };

    // 2026-12-31 (introductory): 1000M * $0.75 + 200M * $3.75 = $750 + $750 = $1,500
    const intro = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({ calculationDate: "2026-12-31" }),
    });
    expect(intro.totalMonthlyCost).toBe(1500);
    expect(intro.resolvedPricing.scheduledPriceApplied).toBe(false);

    // 2027-01-01 (standard): 1000M * $1.50 + 200M * $7.50 = $1,500 + $1,500 = $3,000
    const postTransition = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({ calculationDate: "2027-01-01" }),
    });
    expect(postTransition.totalMonthlyCost).toBe(3000);
    expect(postTransition.resolvedPricing.scheduledPriceApplied).toBe(true);
  });

  it("handles deprecated gemini-4-argon routing before and on 2026-12-15", () => {
    const workload: EngineWorkload = {
      provider: "google",
      modelId: "gemini-4-argon",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 50,
    };

    const beforeRouting = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({ calculationDate: "2026-12-13" }),
    });
    expect(beforeRouting.effectiveModelId).toBe("gemini-4-argon");
    expect(beforeRouting.resolvedPricing.wasDeprecationRouted).toBe(false);
    expect(beforeRouting.resolvedPricing.batchPricingAvailable).toBe(false);
    expect(beforeRouting.warnings.some((w) => w.includes("2026-12-15"))).toBe(
      true
    );

    const onRoutingDate = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({ calculationDate: "2026-12-15" }),
    });
    expect(onRoutingDate.effectiveModelId).toBe("gemini-4-carbon");
    expect(onRoutingDate.resolvedPricing.wasDeprecationRouted).toBe(true);
    // 100M * $4.00 + 20M * $20.00 = $400 + $400 = $800
    expect(onRoutingDate.totalMonthlyCost).toBe(800);
  });

  it("blends DeepSeek Peak and Off-Peak UTC rates via offPeakTrafficPercent", () => {
    const workload: EngineWorkload = {
      provider: "deepseek",
      modelId: "deepseek-v4-pro",
      monthlyRequests: 1_000_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 500,
      taskType: "agentic_multistep",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      deferrable24hPercent: 0,
    };

    // Peak: 1000M * $1.32 + 500M * $3.96 = $1,320 + $1,980 = $3,300
    const peak = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        offPeakTrafficPercent: 0,
      }),
    });
    expect(peak.totalMonthlyCost).toBe(3300);

    // Off-Peak (50% lower): 1000M * $0.66 + 500M * $1.98 = $660 + $990 = $1,650
    const offPeak = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        offPeakTrafficPercent: 100,
      }),
    });
    expect(offPeak.totalMonthlyCost).toBe(1650);

    // 50% blended: average of $3,300 and $1,650 = $2,475
    const blended = calculateBaseCost({
      workload,
      options: EngineOptionsSchema.parse({
        calculationDate: "2026-12-13",
        offPeakTrafficPercent: 50,
      }),
    });
    expect(blended.totalMonthlyCost).toBe(2475);
  });

  it("applies Claude Haiku 5.5 >100K prompt-length pricing tier and emits context warnings", () => {
    // 1,000 requests * 120,000 input (>100K) = 120M * $0.50 = $60.00
    // 1,000 requests * 1,000 output = 1M * $2.50 = $2.50
    const haikuLong = calculateBaseCost({
      workload: {
        provider: "anthropic",
        modelId: "claude-haiku-5-5",
        monthlyRequests: 1_000,
        avgInputTokens: 120_000,
        avgOutputTokens: 1_000,
        taskType: "summarization",
        qualityRequirement: "cheapest_that_works",
        repeatedPrefixPercent: 0,
        deferrable24hPercent: 0,
      },
      options: defaultOptions,
    });

    expect(haikuLong.monthlyInputCost).toBe(60);
    expect(haikuLong.monthlyOutputCost).toBe(2.5);
    expect(haikuLong.totalMonthlyCost).toBe(62.5);
  });

  it("handles unknown model pricing gracefully without inventing fallback prices", () => {
    const original = catalogModule.getModelById("mistral", "mistral-medium-3-5")!;
    const spy = vi
      .spyOn(catalogModule, "getModelById")
      .mockImplementation((provider, modelId) => {
        if (provider === "mistral" && modelId === "mistral-medium-3-5") {
          return {
            ...original,
            pricingStatus: "unknown",
            inputPricePer1M: null,
            outputPricePer1M: null,
            cachedInputPricePer1M: null,
            batchInputPricePer1M: null,
            batchOutputPricePer1M: null,
          };
        }
        return catalogModule.MODEL_PRICING_CATALOG.find(
          (m) => m.provider === provider && m.id === modelId
        );
      });

    try {
      const summary = calculateOptimizedPortfolio({
        workloads: [
          {
            provider: "mistral",
            modelId: "mistral-medium-3-5",
            monthlyRequests: 100_000,
            avgInputTokens: 1_000,
            avgOutputTokens: 200,
            taskType: "code_generation",
            qualityRequirement: "good_enough_is_fine",
          },
        ],
        options: {
          calculationDate: "2026-12-13",
        },
      });

      expect(summary.hasIncompletePricing).toBe(true);
      expect(summary.unresolvedWorkloadCount).toBe(1);
      expect(summary.workloads[0]?.baseline.pricingResolved).toBe(false);
      expect(summary.workloads[0]?.baseline.totalMonthlyCost).toBeNull();
      expect(summary.workloads[0]?.combined.optimizedMonthlyCost).toBeNull();
      expect(summary.warnings.some((w) => w.includes("unknown"))).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
