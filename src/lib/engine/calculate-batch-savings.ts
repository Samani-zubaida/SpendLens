import type { EngineWorkload } from "@/lib/schemas";
import type { BatchSavingsResult, ResolvedModelPricing } from "@/types/engine";
import {
  addUsd,
  calculateSavingsPercent,
  calculateTokenCostUsd,
  subtractUsd,
} from "./money";

/**
 * Calculates asynchronous Batch API savings for requests deferrable up to 24 hours.
 * Uses explicit per-model batch input and output prices without assuming a flat 50% discount.
 */
export function calculateBatchSavings(params: {
  workload: EngineWorkload;
  monthlyInputTokens: number;
  monthlyOutputTokens: number;
  baselineTotalMonthlyCost: number | null;
  resolvedPricing: ResolvedModelPricing;
}): BatchSavingsResult {
  const {
    workload,
    monthlyInputTokens,
    monthlyOutputTokens,
    baselineTotalMonthlyCost,
    resolvedPricing,
  } = params;

  if (
    !resolvedPricing.pricingResolved ||
    resolvedPricing.inputPricePer1M === null ||
    resolvedPricing.outputPricePer1M === null
  ) {
    return {
      applicable: false,
      reason: "Base pricing is unknown for the selected model.",
      batchRequests: 0,
      realtimeRequests: workload.monthlyRequests,
      batchInputTokens: 0,
      batchOutputTokens: 0,
      standardCostForBatchSlice: null,
      batchCostForBatchSlice: null,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  if (
    !resolvedPricing.batchPricingAvailable ||
    resolvedPricing.batchInputPricePer1M === null ||
    resolvedPricing.batchOutputPricePer1M === null
  ) {
    return {
      applicable: false,
      reason: `Batch pricing is unavailable or unknown for ${resolvedPricing.effectiveDisplayName}.`,
      batchRequests: 0,
      realtimeRequests: workload.monthlyRequests,
      batchInputTokens: 0,
      batchOutputTokens: 0,
      standardCostForBatchSlice: null,
      batchCostForBatchSlice: null,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  if (
    workload.deferrable24hPercent <= 0 ||
    workload.monthlyRequests <= 0 ||
    (monthlyInputTokens <= 0 && monthlyOutputTokens <= 0)
  ) {
    return {
      applicable: false,
      reason:
        workload.deferrable24hPercent <= 0
          ? "Workload has 0% requests that can wait up to 24 hours."
          : "Workload has zero monthly token volume.",
      batchRequests: 0,
      realtimeRequests: workload.monthlyRequests,
      batchInputTokens: 0,
      batchOutputTokens: 0,
      standardCostForBatchSlice: 0,
      batchCostForBatchSlice: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  const batchRatio = workload.deferrable24hPercent / 100;
  const batchRequests = workload.monthlyRequests * batchRatio;
  const realtimeRequests = workload.monthlyRequests - batchRequests;
  const batchInputTokens = monthlyInputTokens * batchRatio;
  const batchOutputTokens = monthlyOutputTokens * batchRatio;

  const standardCostForBatchSlice = addUsd(
    calculateTokenCostUsd(batchInputTokens, resolvedPricing.inputPricePer1M),
    calculateTokenCostUsd(batchOutputTokens, resolvedPricing.outputPricePer1M)
  );

  const batchCostForBatchSlice = addUsd(
    calculateTokenCostUsd(batchInputTokens, resolvedPricing.batchInputPricePer1M),
    calculateTokenCostUsd(batchOutputTokens, resolvedPricing.batchOutputPricePer1M)
  );

  const monthlySavings = subtractUsd(
    standardCostForBatchSlice,
    batchCostForBatchSlice
  );

  if (monthlySavings <= 0) {
    return {
      applicable: false,
      reason: `${resolvedPricing.effectiveDisplayName} bills Batch API requests at standard real-time rates (0% batch discount), producing no batch cost reduction.`,
      batchRequests,
      realtimeRequests,
      batchInputTokens,
      batchOutputTokens,
      standardCostForBatchSlice,
      batchCostForBatchSlice,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [
        "Verified 0% batch discount from provider pricing documentation.",
      ],
    };
  }

  const denominator =
    baselineTotalMonthlyCost !== null && baselineTotalMonthlyCost > 0
      ? baselineTotalMonthlyCost
      : standardCostForBatchSlice;

  const effectiveDiscountPct =
    resolvedPricing.batchDiscountRate !== null
      ? Math.round(resolvedPricing.batchDiscountRate * 100)
      : Math.round(
          (monthlySavings / Math.max(standardCostForBatchSlice, 1e-9)) * 100
        );

  return {
    applicable: true,
    reason: `${workload.deferrable24hPercent}% of requests (${Math.round(batchRequests).toLocaleString()} requests) can use Batch API at $${resolvedPricing.batchInputPricePer1M}/1M in and $${resolvedPricing.batchOutputPricePer1M}/1M out (~${effectiveDiscountPct}% off standard rates).`,
    batchRequests,
    realtimeRequests,
    batchInputTokens,
    batchOutputTokens,
    standardCostForBatchSlice,
    batchCostForBatchSlice,
    monthlySavings,
    savingsPercentage: calculateSavingsPercent(denominator, monthlySavings),
    assumptions: [],
  };
}
