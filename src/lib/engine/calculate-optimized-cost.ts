import {
  EngineAnalysisInputSchema,
  type EngineAnalysisInput,
  type EngineOptions,
  type EngineWorkload,
  type ProviderId,
} from "@/lib/schemas";
import type {
  CommittedCapacityResult,
  PortfolioOptimizationSummary,
  WorkloadOptimizationBreakdown,
} from "@/types/engine";
import { calculateBaseCost } from "./calculate-base-cost";
import { calculateBatchSavings } from "./calculate-batch-savings";
import { calculateCachingSavings } from "./calculate-caching-savings";
import { calculateCommittedCapacityDiscount } from "./calculate-committed-capacity";
import { calculateModelDowngrade } from "./calculate-model-downgrade";
import { calculateModelRouting } from "./calculate-model-routing";
import {
  addUsd,
  calculateSavingsPercent,
  calculateTokenCostUsd,
  multiplyUsd,
  subtractUsd,
} from "./money";

interface PortionTokenOptimizationResult {
  baseCost: number;
  postTokenCost: number;
  stackingMode: WorkloadOptimizationBreakdown["combined"]["stackingMode"];
  cachingIncomplete: boolean;
  warnings: string[];
  notes: string[];
}

function optimizePortionTokens(params: {
  provider: ProviderId;
  modelId: string;
  monthlyRequests: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  repeatedPrefixPercent: number;
  deferrable24hPercent: number;
  taskType: EngineWorkload["taskType"];
  qualityRequirement: EngineWorkload["qualityRequirement"];
  options: EngineOptions;
}): PortionTokenOptimizationResult {
  const {
    provider,
    modelId,
    monthlyRequests,
    avgInputTokens,
    avgOutputTokens,
    repeatedPrefixPercent,
    deferrable24hPercent,
    taskType,
    qualityRequirement,
    options,
  } = params;

  const portionWorkload: EngineWorkload = {
    provider,
    modelId,
    monthlyRequests: Math.round(monthlyRequests),
    avgInputTokens,
    avgOutputTokens,
    taskType,
    qualityRequirement,
    repeatedPrefixPercent,
    deferrable24hPercent,
  };

  // Preserve exact fractional request volume for token totals when routing splits requests
  const monthlyInputTokens = monthlyRequests * avgInputTokens;
  const monthlyOutputTokens = monthlyRequests * avgOutputTokens;

  const baseResult = calculateBaseCost({
    workload: portionWorkload,
    options,
  });

  const resolved = baseResult.resolvedPricing;
  const inputPricePer1M = resolved.inputPricePer1M;
  const outputPricePer1M = resolved.outputPricePer1M;

  if (
    !baseResult.pricingResolved ||
    inputPricePer1M === null ||
    outputPricePer1M === null
  ) {
    return {
      baseCost: 0,
      postTokenCost: 0,
      stackingMode: "none",
      cachingIncomplete: false,
      warnings: ["Portion pricing unresolved."],
      notes: ["Portion pricing unresolved."],
    };
  }

  const exactInputCost = calculateTokenCostUsd(
    monthlyInputTokens,
    inputPricePer1M
  );
  const exactOutputCost = calculateTokenCostUsd(
    monthlyOutputTokens,
    outputPricePer1M
  );
  const exactBaseCost = addUsd(exactInputCost, exactOutputCost);

  if (exactBaseCost <= 0) {
    return {
      baseCost: 0,
      postTokenCost: 0,
      stackingMode: "none",
      cachingIncomplete: false,
      warnings: [],
      notes: [],
    };
  }

  const caching = options.applyPromptCaching
    ? calculateCachingSavings({
        workload: portionWorkload,
        monthlyInputTokens,
        baselineTotalMonthlyCost: exactBaseCost,
        resolvedPricing: resolved,
        options,
      })
    : null;

  const batch = options.applyBatchProcessing
    ? calculateBatchSavings({
        workload: portionWorkload,
        monthlyInputTokens,
        monthlyOutputTokens,
        baselineTotalMonthlyCost: exactBaseCost,
        resolvedPricing: resolved,
      })
    : null;

  const cachingIncomplete = caching !== null && caching.status === "incomplete";
  const cachingWarnings = caching?.warnings ?? [];
  const cachingApplies =
    caching !== null &&
    caching.status === "complete" &&
    caching.applicable &&
    caching.monthlySavings > 0;
  const batchApplies = batch !== null && batch.applicable && batch.monthlySavings > 0;

  // Case 1: Both caching & batch apply
  if (cachingApplies && batchApplies) {
    const batchRatio = deferrable24hPercent / 100;
    const realtimeRatio = 1 - batchRatio;

    if (
      resolved.cachingBatchCompatibility === "supported" &&
      resolved.batchDiscountRate !== null
    ) {
      // Provider explicitly documents stacking (Anthropic: 50% batch discount stacks with caching)
      const batchFactor = 1 - resolved.batchDiscountRate;

      const realtimeCost =
        realtimeRatio > 0
          ? addUsd(
              multiplyUsd(caching.optimizedInputCost ?? exactInputCost, realtimeRatio),
              multiplyUsd(exactOutputCost, realtimeRatio)
            )
          : 0;

      const batchCachedInputCost = multiplyUsd(
        multiplyUsd(caching.optimizedInputCost ?? exactInputCost, batchRatio),
        batchFactor
      );
      const batchOutputCost = calculateTokenCostUsd(
        monthlyOutputTokens * batchRatio,
        resolved.batchOutputPricePer1M!
      );
      const batchCost = addUsd(batchCachedInputCost, batchOutputCost);

      const stackedCost = addUsd(realtimeCost, batchCost);
      const cappedCost = Math.min(exactBaseCost, stackedCost);

      return {
        baseCost: exactBaseCost,
        postTokenCost: cappedCost,
        stackingMode: "caching_and_batch_stacked",
        cachingIncomplete,
        warnings: cachingWarnings,
        notes: [
          `Stacked prompt caching and ${(resolved.batchDiscountRate * 100).toFixed(0)}% Batch API discount on ${deferrable24hPercent}% deferrable traffic (${resolved.cachingBatchCompatibilityReason}).`,
        ],
      };
    }

    // Provider does NOT support stacking (or compatibility is unknown):
    // Partition into mutually exclusive buckets (batchRatio vs realtimeRatio)
    // and verify whether realtime+caching beats batch on the deferrable slice.
    const realtimeSliceCost =
      realtimeRatio > 0
        ? addUsd(
            multiplyUsd(caching.optimizedInputCost ?? exactInputCost, realtimeRatio),
            multiplyUsd(exactOutputCost, realtimeRatio)
          )
        : 0;

    const batchSliceAtBatchRates = batch.batchCostForBatchSlice ?? 0;
    const batchSliceAtCachedRealtimeRates = addUsd(
      multiplyUsd(caching.optimizedInputCost ?? exactInputCost, batchRatio),
      multiplyUsd(exactOutputCost, batchRatio)
    );

    if (batchSliceAtCachedRealtimeRates <= batchSliceAtBatchRates) {
      const totalCachedOnly = addUsd(
        caching.optimizedInputCost ?? exactInputCost,
        exactOutputCost
      );
      return {
        baseCost: exactBaseCost,
        postTokenCost: Math.min(exactBaseCost, totalCachedOnly),
        stackingMode: "caching_only",
        cachingIncomplete,
        warnings: cachingWarnings,
        notes: [
          `Prompt caching saves more than Batch API without stacking (${resolved.cachingBatchCompatibilityReason}); applied prompt caching across 100% of traffic to avoid double-counting.`,
        ],
      };
    }

    const bucketedCost = addUsd(realtimeSliceCost, batchSliceAtBatchRates);
    const mode = batchRatio >= 1 ? "batch_only" : "mutually_exclusive_buckets";

    return {
      baseCost: exactBaseCost,
      postTokenCost: Math.min(exactBaseCost, bucketedCost),
      stackingMode: mode,
      cachingIncomplete,
      warnings: cachingWarnings,
      notes: [
        `Allocated ${deferrable24hPercent}% of requests to Batch API and ${(100 - deferrable24hPercent).toFixed(0)}% to real-time + prompt caching in mutually exclusive buckets (${resolved.cachingBatchCompatibilityReason}).`,
      ],
    };
  }

  // Case 2: Caching only
  if (cachingApplies) {
    const postCost = subtractUsd(exactBaseCost, caching.monthlySavings);
    return {
      baseCost: exactBaseCost,
      postTokenCost: Math.max(0, postCost),
      stackingMode: "caching_only",
      cachingIncomplete,
      warnings: cachingWarnings,
      notes: [caching.reason],
    };
  }

  // Case 3: Batch only
  if (batchApplies) {
    const postCost = subtractUsd(exactBaseCost, batch.monthlySavings);
    return {
      baseCost: exactBaseCost,
      postTokenCost: Math.max(0, postCost),
      stackingMode: "batch_only",
      cachingIncomplete,
      warnings: cachingWarnings,
      notes: [batch.reason],
    };
  }

  // Case 4: No token-level discount applies
  return {
    baseCost: exactBaseCost,
    postTokenCost: exactBaseCost,
    stackingMode: "none",
    cachingIncomplete,
    warnings: cachingWarnings,
    notes: [],
  };
}

function combineCommittedCapacity(
  portions: Array<{ provider: ProviderId; spend: number }>,
  options: EngineOptions
): CommittedCapacityResult {
  const results = portions.map((portion) =>
    calculateCommittedCapacityDiscount({
      eligibleSpendBeforeDiscount: portion.spend,
      provider: portion.provider,
      options,
    })
  );

  const totalBefore = addUsd(...portions.map((p) => p.spend));
  const totalDiscount = addUsd(...results.map((r) => r.monthlyDiscountAmount));
  const totalAfter = subtractUsd(totalBefore, totalDiscount);
  const anyApplicable = results.some((r) => r.applicable);

  return {
    applicable: anyApplicable,
    discountRate: options.committedCapacity.discountRate,
    eligibleSpendBeforeDiscount: totalBefore,
    monthlyDiscountAmount: totalDiscount,
    monthlyCostAfterDiscount: totalAfter,
    reason: anyApplicable
      ? results.map((r) => r.reason).join(" ")
      : results[0]?.reason ?? "Meterline committed-capacity discount not applied.",
  };
}

export function analyzeWorkloadOptimization(params: {
  workload: EngineWorkload;
  index: number;
  options: EngineOptions;
}): WorkloadOptimizationBreakdown {
  const { workload, index, options } = params;
  const baseline = calculateBaseCost({ workload, index, options });

  const modelDowngrade = calculateModelDowngrade({
    workload,
    baseline,
    options,
  });

  const promptCaching = calculateCachingSavings({
    workload,
    monthlyInputTokens: baseline.monthlyInputTokens,
    baselineTotalMonthlyCost: baseline.totalMonthlyCost,
    resolvedPricing: baseline.resolvedPricing,
    options,
  });

  const batchProcessing = calculateBatchSavings({
    workload,
    monthlyInputTokens: baseline.monthlyInputTokens,
    monthlyOutputTokens: baseline.monthlyOutputTokens,
    baselineTotalMonthlyCost: baseline.totalMonthlyCost,
    resolvedPricing: baseline.resolvedPricing,
  });

  const modelRouting = calculateModelRouting({
    workload,
    workloadKey: baseline.workloadKey,
    baseline,
    options,
  });

  const warnings = [...baseline.warnings];
  const assumptions = [...baseline.assumptions];

  if (!baseline.pricingResolved || baseline.totalMonthlyCost === null) {
    return {
      workloadKey: baseline.workloadKey,
      workloadName: baseline.workloadName,
      baseline,
      standaloneLevers: {
        modelDowngrade,
        promptCaching,
        batchProcessing,
        modelRouting,
      },
      combined: {
        pricingResolved: false,
        activeModelStrategy: "unresolved",
        selectedPrimaryModel: {
          provider: baseline.provider,
          modelId: baseline.effectiveModelId,
          displayName: baseline.effectiveDisplayName,
          tier: baseline.tier,
        },
        selectedSecondaryModel: null,
        stackingMode: "none",
        costAfterModelSelection: null,
        costAfterTokenOptimizations: null,
        committedCapacity: {
          applicable: false,
          discountRate: options.committedCapacity.discountRate,
          eligibleSpendBeforeDiscount: null,
          monthlyDiscountAmount: 0,
          monthlyCostAfterDiscount: null,
          reason:
            "Committed-capacity discount skipped because baseline pricing is unknown.",
        },
        optimizedMonthlyCost: null,
        optimizedAnnualCost: null,
        monthlySavings: 0,
        annualSavings: 0,
        savingsPercentage: 0,
        leverAttribution: {
          modelSelectionSavings: 0,
          tokenOptimizationSavings: 0,
          committedCapacitySavings: 0,
        },
        explanation: [
          "Optimization skipped because selected model pricing is unknown.",
        ],
      },
      alternatives: modelDowngrade.alternatives,
      warnings,
      assumptions,
    };
  }

  const explanation: string[] = [];

  // Stage 1: Model selection (mutually exclusive: routing OR downgrade OR original)
  if (
    options.applyModelRouting &&
    modelRouting.applicable &&
    modelRouting.primaryPortion &&
    modelRouting.secondaryPortion
  ) {
    const primary = modelRouting.primaryPortion;
    const secondary = modelRouting.secondaryPortion;

    const primaryTokenOpt = optimizePortionTokens({
      provider: primary.provider,
      modelId: primary.modelId,
      monthlyRequests: primary.monthlyRequests,
      avgInputTokens: workload.avgInputTokens,
      avgOutputTokens: workload.avgOutputTokens,
      repeatedPrefixPercent: workload.repeatedPrefixPercent,
      deferrable24hPercent: workload.deferrable24hPercent,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      options,
    });

    const secondaryTokenOpt = optimizePortionTokens({
      provider: secondary.provider,
      modelId: secondary.modelId,
      monthlyRequests: secondary.monthlyRequests,
      avgInputTokens: workload.avgInputTokens,
      avgOutputTokens: workload.avgOutputTokens,
      repeatedPrefixPercent: workload.repeatedPrefixPercent,
      deferrable24hPercent: workload.deferrable24hPercent,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      options,
    });

    const costAfterModelSelection = addUsd(
      primaryTokenOpt.baseCost,
      secondaryTokenOpt.baseCost
    );
    const costAfterTokenOptimizations = addUsd(
      primaryTokenOpt.postTokenCost,
      secondaryTokenOpt.postTokenCost
    );

    const committedCapacity = combineCommittedCapacity(
      [
        { provider: primary.provider, spend: primaryTokenOpt.postTokenCost },
        { provider: secondary.provider, spend: secondaryTokenOpt.postTokenCost },
      ],
      options
    );

    const optimizedMonthlyCost =
      committedCapacity.monthlyCostAfterDiscount ?? costAfterTokenOptimizations;
    const optimizedAnnualCost = multiplyUsd(optimizedMonthlyCost, 12);
    const monthlySavings = subtractUsd(
      baseline.totalMonthlyCost,
      optimizedMonthlyCost
    );
    const annualSavings = multiplyUsd(monthlySavings, 12);

    const stackingMode =
      primaryTokenOpt.stackingMode !== "none"
        ? primaryTokenOpt.stackingMode
        : secondaryTokenOpt.stackingMode;

    explanation.push(
      modelRouting.reason,
      ...primaryTokenOpt.notes,
      ...secondaryTokenOpt.notes,
      committedCapacity.reason
    );
    assumptions.push(...modelRouting.assumptions);

    const routedWarnings = Array.from(
      new Set([
        ...warnings,
        ...promptCaching.warnings,
        ...primaryTokenOpt.warnings,
        ...secondaryTokenOpt.warnings,
      ])
    );

    return {
      workloadKey: baseline.workloadKey,
      workloadName: baseline.workloadName,
      baseline,
      standaloneLevers: {
        modelDowngrade,
        promptCaching,
        batchProcessing,
        modelRouting,
      },
      combined: {
        pricingResolved: true,
        activeModelStrategy: "routed",
        selectedPrimaryModel: {
          provider: primary.provider,
          modelId: primary.modelId,
          displayName: primary.displayName,
          tier: primary.tier,
        },
        selectedSecondaryModel: {
          provider: secondary.provider,
          modelId: secondary.modelId,
          displayName: secondary.displayName,
          tier: secondary.tier,
          trafficPercent: secondary.trafficPercent,
        },
        stackingMode,
        costAfterModelSelection,
        costAfterTokenOptimizations,
        committedCapacity,
        optimizedMonthlyCost,
        optimizedAnnualCost,
        monthlySavings,
        annualSavings,
        savingsPercentage: calculateSavingsPercent(
          baseline.totalMonthlyCost,
          monthlySavings
        ),
        leverAttribution: {
          modelSelectionSavings: subtractUsd(
            baseline.totalMonthlyCost,
            costAfterModelSelection
          ),
          tokenOptimizationSavings: subtractUsd(
            costAfterModelSelection,
            costAfterTokenOptimizations
          ),
          committedCapacitySavings: committedCapacity.monthlyDiscountAmount,
        },
        explanation,
      },
      alternatives: modelDowngrade.alternatives,
      warnings: routedWarnings,
      assumptions,
    };
  }

  const useDowngrade =
    options.applyModelDowngrade &&
    modelDowngrade.applicable &&
    modelDowngrade.recommendedModel !== null;

  const activeProvider = useDowngrade
    ? modelDowngrade.recommendedModel!.provider
    : baseline.provider;
  const activeModelId = useDowngrade
    ? modelDowngrade.recommendedModel!.modelId
    : baseline.effectiveModelId;
  const activeDisplayName = useDowngrade
    ? modelDowngrade.recommendedModel!.displayName
    : baseline.effectiveDisplayName;
  const activeTier = useDowngrade
    ? modelDowngrade.recommendedModel!.tier
    : baseline.tier;

  if (useDowngrade) {
    explanation.push(modelDowngrade.reason);
  }

  const tokenOpt = optimizePortionTokens({
    provider: activeProvider,
    modelId: activeModelId,
    monthlyRequests: workload.monthlyRequests,
    avgInputTokens: workload.avgInputTokens,
    avgOutputTokens: workload.avgOutputTokens,
    repeatedPrefixPercent: workload.repeatedPrefixPercent,
    deferrable24hPercent: workload.deferrable24hPercent,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    options,
  });

  const committedCapacity = calculateCommittedCapacityDiscount({
    eligibleSpendBeforeDiscount: tokenOpt.postTokenCost,
    provider: activeProvider,
    options,
  });

  const optimizedMonthlyCost =
    committedCapacity.monthlyCostAfterDiscount ?? tokenOpt.postTokenCost;
  const optimizedAnnualCost = multiplyUsd(optimizedMonthlyCost, 12);
  const monthlySavings = subtractUsd(
    baseline.totalMonthlyCost,
    optimizedMonthlyCost
  );
  const annualSavings = multiplyUsd(monthlySavings, 12);

  explanation.push(...tokenOpt.notes, committedCapacity.reason);

  const combinedWarnings = Array.from(
    new Set([
      ...warnings,
      ...promptCaching.warnings,
      ...tokenOpt.warnings,
    ])
  );

  return {
    workloadKey: baseline.workloadKey,
    workloadName: baseline.workloadName,
    baseline,
    standaloneLevers: {
      modelDowngrade,
      promptCaching,
      batchProcessing,
      modelRouting,
    },
    combined: {
      pricingResolved: true,
      activeModelStrategy: useDowngrade ? "downgraded" : "original",
      selectedPrimaryModel: {
        provider: activeProvider,
        modelId: activeModelId,
        displayName: activeDisplayName,
        tier: activeTier,
      },
      selectedSecondaryModel: null,
      stackingMode: tokenOpt.stackingMode,
      costAfterModelSelection: tokenOpt.baseCost,
      costAfterTokenOptimizations: tokenOpt.postTokenCost,
      committedCapacity,
      optimizedMonthlyCost,
      optimizedAnnualCost,
      monthlySavings,
      annualSavings,
      savingsPercentage: calculateSavingsPercent(
        baseline.totalMonthlyCost,
        monthlySavings
      ),
      leverAttribution: {
        modelSelectionSavings: subtractUsd(
          baseline.totalMonthlyCost,
          tokenOpt.baseCost
        ),
        tokenOptimizationSavings: subtractUsd(
          tokenOpt.baseCost,
          tokenOpt.postTokenCost
        ),
        committedCapacitySavings: committedCapacity.monthlyDiscountAmount,
      },
      explanation,
    },
    alternatives: modelDowngrade.alternatives,
    warnings: combinedWarnings,
    assumptions,
  };
}

/**
 * Main deterministic SpendLens entry point: validates inputs via Zod, runs each
 * workload through standalone and sequential non-overlapping optimizations, and
 * aggregates portfolio totals without double-counting.
 */
export function calculateOptimizedPortfolio(
  rawInput: EngineAnalysisInput
): PortfolioOptimizationSummary {
  const parsed = EngineAnalysisInputSchema.parse(rawInput);
  const { workloads, options } = parsed;

  const workloadBreakdowns = workloads.map((workload, index) =>
    analyzeWorkloadOptimization({
      workload,
      index,
      options,
    })
  );

  let unresolvedWorkloadCount = 0;
  let hasIncompleteCachingCalculations = false;
  const resolvedBaselines: number[] = [];
  const resolvedOptimized: number[] = [];

  const downgradeStandalone: number[] = [];
  const cachingStandalone: number[] = [];
  const batchStandalone: number[] = [];
  const routingStandalone: number[] = [];

  const stageModelSelection: number[] = [];
  const stageTokenOpt: number[] = [];
  const stageCommitted: number[] = [];

  const warningSet = new Set<string>();
  const assumptionSet = new Set<string>();

  let bestRecommendation: PortfolioOptimizationSummary["recommendedModel"] =
    null;

  for (const item of workloadBreakdowns) {
    for (const w of item.warnings) warningSet.add(w);
    for (const a of item.assumptions) assumptionSet.add(a);

    if (
      item.standaloneLevers.promptCaching.status === "incomplete" ||
      item.warnings.some(
        (w) =>
          w.includes("cacheWriteShareOfRepeatedPrefix") ||
          w.includes("cacheStorageHoursPerMonth")
      )
    ) {
      hasIncompleteCachingCalculations = true;
    }

    if (
      !item.baseline.pricingResolved ||
      item.baseline.totalMonthlyCost === null ||
      item.combined.optimizedMonthlyCost === null
    ) {
      unresolvedWorkloadCount += 1;
      continue;
    }

    resolvedBaselines.push(item.baseline.totalMonthlyCost);
    resolvedOptimized.push(item.combined.optimizedMonthlyCost);

    downgradeStandalone.push(
      item.standaloneLevers.modelDowngrade.recommendedModel
        ?.estimatedMonthlySavings ?? 0
    );
    cachingStandalone.push(item.standaloneLevers.promptCaching.monthlySavings);
    batchStandalone.push(item.standaloneLevers.batchProcessing.monthlySavings);
    routingStandalone.push(item.standaloneLevers.modelRouting.monthlySavings);

    stageModelSelection.push(item.combined.leverAttribution.modelSelectionSavings);
    stageTokenOpt.push(item.combined.leverAttribution.tokenOptimizationSavings);
    stageCommitted.push(item.combined.leverAttribution.committedCapacitySavings);

    const topAlt = item.alternatives[0];
    if (
      topAlt &&
      (!bestRecommendation ||
        topAlt.estimatedMonthlySavings > bestRecommendation.estimatedMonthlySavings)
    ) {
      bestRecommendation = {
        workloadKey: item.workloadKey,
        workloadName: item.workloadName,
        provider: topAlt.provider,
        modelId: topAlt.modelId,
        displayName: topAlt.displayName,
        tier: topAlt.tier,
        estimatedMonthlySavings: topAlt.estimatedMonthlySavings,
      };
    }
  }

  const totalCurrentMonthlySpend = addUsd(...resolvedBaselines);
  const totalOptimizedMonthlySpend = addUsd(...resolvedOptimized);
  const totalMonthlySavings = subtractUsd(
    totalCurrentMonthlySpend,
    totalOptimizedMonthlySpend
  );
  const totalAnnualSavings = multiplyUsd(totalMonthlySavings, 12);

  assumptionSet.add(
    `Calculation date pinned to ${options.calculationDate}; sequential pipeline evaluates Model Selection -> Token Optimizations (Prompt Caching / Batch) -> ${(options.committedCapacity.discountRate * 100).toFixed(0)}% Meterline Committed Capacity to prevent double-counting.`
  );

  return {
    calculationDate: options.calculationDate,
    currency: "USD",
    hasIncompletePricing: unresolvedWorkloadCount > 0,
    hasIncompleteCachingCalculations,
    unresolvedWorkloadCount,
    totalCurrentMonthlySpend,
    totalOptimizedMonthlySpend,
    totalMonthlySavings,
    totalAnnualSavings,
    savingsPercentage: calculateSavingsPercent(
      totalCurrentMonthlySpend,
      totalMonthlySavings
    ),
    standaloneSavingsByLever: {
      modelDowngrade: addUsd(...downgradeStandalone),
      promptCaching: addUsd(...cachingStandalone),
      batchProcessing: addUsd(...batchStandalone),
      modelRouting: addUsd(...routingStandalone),
    },
    combinedSavingsByStage: {
      modelSelection: addUsd(...stageModelSelection),
      tokenOptimizations: addUsd(...stageTokenOpt),
      committedCapacity: addUsd(...stageCommitted),
    },
    recommendedModel: bestRecommendation,
    workloads: workloadBreakdowns,
    assumptions: Array.from(assumptionSet),
    warnings: Array.from(warningSet),
  };
}
