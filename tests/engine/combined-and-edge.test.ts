import { describe, expect, it } from "vitest";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import { EngineAnalysisInputSchema } from "@/lib/schemas";

describe("Combined optimization, stacking compatibility, routing/downgrade, and boundaries", () => {
  it("uses mutually exclusive buckets on OpenAI (stacking unsupported) without double-counting", () => {
    // OpenAI gpt-6.2-sol (Batch + Caching explicitly unsupported by OpenAI):
    // 100k * 2000 in ($400) + 100k * 500 out ($500) -> Baseline = $900
    // 40% Batch bucket = $180; 60% Realtime+Caching bucket = $426 -> Post-Step2 = $606
    // Meterline 20% = $121.20 -> Optimized = $484.80; Savings = $415.20; Annual = $4,982.40
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 100_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 500,
          taskType: "code_generation",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 50,
          deferrable24hPercent: 40,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelDowngrade: false,
      },
    });

    const w = summary.workloads[0]!;
    expect(w.baseline.resolvedPricing.cachingBatchCompatibility).toBe("unsupported");
    expect(w.combined.stackingMode).toBe("mutually_exclusive_buckets");
    expect(w.combined.costAfterTokenOptimizations).toBe(606);
    expect(w.combined.committedCapacity.monthlyDiscountAmount).toBe(121.2);
    expect(summary.totalOptimizedMonthlySpend).toBe(484.8);
    expect(summary.totalMonthlySavings).toBe(415.2);
    expect(summary.totalAnnualSavings).toBe(4982.4);
  });

  it("uses mutually exclusive buckets when caching/batch compatibility is unknown (Mistral)", () => {
    // Mistral Large 4: $0.70/1M in, $2.10/1M out, $0.07/1M cached; Batch 50% ($0.35 in / $1.05 out)
    // 100k req * 1000 in (100M * $0.70 = $70) + 100k req * 200 out (20M * $2.10 = $42) -> Baseline = $112
    // Standalone Caching (50% = 50M @ $0.07 = $3.50 + 50M @ $0.70 = $35 + $42 out = $80.50 -> saves $31.50)
    // Standalone Batch (40% = 0.4 * $112 * 0.5 = $22.40 savings)
    // Compatibility is "unknown" -> mutually exclusive buckets:
    //   - 40% Batch bucket = 0.4 * $56 = $22.40
    //   - 60% Realtime+Caching bucket = 0.6 * $80.50 = $48.30
    //   - Post-Step2 = $22.40 + $48.30 = $70.70
    //   - Meterline 20% = $14.14 -> Final = $56.56
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "mistral",
          modelId: "mistral-large-4",
          monthlyRequests: 100_000,
          avgInputTokens: 1_000,
          avgOutputTokens: 200,
          taskType: "agentic_multistep",
          qualityRequirement: "must_stay_frontier",
          repeatedPrefixPercent: 50,
          deferrable24hPercent: 40,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelDowngrade: false,
      },
    });

    const w = summary.workloads[0]!;
    expect(w.baseline.resolvedPricing.cachingBatchCompatibility).toBe("unknown");
    expect(w.combined.stackingMode).toBe("mutually_exclusive_buckets");
    expect(w.combined.costAfterTokenOptimizations).toBe(70.7);
    expect(w.combined.committedCapacity.monthlyDiscountAmount).toBe(14.14);
    expect(summary.totalOptimizedMonthlySpend).toBe(56.56);
    expect(summary.totalMonthlySavings).toBe(55.44);
  });

  it("stacks Anthropic prompt caching and 50% Batch discount cleanly with explicit write config", () => {
    // Anthropic claude-sonnet-5-5 with cacheWriteShareOfRepeatedPrefix: 0.05:
    // 100k * 2000 in ($400) + 100k * 500 out ($500) -> Baseline = $900
    // Caching input = 100M*$2 + 5M*$2.50 + 95M*$0.10 = $222
    // 100% deferrable (Anthropic stacks 50% Batch): 0.5 * $222 + 0.5 * $500 = $111 + $250 = $361
    // Meterline 20% = $72.20 -> Final = $288.80; Savings = $611.20
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "anthropic",
          modelId: "claude-sonnet-5-5",
          monthlyRequests: 100_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 500,
          taskType: "code_generation",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 50,
          deferrable24hPercent: 100,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelDowngrade: false,
        caching: {
          cacheWriteShareOfRepeatedPrefix: 0.05,
        },
      },
    });

    const w = summary.workloads[0]!;
    expect(w.baseline.resolvedPricing.cachingBatchCompatibility).toBe("supported");
    expect(w.combined.stackingMode).toBe("caching_and_batch_stacked");
    expect(w.combined.costAfterTokenOptimizations).toBe(361);
    expect(w.combined.committedCapacity.monthlyDiscountAmount).toBe(72.2);
    expect(summary.totalOptimizedMonthlySpend).toBe(288.8);
    expect(summary.totalMonthlySavings).toBe(611.2);
  });

  it("propagates incomplete caching warnings when write/storage parameters are omitted", () => {
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "anthropic",
          modelId: "claude-opus-5-5",
          monthlyRequests: 50_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 300,
          taskType: "agentic_multistep",
          qualityRequirement: "must_stay_frontier",
          repeatedPrefixPercent: 75,
          deferrable24hPercent: 0,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelDowngrade: false,
      },
    });

    const w = summary.workloads[0]!;
    expect(summary.hasIncompleteCachingCalculations).toBe(true);
    expect(w.standaloneLevers.promptCaching.status).toBe("incomplete");
    expect(w.standaloneLevers.promptCaching.isReliable).toBe(false);
    expect(w.standaloneLevers.promptCaching.monthlySavings).toBe(0);
    expect(w.combined.stackingMode).toBe("none");
    expect(summary.warnings.some((msg) => msg.includes("cacheWriteShareOfRepeatedPrefix"))).toBe(
      true
    );
  });

  it("respects applyModelRouting=false and keeps routing mutually exclusive with downgrade", () => {
    const routingDisabled = calculateOptimizedPortfolio({
      workloads: [
        {
          provider: "openai",
          modelId: "gpt-6.2-astra",
          monthlyRequests: 100_000,
          avgInputTokens: 1_000,
          avgOutputTokens: 200,
          taskType: "classification_extraction",
          qualityRequirement: "must_stay_frontier",
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        applyModelRouting: false,
        routing: {
          splitPercentByTask: { classification_extraction: 50 },
        },
      },
    });

    const w = routingDisabled.workloads[0]!;
    expect(w.combined.activeModelStrategy).toBe("downgraded");
    expect(w.combined.selectedSecondaryModel).toBeNull();
  });

  it("produces identical deterministic results across repeated invocations", () => {
    const input = {
      workloads: [
        {
          provider: "google" as const,
          modelId: "gemini-3.8-flash",
          monthlyRequests: 350_000,
          avgInputTokens: 1_200,
          avgOutputTokens: 300,
          taskType: "classification_extraction" as const,
          qualityRequirement: "good_enough_is_fine" as const,
          repeatedPrefixPercent: 45,
          deferrable24hPercent: 30,
        },
      ],
      options: {
        calculationDate: "2026-12-13",
        caching: {
          cacheStorageHoursPerMonth: 720,
        },
        routing: {
          splitPercentByTask: { classification_extraction: 25 },
        },
      },
    };

    expect(calculateOptimizedPortfolio(input)).toEqual(
      calculateOptimizedPortfolio(input)
    );
  });

  it("rejects invalid and out-of-bounds inputs via Zod validation", () => {
    expect(() =>
      calculateOptimizedPortfolio({
        workloads: [],
        options: { calculationDate: "2026-12-13" },
      })
    ).toThrow();

    expect(() =>
      calculateOptimizedPortfolio({
        workloads: [
          {
            provider: "openai",
            modelId: "gpt-6.2-sol",
            monthlyRequests: -10,
            avgInputTokens: 1_000,
            avgOutputTokens: 200,
            taskType: "coding",
            qualityRequirement: "balanced",
          },
        ],
        options: { calculationDate: "2026-12-13" },
      })
    ).toThrow();

    expect(() =>
      calculateOptimizedPortfolio({
        workloads: [
          {
            provider: "openai",
            modelId: "gpt-6.2-sol",
            monthlyRequests: 100,
            avgInputTokens: 1_000,
            avgOutputTokens: 200,
            taskType: "coding",
            qualityRequirement: "balanced",
            repeatedPrefixPercent: 105,
          },
        ],
        options: { calculationDate: "2026-12-13" },
      })
    ).toThrow();

    expect(() =>
      calculateOptimizedPortfolio({
        workloads: [
          {
            provider: "openai",
            modelId: "claude-opus-5-5",
            monthlyRequests: 100,
            avgInputTokens: 1_000,
            avgOutputTokens: 200,
            taskType: "code_generation",
            qualityRequirement: "must_stay_frontier",
          },
        ],
        options: { calculationDate: "2026-12-13" },
      })
    ).toThrow();

    expect(
      EngineAnalysisInputSchema.safeParse({
        workloads: [
          {
            provider: "openai",
            modelId: "gpt-6.2-sol",
            monthlyRequests: 100,
            avgInputTokens: 1_000,
            avgOutputTokens: 200,
            taskType: "coding",
            qualityRequirement: "balanced",
          },
        ],
        options: { calculationDate: "2026-02-30" },
      }).success
    ).toBe(false);
  });
});
