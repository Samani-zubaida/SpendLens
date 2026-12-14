import { describe, expect, it } from "vitest";
import { createDefaultEngineOptions } from "@/components/calculator/storage";
import { buildDashboardViewModel } from "@/components/dashboard/dashboard-selectors";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import type { PortfolioOptimizationSummary } from "@/types/engine";

describe("Phase 5 dashboard selectors, thresholds, charts, and incomplete pricing", () => {
  it("derives KPIs, non-overlapping chart datasets, and workload alternatives strictly from engine output", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          id: "wl-support",
          name: "Customer Support",
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 100_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 500,
          taskType: "chat",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 40,
          deferrable24hPercent: 30,
        },
        {
          id: "wl-coding",
          name: "Code Review",
          provider: "anthropic",
          modelId: "claude-opus-5-5",
          monthlyRequests: 25_000,
          avgInputTokens: 4_000,
          avgOutputTokens: 1_000,
          taskType: "code_generation",
          qualityRequirement: "must_stay_frontier",
          repeatedPrefixPercent: 0,
          deferrable24hPercent: 0,
        },
      ],
      options,
    });

    const view = buildDashboardViewModel(summary);

    // KPIs mirror engine summary 1:1
    expect(view.kpis.totalCurrentMonthlySpend).toBe(
      summary.totalCurrentMonthlySpend
    );
    expect(view.kpis.totalOptimizedMonthlySpend).toBe(
      summary.totalOptimizedMonthlySpend
    );
    expect(view.kpis.totalMonthlySavings).toBe(summary.totalMonthlySavings);
    expect(view.kpis.totalAnnualSavings).toBe(summary.totalAnnualSavings);
    expect(view.kpis.savingsPercentage).toBe(summary.savingsPercentage);

    // Chart 1: Current vs. Optimized
    expect(view.charts.spendComparison).toEqual([
      { name: "Current Spend", amount: summary.totalCurrentMonthlySpend },
      { name: "Optimized Spend", amount: summary.totalOptimizedMonthlySpend },
    ]);

    // Chart 2: Non-overlapping combined stages sum to totalMonthlySavings (within 2dp rounding)
    const stageSum = view.charts.combinedLeverContribution.reduce(
      (acc, point) => acc + point.savings,
      0
    );
    expect(stageSum).toBeCloseTo(summary.totalMonthlySavings, 1);

    // Chart 3: Per-workload bar points match engine breakdown
    expect(view.charts.perWorkloadComparison).toHaveLength(2);
    expect(view.charts.perWorkloadComparison[0]).toMatchObject({
      name: "Customer Support",
      currentCost: summary.workloads[0]?.baseline.totalMonthlyCost,
      optimizedCost: summary.workloads[0]?.combined.optimizedMonthlyCost,
    });

    // Each workload provides up to 3 engine alternatives and strategy badges
    expect(view.workloads[0]?.alternatives.length).toBeLessThanOrEqual(3);
    expect(view.workloads[0]?.appliedStrategies.length).toBeGreaterThan(0);
    expect(view.workloads[0]?.explanations.length).toBeGreaterThan(0);
  });

  it("shows prominent Meterline committed-capacity opportunity banner when monthly savings exceed $1,000", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          id: "wl-large",
          name: "Enterprise Reasoning",
          provider: "openai",
          modelId: "gpt-6.2-astra",
          monthlyRequests: 2_000_000,
          avgInputTokens: 3_000,
          avgOutputTokens: 1_000,
          taskType: "agentic_multistep",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 50,
          deferrable24hPercent: 20,
        },
      ],
      options,
    });

    expect(summary.totalMonthlySavings).toBeGreaterThan(1000);
    const view = buildDashboardViewModel(summary);
    expect(view.thresholdBanner?.kind).toBe("high_savings");
    if (view.thresholdBanner?.kind === "high_savings") {
      expect(view.thresholdBanner.message).toContain("No commitment has been purchased");
      expect(view.thresholdBanner.message).toContain("20% committed-capacity");
    }
  });

  it("shows efficiency explanation and future price-drop notification placeholder when confirmed savings are below $50", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          id: "wl-small",
          name: "Small Classification Job",
          provider: "google",
          modelId: "gemini-3.5-flash-lite",
          monthlyRequests: 10_000,
          avgInputTokens: 400,
          avgOutputTokens: 50,
          taskType: "classification_extraction",
          qualityRequirement: "cheapest_that_works",
          repeatedPrefixPercent: 0,
          deferrable24hPercent: 0,
        },
      ],
      options,
    });

    expect(summary.totalMonthlySavings).toBeLessThan(50);
    expect(summary.hasIncompletePricing).toBe(false);
    expect(summary.hasIncompleteCachingCalculations).toBe(false);

    const view = buildDashboardViewModel(summary);
    expect(view.thresholdBanner?.kind).toBe("low_savings");
    if (view.thresholdBanner?.kind === "low_savings") {
      expect(view.thresholdBanner.title).toContain("Relatively Efficient");
      expect(view.thresholdBanner.priceDropPlaceholderLabel).toContain(
        "Price-Drop Alerts (Coming Soon)"
      );
    }
  });

  it("flags incomplete caching configuration honestly instead of assuming free write/storage fees", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [
        {
          id: "wl-anth-missing-cache",
          name: "Claude Without Write Share",
          provider: "anthropic",
          modelId: "claude-sonnet-5-5",
          monthlyRequests: 50_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 400,
          taskType: "reasoning",
          qualityRequirement: "high",
          repeatedPrefixPercent: 60,
          deferrable24hPercent: 0,
        },
      ],
      options,
    });

    expect(summary.hasIncompleteCachingCalculations).toBe(true);
    const view = buildDashboardViewModel(summary);
    expect(view.completeness.isPartialTotals).toBe(true);
    expect(view.completeness.hasIncompleteCachingCalculations).toBe(true);
    expect(view.completeness.warnings.length).toBeGreaterThan(0);
    // Low-savings efficiency banner must not claim setup is already efficient while caching is incomplete
    expect(view.thresholdBanner).toBeNull();
  });

  it("distinguishes confirmed totals from unresolved workloads when engine reports incomplete pricing", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const realResolved = calculateOptimizedPortfolio({
      workloads: [
        {
          id: "wl-ok",
          name: "Resolved Workload",
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 10_000,
          avgInputTokens: 1_000,
          avgOutputTokens: 200,
          taskType: "summarization",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: 0,
          deferrable24hPercent: 0,
        },
      ],
      options,
    });

    const resolvedItem = realResolved.workloads[0]!;
    const unresolvedMockSummary: PortfolioOptimizationSummary = {
      ...realResolved,
      hasIncompletePricing: true,
      unresolvedWorkloadCount: 1,
      warnings: [
        "Pricing for unknown-model is unavailable; workload excluded from confirmed spend totals.",
      ],
      workloads: [
        resolvedItem,
        {
          ...resolvedItem,
          workloadKey: "wl-unknown",
          workloadName: "Unresolved Workload",
          baseline: {
            ...resolvedItem.baseline,
            requestedModelId: "mistral-unknown-beta",
            effectiveModelId: "mistral-unknown-beta",
            pricingResolved: false,
            monthlyInputCost: null,
            monthlyOutputCost: null,
            totalMonthlyCost: null,
            totalAnnualCost: null,
          },
          combined: {
            ...resolvedItem.combined,
            pricingResolved: false,
            activeModelStrategy: "unresolved",
            costAfterModelSelection: null,
            costAfterTokenOptimizations: null,
            optimizedMonthlyCost: null,
            optimizedAnnualCost: null,
            monthlySavings: 0,
            annualSavings: 0,
            savingsPercentage: 0,
          },
          alternatives: [],
        },
      ],
    };

    const view = buildDashboardViewModel(unresolvedMockSummary);
    expect(view.completeness.isPartialTotals).toBe(true);
    expect(view.completeness.resolvedWorkloadCount).toBe(1);
    expect(view.completeness.totalWorkloadCount).toBe(2);
    expect(view.completeness.unresolvedWorkloads).toHaveLength(1);
    expect(view.completeness.unresolvedWorkloads[0]?.workloadName).toBe(
      "Unresolved Workload"
    );
    // Unresolved workload must be excluded from numeric Recharts cost bars
    expect(view.charts.perWorkloadComparison).toHaveLength(1);
    expect(view.charts.perWorkloadComparison[0]?.name).toBe(
      "Resolved Workload"
    );
    expect(view.workloads[1]?.pricingResolved).toBe(false);
    expect(view.workloads[1]?.currentMonthlyCost).toBeNull();
  });
});
