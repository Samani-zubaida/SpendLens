import type { EngineOptions, EngineWorkload } from "@/lib/schemas";
import type {
  CachingSavingsResult,
  ResolvedModelPricing,
} from "@/types/engine";
import {
  addUsd,
  calculateSavingsPercent,
  calculateTokenCostUsd,
  roundUsd,
  subtractUsd,
} from "./money";

/**
 * Calculates prompt caching input savings for a resolved model and token volume.
 * Never silently assumes cache-write overhead or free cache storage when the
 * provider charges those fees and explicit configuration is missing.
 */
export function calculateCachingSavings(params: {
  workload: EngineWorkload;
  monthlyInputTokens: number;
  baselineTotalMonthlyCost: number | null;
  resolvedPricing: ResolvedModelPricing;
  options: EngineOptions;
}): CachingSavingsResult {
  const {
    workload,
    monthlyInputTokens,
    baselineTotalMonthlyCost,
    resolvedPricing,
    options,
  } = params;

  if (
    !resolvedPricing.pricingResolved ||
    resolvedPricing.inputPricePer1M === null
  ) {
    const reason = "Base or cached pricing is unknown for the selected model.";
    return {
      status: "unavailable",
      isReliable: false,
      applicable: false,
      reason,
      eligibleCachedInputTokens: 0,
      uncachedInputTokens: monthlyInputTokens,
      standardInputCost: null,
      optimizedInputCost: null,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      cacheStorageCost: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: [reason],
      assumptions: [],
    };
  }

  const standardInputCost = calculateTokenCostUsd(
    monthlyInputTokens,
    resolvedPricing.inputPricePer1M
  );

  if (resolvedPricing.cachedInputPricePer1M === null) {
    const reason = `Cached input pricing is unavailable or unknown for ${resolvedPricing.effectiveDisplayName}.`;
    return {
      status: "unavailable",
      isReliable: false,
      applicable: false,
      reason,
      eligibleCachedInputTokens: 0,
      uncachedInputTokens: monthlyInputTokens,
      standardInputCost,
      optimizedInputCost: standardInputCost,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      cacheStorageCost: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: [reason],
      assumptions: [],
    };
  }

  if (workload.repeatedPrefixPercent <= 0 || monthlyInputTokens <= 0) {
    return {
      status: "complete",
      isReliable: true,
      applicable: false,
      reason:
        workload.repeatedPrefixPercent <= 0
          ? "Workload has 0% repeated input prefix."
          : "Workload has zero monthly input tokens.",
      eligibleCachedInputTokens: 0,
      uncachedInputTokens: monthlyInputTokens,
      standardInputCost,
      optimizedInputCost: standardInputCost,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      cacheStorageCost: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: [],
      assumptions: [],
    };
  }

  const prefixRatio = workload.repeatedPrefixPercent / 100;
  const prefixTokensPerRequest = workload.avgInputTokens * prefixRatio;

  if (
    resolvedPricing.implicitCachingMinPrefixTokens !== null &&
    prefixTokensPerRequest < resolvedPricing.implicitCachingMinPrefixTokens
  ) {
    return {
      status: "unavailable",
      isReliable: true,
      applicable: false,
      reason: `${resolvedPricing.effectiveDisplayName} implicit caching requires at least ${resolvedPricing.implicitCachingMinPrefixTokens.toLocaleString()} shared prefix tokens per request (current repeated prefix is ${Math.round(prefixTokensPerRequest).toLocaleString()} tokens).`,
      eligibleCachedInputTokens: 0,
      uncachedInputTokens: monthlyInputTokens,
      standardInputCost,
      optimizedInputCost: standardInputCost,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      cacheStorageCost: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: [],
      assumptions: [],
    };
  }

  const missingWarnings: string[] = [];
  const requiresWriteShare = resolvedPricing.cacheWritePricePer1M !== null;
  const requiresStorageHours =
    resolvedPricing.cacheStoragePricePer1MPerHour !== null &&
    resolvedPricing.cacheStoragePricePer1MPerHour > 0;

  if (
    requiresWriteShare &&
    options.caching.cacheWriteShareOfRepeatedPrefix === undefined
  ) {
    missingWarnings.push(
      `${resolvedPricing.effectiveDisplayName} charges $${resolvedPricing.cacheWritePricePer1M}/1M tokens for cache writes; caching savings are marked incomplete because cacheWriteShareOfRepeatedPrefix was not explicitly provided.`
    );
  }

  if (
    requiresStorageHours &&
    options.caching.cacheStorageHoursPerMonth === undefined
  ) {
    missingWarnings.push(
      `${resolvedPricing.effectiveDisplayName} charges $${resolvedPricing.cacheStoragePricePer1MPerHour}/1M tokens/hour for cache storage; caching savings are marked incomplete because cacheStorageHoursPerMonth was not explicitly provided.`
    );
  }

  if (missingWarnings.length > 0) {
    return {
      status: "incomplete",
      isReliable: false,
      applicable: false,
      reason: missingWarnings.join(" "),
      eligibleCachedInputTokens: monthlyInputTokens * prefixRatio,
      uncachedInputTokens: monthlyInputTokens * (1 - prefixRatio),
      standardInputCost,
      optimizedInputCost: null,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      cacheStorageCost: 0,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: missingWarnings,
      assumptions: [],
    };
  }

  const eligibleCachedInputTokens = monthlyInputTokens * prefixRatio;
  const uncachedInputTokens = monthlyInputTokens - eligibleCachedInputTokens;
  const uncachedInputCost = calculateTokenCostUsd(
    uncachedInputTokens,
    resolvedPricing.inputPricePer1M
  );

  const assumptions: string[] = [];

  const writeShare = options.caching.cacheWriteShareOfRepeatedPrefix ?? 0;
  let cacheWriteTokens = 0;
  let cacheWriteCost = 0;
  if (resolvedPricing.cacheWritePricePer1M !== null && writeShare > 0) {
    cacheWriteTokens = eligibleCachedInputTokens * writeShare;
    cacheWriteCost = calculateTokenCostUsd(
      cacheWriteTokens,
      resolvedPricing.cacheWritePricePer1M
    );
    assumptions.push(
      `Included cache-write cost at $${resolvedPricing.cacheWritePricePer1M}/1M tokens on ${(writeShare * 100).toFixed(1)}% of repeated-prefix volume.`
    );
  }

  const cacheReadTokens = eligibleCachedInputTokens - cacheWriteTokens;
  const cacheReadCost = calculateTokenCostUsd(
    cacheReadTokens,
    resolvedPricing.cachedInputPricePer1M
  );

  const storageHours = options.caching.cacheStorageHoursPerMonth ?? 0;
  let cacheStorageCost = 0;
  if (
    resolvedPricing.cacheStoragePricePer1MPerHour !== null &&
    resolvedPricing.cacheStoragePricePer1MPerHour > 0 &&
    storageHours > 0
  ) {
    cacheStorageCost = roundUsd(
      (prefixTokensPerRequest / 1_000_000) *
        resolvedPricing.cacheStoragePricePer1MPerHour *
        storageHours
    );
    assumptions.push(
      `Included explicit cache storage fee ($${resolvedPricing.cacheStoragePricePer1MPerHour}/1M/hr × ${storageHours} hrs/month).`
    );
  }

  const optimizedInputCost = addUsd(
    uncachedInputCost,
    cacheReadCost,
    cacheWriteCost,
    cacheStorageCost
  );

  const rawSavings = subtractUsd(standardInputCost, optimizedInputCost);
  if (rawSavings <= 0) {
    return {
      status: "complete",
      isReliable: true,
      applicable: false,
      reason:
        "Prompt caching write/storage fees equal or exceed cache-read savings at this volume.",
      eligibleCachedInputTokens,
      uncachedInputTokens,
      standardInputCost,
      optimizedInputCost: standardInputCost,
      cacheReadCost,
      cacheWriteCost,
      cacheStorageCost,
      monthlySavings: 0,
      savingsPercentage: 0,
      warnings: [],
      assumptions,
    };
  }

  const savingsDenominator =
    baselineTotalMonthlyCost !== null && baselineTotalMonthlyCost > 0
      ? baselineTotalMonthlyCost
      : standardInputCost;

  return {
    status: "complete",
    isReliable: true,
    applicable: true,
    reason: `${workload.repeatedPrefixPercent}% of monthly input tokens (${Math.round(eligibleCachedInputTokens).toLocaleString()} tokens) are eligible for ${resolvedPricing.effectiveDisplayName} cached pricing ($${resolvedPricing.cachedInputPricePer1M}/1M).`,
    eligibleCachedInputTokens,
    uncachedInputTokens,
    standardInputCost,
    optimizedInputCost,
    cacheReadCost,
    cacheWriteCost,
    cacheStorageCost,
    monthlySavings: rawSavings,
    savingsPercentage: calculateSavingsPercent(savingsDenominator, rawSavings),
    warnings: [],
    assumptions,
  };
}
