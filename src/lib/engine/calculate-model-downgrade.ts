import { MODEL_PRICING_CATALOG } from "@/data/model-pricing";
import {
  QUALITY_REQUIREMENT_MIN_TIER,
  type EngineOptions,
  type EngineWorkload,
  type ModelCatalogEntry,
  type ModelTier,
  type QualityRequirement,
} from "@/lib/schemas";
import type {
  ModelAlternative,
  ModelDowngradeResult,
  WorkloadBaseCostResult,
} from "@/types/engine";
import { calculateBaseCost } from "./calculate-base-cost";
import { calculateSavingsPercent, subtractUsd } from "./money";

const TIER_RANK: Record<ModelTier, number> = {
  economical: 1,
  balanced: 2,
  high: 3,
};

export function meetsQualityRequirement(
  candidateTier: ModelTier,
  requiredQuality: QualityRequirement
): boolean {
  const minTier = QUALITY_REQUIREMENT_MIN_TIER[requiredQuality];
  return TIER_RANK[candidateTier] >= TIER_RANK[minTier];
}

function buildAlternativeLimitations(candidate: ModelCatalogEntry): string[] {
  const limitations: string[] = [
    "Quality tiers reflect provider positioning, not benchmark equivalence; validate with task-specific evals before switching.",
  ];

  if (candidate.scheduledPriceChange) {
    limitations.push(
      `Scheduled rate change on ${candidate.scheduledPriceChange.effectiveDate}: $${candidate.scheduledPriceChange.inputPricePer1M}/1M in, $${candidate.scheduledPriceChange.outputPricePer1M}/1M out.`
    );
  }
  if (candidate.offPeakPricing) {
    limitations.push(
      "Listed baseline uses Peak UTC rates; Off-Peak UTC hours are 50% lower."
    );
  }
  if (candidate.id === "claude-haiku-5-5") {
    limitations.push(
      "Base rate applies to prompts <= 100K tokens; prompts > 100K tokens incur higher tiered rates."
    );
  }
  if (candidate.batchPricing === "unavailable") {
    limitations.push("Native Batch API is unavailable for this model.");
  } else if (candidate.batchPricing === "unknown") {
    limitations.push("Batch API discount is unverified for this model.");
  }

  return limitations;
}

/**
 * Finds up to `maxAlternativesPerWorkload` cheaper eligible alternative models
 * that satisfy quality, task-type, context-window, and API availability rules.
 */
export function calculateModelDowngrade(params: {
  workload: EngineWorkload;
  baseline: WorkloadBaseCostResult;
  options: EngineOptions;
}): ModelDowngradeResult {
  const { workload, baseline, options } = params;

  if (!baseline.pricingResolved || baseline.totalMonthlyCost === null) {
    return {
      applicable: false,
      reason:
        "Cannot compute downgrade savings because current model pricing is unknown.",
      recommendedModel: null,
      alternatives: [],
    };
  }

  if (baseline.totalMonthlyCost <= 0) {
    return {
      applicable: false,
      reason: "Baseline monthly cost is $0; no model downgrade savings apply.",
      recommendedModel: null,
      alternatives: [],
    };
  }

  const totalRequestTokens = workload.avgInputTokens + workload.avgOutputTokens;
  const candidates: ModelAlternative[] = [];

  for (const candidate of MODEL_PRICING_CATALOG) {
    if (candidate.apiAvailability !== "available") {
      continue;
    }
    if (
      candidate.pricingStatus !== "verified" ||
      candidate.inputPricePer1M === null ||
      candidate.outputPricePer1M === null
    ) {
      continue;
    }
    if (
      candidate.provider === baseline.provider &&
      candidate.id === baseline.effectiveModelId
    ) {
      continue;
    }
    if (!meetsQualityRequirement(candidate.tier, workload.qualityRequirement)) {
      continue;
    }
    if (!candidate.supportedTaskTypes.includes(workload.taskType)) {
      continue;
    }
    if (
      candidate.contextWindowTokens !== null &&
      totalRequestTokens > candidate.contextWindowTokens
    ) {
      continue;
    }

    const candidateCostResult = calculateBaseCost({
      workload: {
        ...workload,
        provider: candidate.provider,
        modelId: candidate.id,
      },
      options,
    });

    if (
      !candidateCostResult.pricingResolved ||
      candidateCostResult.totalMonthlyCost === null
    ) {
      continue;
    }

    const savings = subtractUsd(
      baseline.totalMonthlyCost,
      candidateCostResult.totalMonthlyCost
    );

    if (savings <= 0) {
      continue;
    }

    const tierComparison =
      candidate.tier === baseline.tier
        ? `same "${candidate.tier}" quality tier at lower token rates`
        : `"${candidate.tier}" tier (meets required "${workload.qualityRequirement}" minimum)`;

    candidates.push({
      provider: candidate.provider,
      modelId: candidate.id,
      displayName: candidate.displayName,
      tier: candidate.tier,
      monthlyEstimatedCost: candidateCostResult.totalMonthlyCost,
      estimatedMonthlySavings: savings,
      savingsPercentage: calculateSavingsPercent(
        baseline.totalMonthlyCost,
        savings
      ),
      reason: `Supports ${workload.taskType} at ${tierComparison} ($${candidateCostResult.resolvedPricing.inputPricePer1M}/1M in, $${candidateCostResult.resolvedPricing.outputPricePer1M}/1M out).`,
      limitations: buildAlternativeLimitations(candidate),
    });
  }

  candidates.sort((a, b) => {
    if (a.monthlyEstimatedCost !== b.monthlyEstimatedCost) {
      return a.monthlyEstimatedCost - b.monthlyEstimatedCost;
    }
    if (TIER_RANK[b.tier] !== TIER_RANK[a.tier]) {
      return TIER_RANK[b.tier] - TIER_RANK[a.tier];
    }
    return `${a.provider}:${a.modelId}`.localeCompare(`${b.provider}:${b.modelId}`);
  });

  const alternatives = candidates.slice(0, options.maxAlternativesPerWorkload);
  const recommendedModel = alternatives[0] ?? null;

  if (!recommendedModel) {
    return {
      applicable: false,
      reason: `No cheaper verified model meets the "${workload.qualityRequirement}" quality requirement, "${workload.taskType}" task type, and context window.`,
      recommendedModel: null,
      alternatives: [],
    };
  }

  return {
    applicable: true,
    reason: `Switching to ${recommendedModel.displayName} reduces monthly cost from $${baseline.totalMonthlyCost} to $${recommendedModel.monthlyEstimatedCost} while meeting the "${workload.qualityRequirement}" quality requirement.`,
    recommendedModel,
    alternatives,
  };
}
