import {
  MODEL_TIER_LABELS,
  PROVIDER_LABELS,
  type ModelTier,
} from "@/lib/schemas";
import type {
  ModelAlternative,
  PortfolioOptimizationSummary,
  WorkloadOptimizationBreakdown,
} from "@/types/engine";

export interface SpendComparisonPoint {
  name: string;
  amount: number;
}

export interface LeverContributionPoint {
  lever: string;
  savings: number;
  kind: "combined_stage" | "standalone_lever";
}

export interface PerWorkloadChartPoint {
  workloadKey: string;
  name: string;
  currentCost: number;
  optimizedCost: number;
  monthlySavings: number;
}

export interface CostByModelPoint {
  modelKey: string;
  displayName: string;
  providerLabel: string;
  modelId: string;
  currentCost: number;
  optimizedCost: number;
  monthlySavings: number;
  sharePercent: number;
}

export interface CostDistributionPoint {
  key: string;
  label: string;
  amount: number;
  sharePercent: number;
}

export interface WorkloadBreakdownRowView {
  workloadKey: string;
  workloadName: string;
  currentProviderLabel: string;
  currentModelId: string;
  currentDisplayName: string;
  pricingResolved: boolean;
  currentMonthlyCost: number | null;
  recommendedProviderLabel: string | null;
  recommendedModelId: string | null;
  recommendedDisplayName: string | null;
  recommendedTierLabel: string | null;
  secondaryModelNote: string | null;
  optimizedMonthlyCost: number | null;
  monthlySavings: number;
  savingsPercentage: number;
  appliedStrategies: string[];
  explanations: string[];
  alternatives: Array<
    ModelAlternative & {
      providerLabel: string;
      tierLabel: string;
    }
  >;
  warnings: string[];
}

export type DashboardThresholdBanner =
  | {
      kind: "high_savings";
      title: string;
      message: string;
    }
  | {
      kind: "low_savings";
      title: string;
      message: string;
      priceDropPlaceholderLabel: string;
    }
  | null;

export interface DashboardViewModel {
  kpis: {
    totalCurrentMonthlySpend: number;
    totalOptimizedMonthlySpend: number;
    totalMonthlySavings: number;
    totalAnnualSavings: number;
    savingsPercentage: number;
  };
  completeness: {
    resolvedWorkloadCount: number;
    totalWorkloadCount: number;
    unresolvedWorkloadCount: number;
    hasIncompletePricing: boolean;
    hasIncompleteCachingCalculations: boolean;
    isPartialTotals: boolean;
    unresolvedWorkloads: Array<{
      workloadKey: string;
      workloadName: string;
      providerLabel: string;
      modelId: string;
    }>;
    warnings: string[];
    assumptions: string[];
  };
  thresholdBanner: DashboardThresholdBanner;
  charts: {
    spendComparison: SpendComparisonPoint[];
    combinedLeverContribution: LeverContributionPoint[];
    standaloneLeverBenchmarks: LeverContributionPoint[];
    perWorkloadComparison: PerWorkloadChartPoint[];
    costByModel: CostByModelPoint[];
    costDistribution: CostDistributionPoint[];
  };
  workloads: WorkloadBreakdownRowView[];
  topRecommendation: PortfolioOptimizationSummary["recommendedModel"];
  calculationDate: string;
}

export function formatUsd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "Unavailable";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2,
    maximumFractionDigits: Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2,
  }).format(amount);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "0.0%";
  return `${value.toFixed(1)}%`;
}

export function getAppliedStrategiesForWorkload(
  item: WorkloadOptimizationBreakdown
): string[] {
  const strategies: string[] = [];

  if (item.combined.activeModelStrategy === "downgraded") {
    strategies.push("Model Downgrade");
  } else if (item.combined.activeModelStrategy === "routed") {
    strategies.push("Model Routing");
  }

  switch (item.combined.stackingMode) {
    case "caching_and_batch_stacked":
      strategies.push("Prompt Caching", "Batch Processing (Stacked)");
      break;
    case "mutually_exclusive_buckets":
      strategies.push("Prompt Caching", "Batch Processing");
      break;
    case "caching_only":
      strategies.push("Prompt Caching");
      break;
    case "batch_only":
      strategies.push("Batch Processing");
      break;
    case "none":
      break;
  }

  if (
    item.combined.committedCapacity.applicable &&
    item.combined.committedCapacity.monthlyDiscountAmount > 0
  ) {
    const pct = Math.round(item.combined.committedCapacity.discountRate * 100);
    strategies.push(`Meterline ${pct}% Commitment`);
  }

  return strategies;
}

function getTierLabel(tier: ModelTier): string {
  return MODEL_TIER_LABELS[tier];
}

export function buildThresholdBanner(
  summary: PortfolioOptimizationSummary
): DashboardThresholdBanner {
  const totalWorkloads = summary.workloads.length;
  const resolvedCount = totalWorkloads - summary.unresolvedWorkloadCount;

  // High savings threshold (> $1,000/mo confirmed)
  if (summary.totalMonthlySavings > 1000 && resolvedCount > 0) {
    return {
      kind: "high_savings",
      title: "High-Impact Meterline Committed-Capacity Opportunity",
      message: `Your workloads qualify for ${formatUsd(summary.totalMonthlySavings)}/month (${formatUsd(summary.totalAnnualSavings)}/year) in estimated savings—including Meterline's 20% committed-capacity rate on eligible usage. No commitment has been purchased yet; you can evaluate a Meterline commitment only if your team is ready for predictable monthly spend.`,
    };
  }

  // Low savings threshold (< $50/mo) — only assert efficiency when all workloads resolved pricing
  // and caching wasn't left incomplete, so unresolved/incomplete calculations are never mislabeled.
  if (
    resolvedCount > 0 &&
    !summary.hasIncompletePricing &&
    !summary.hasIncompleteCachingCalculations &&
    summary.totalMonthlySavings < 50
  ) {
    return {
      kind: "low_savings",
      title: "Your Current Setup Is Already Relatively Efficient",
      message: `Confirmed optimization savings are ${formatUsd(summary.totalMonthlySavings)}/month (${formatPercent(summary.savingsPercentage)}), so switching models or workflows offers limited near-term cost reduction under current pricing.`,
      priceDropPlaceholderLabel:
        "Price-Drop Alerts (Coming Soon): Future Meterline notifications will alert you automatically when provider rate cuts unlock meaningful savings for these workloads.",
    };
  }

  return null;
}

export function buildDashboardViewModel(
  summary: PortfolioOptimizationSummary
): DashboardViewModel {
  const totalWorkloadCount = summary.workloads.length;
  const resolvedWorkloadCount =
    totalWorkloadCount - summary.unresolvedWorkloadCount;

  const unresolvedWorkloads = summary.workloads
    .filter((w) => !w.baseline.pricingResolved)
    .map((w) => ({
      workloadKey: w.workloadKey,
      workloadName: w.workloadName,
      providerLabel: PROVIDER_LABELS[w.baseline.provider],
      modelId: w.baseline.requestedModelId,
    }));

  const spendComparison: SpendComparisonPoint[] =
    resolvedWorkloadCount > 0
      ? [
          {
            name: "Current Spend",
            amount: summary.totalCurrentMonthlySpend,
          },
          {
            name: "Optimized Spend",
            amount: summary.totalOptimizedMonthlySpend,
          },
        ]
      : [];

  const combinedLeverContribution: LeverContributionPoint[] =
    resolvedWorkloadCount > 0
      ? [
          {
            lever: "Model Selection",
            savings: summary.combinedSavingsByStage.modelSelection,
            kind: "combined_stage",
          },
          {
            lever: "Caching & Batch",
            savings: summary.combinedSavingsByStage.tokenOptimizations,
            kind: "combined_stage",
          },
          {
            lever: "Meterline Commitment",
            savings: summary.combinedSavingsByStage.committedCapacity,
            kind: "combined_stage",
          },
        ]
      : [];

  const standaloneLeverBenchmarks: LeverContributionPoint[] =
    resolvedWorkloadCount > 0
      ? [
          {
            lever: "Model Downgrade",
            savings: summary.standaloneSavingsByLever.modelDowngrade,
            kind: "standalone_lever",
          },
          {
            lever: "Prompt Caching",
            savings: summary.standaloneSavingsByLever.promptCaching,
            kind: "standalone_lever",
          },
          {
            lever: "Batch Processing",
            savings: summary.standaloneSavingsByLever.batchProcessing,
            kind: "standalone_lever",
          },
          {
            lever: "Model Routing",
            savings: summary.standaloneSavingsByLever.modelRouting,
            kind: "standalone_lever",
          },
        ]
      : [];

  const perWorkloadComparison: PerWorkloadChartPoint[] = summary.workloads
    .filter(
      (w) =>
        w.baseline.pricingResolved &&
        w.baseline.totalMonthlyCost !== null &&
        w.combined.optimizedMonthlyCost !== null
    )
    .map((w) => ({
      workloadKey: w.workloadKey,
      name: w.workloadName,
      currentCost: w.baseline.totalMonthlyCost as number,
      optimizedCost: w.combined.optimizedMonthlyCost as number,
      monthlySavings: w.combined.monthlySavings,
    }));

  const modelAccumulator = new Map<string, CostByModelPoint>();
  const providerAccumulator = new Map<string, { key: string; label: string; amount: number }>();

  for (const w of summary.workloads) {
    if (
      !w.baseline.pricingResolved ||
      w.baseline.totalMonthlyCost === null ||
      w.combined.optimizedMonthlyCost === null
    ) {
      continue;
    }

    const modelKey = `${w.baseline.provider}:${w.baseline.effectiveModelId}`;
    const existingModel = modelAccumulator.get(modelKey);
    if (existingModel) {
      existingModel.currentCost = Number(
        (existingModel.currentCost + w.baseline.totalMonthlyCost).toFixed(4)
      );
      existingModel.optimizedCost = Number(
        (
          existingModel.optimizedCost + w.combined.optimizedMonthlyCost
        ).toFixed(4)
      );
      existingModel.monthlySavings = Number(
        (existingModel.monthlySavings + w.combined.monthlySavings).toFixed(4)
      );
    } else {
      modelAccumulator.set(modelKey, {
        modelKey,
        displayName: w.baseline.effectiveDisplayName,
        providerLabel: PROVIDER_LABELS[w.baseline.provider],
        modelId: w.baseline.effectiveModelId,
        currentCost: w.baseline.totalMonthlyCost,
        optimizedCost: w.combined.optimizedMonthlyCost,
        monthlySavings: w.combined.monthlySavings,
        sharePercent: 0,
      });
    }

    const providerKey = w.baseline.provider;
    const existingProv = providerAccumulator.get(providerKey);
    if (existingProv) {
      existingProv.amount = Number(
        (existingProv.amount + w.baseline.totalMonthlyCost).toFixed(4)
      );
    } else {
      providerAccumulator.set(providerKey, {
        key: providerKey,
        label: PROVIDER_LABELS[providerKey],
        amount: w.baseline.totalMonthlyCost,
      });
    }
  }

  const totalModelBaseline = Array.from(modelAccumulator.values()).reduce(
    (sum, item) => sum + item.currentCost,
    0
  );

  const costByModel: CostByModelPoint[] = Array.from(modelAccumulator.values())
    .sort((a, b) => b.currentCost - a.currentCost)
    .map((item) => ({
      ...item,
      sharePercent:
        totalModelBaseline > 0
          ? Number(((item.currentCost / totalModelBaseline) * 100).toFixed(1))
          : 0,
    }));

  const costDistribution: CostDistributionPoint[] = Array.from(
    providerAccumulator.values()
  )
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((item) => ({
      ...item,
      sharePercent:
        totalModelBaseline > 0
          ? Number(((item.amount / totalModelBaseline) * 100).toFixed(1))
          : 0,
    }));

  const workloads: WorkloadBreakdownRowView[] = summary.workloads.map(
    (item) => {
      const resolved =
        item.baseline.pricingResolved && item.baseline.totalMonthlyCost !== null;
      const sec = item.combined.selectedSecondaryModel;

      return {
        workloadKey: item.workloadKey,
        workloadName: item.workloadName,
        currentProviderLabel: PROVIDER_LABELS[item.baseline.provider],
        currentModelId: item.baseline.requestedModelId,
        currentDisplayName: item.baseline.effectiveDisplayName,
        pricingResolved: resolved,
        currentMonthlyCost: item.baseline.totalMonthlyCost,
        recommendedProviderLabel: resolved
          ? PROVIDER_LABELS[item.combined.selectedPrimaryModel.provider]
          : null,
        recommendedModelId: resolved
          ? item.combined.selectedPrimaryModel.modelId
          : null,
        recommendedDisplayName: resolved
          ? item.combined.selectedPrimaryModel.displayName
          : null,
        recommendedTierLabel: resolved
          ? getTierLabel(item.combined.selectedPrimaryModel.tier)
          : null,
        secondaryModelNote:
          resolved && sec
            ? `Routed ${sec.trafficPercent}% traffic to ${PROVIDER_LABELS[sec.provider]} ${sec.displayName} (${sec.modelId})`
            : null,
        optimizedMonthlyCost: item.combined.optimizedMonthlyCost,
        monthlySavings: item.combined.monthlySavings,
        savingsPercentage: item.combined.savingsPercentage,
        appliedStrategies: getAppliedStrategiesForWorkload(item),
        explanations: item.combined.explanation,
        alternatives: item.alternatives.slice(0, 3).map((alt) => ({
          ...alt,
          providerLabel: PROVIDER_LABELS[alt.provider],
          tierLabel: getTierLabel(alt.tier),
        })),
        warnings: item.warnings,
      };
    }
  );

  return {
    kpis: {
      totalCurrentMonthlySpend: summary.totalCurrentMonthlySpend,
      totalOptimizedMonthlySpend: summary.totalOptimizedMonthlySpend,
      totalMonthlySavings: summary.totalMonthlySavings,
      totalAnnualSavings: summary.totalAnnualSavings,
      savingsPercentage: summary.savingsPercentage,
    },
    completeness: {
      resolvedWorkloadCount,
      totalWorkloadCount,
      unresolvedWorkloadCount: summary.unresolvedWorkloadCount,
      hasIncompletePricing: summary.hasIncompletePricing,
      hasIncompleteCachingCalculations: summary.hasIncompleteCachingCalculations,
      isPartialTotals:
        summary.hasIncompletePricing ||
        summary.hasIncompleteCachingCalculations ||
        summary.unresolvedWorkloadCount > 0,
      unresolvedWorkloads,
      warnings: summary.warnings,
      assumptions: summary.assumptions,
    },
    thresholdBanner: buildThresholdBanner(summary),
    charts: {
      spendComparison,
      combinedLeverContribution,
      standaloneLeverBenchmarks,
      perWorkloadComparison,
      costByModel,
      costDistribution,
    },
    workloads,
    topRecommendation: summary.recommendedModel,
    calculationDate: summary.calculationDate,
  };
}
