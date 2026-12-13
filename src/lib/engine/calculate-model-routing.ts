import { getModelById, MODEL_PRICING_CATALOG } from "@/data/model-pricing";
import type {
  EngineOptions,
  EngineWorkload,
  ModelCatalogEntry,
} from "@/lib/schemas";
import type {
  ModelRoutingResult,
  WorkloadBaseCostResult,
} from "@/types/engine";
import { calculateBaseCost } from "./calculate-base-cost";
import { meetsQualityRequirement } from "./calculate-model-downgrade";
import {
  addUsd,
  calculateSavingsPercent,
  multiplyUsd,
  subtractUsd,
} from "./money";

export function resolveRoutingSplitPercent(
  workload: EngineWorkload,
  workloadKey: string,
  options: EngineOptions
): number {
  const perWorkload = options.routing.perWorkloadSplitPercent[workloadKey];
  if (perWorkload !== undefined) {
    return perWorkload;
  }
  const perTask = options.routing.splitPercentByTask[workload.taskType];
  if (perTask !== undefined) {
    return perTask;
  }
  return options.routing.defaultSplitPercent;
}

function validateSecondaryCandidate(params: {
  candidate: ModelCatalogEntry;
  workload: EngineWorkload;
  baseline: WorkloadBaseCostResult;
  minQuality: EngineWorkload["qualityRequirement"];
  options: EngineOptions;
}): { valid: true; monthlyCost: number } | { valid: false; reason: string } {
  const { candidate, workload, baseline, minQuality, options } = params;
  const totalRequestTokens = workload.avgInputTokens + workload.avgOutputTokens;

  if (candidate.apiAvailability !== "available") {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" is ${candidate.apiAvailability} via the provider API.`,
    };
  }
  if (
    candidate.pricingStatus !== "verified" ||
    candidate.inputPricePer1M === null ||
    candidate.outputPricePer1M === null
  ) {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" has unknown pricing.`,
    };
  }
  if (
    candidate.provider === baseline.provider &&
    candidate.id === baseline.effectiveModelId
  ) {
    return {
      valid: false,
      reason: "Secondary routing model cannot be identical to the primary model.",
    };
  }
  if (!meetsQualityRequirement(candidate.tier, minQuality)) {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" (${candidate.tier}) does not meet the required "${minQuality}" quality floor.`,
    };
  }
  if (!candidate.supportedTaskTypes.includes(workload.taskType)) {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" does not support task type "${workload.taskType}".`,
    };
  }
  if (
    candidate.contextWindowTokens !== null &&
    totalRequestTokens > candidate.contextWindowTokens
  ) {
    return {
      valid: false,
      reason: `Request size (${totalRequestTokens.toLocaleString()} tokens) exceeds "${candidate.id}" context window (${candidate.contextWindowTokens.toLocaleString()} tokens).`,
    };
  }

  const candidateResult = calculateBaseCost({
    workload: {
      ...workload,
      provider: candidate.provider,
      modelId: candidate.id,
    },
    options,
  });

  if (
    !candidateResult.pricingResolved ||
    candidateResult.totalMonthlyCost === null ||
    baseline.totalMonthlyCost === null
  ) {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" pricing could not be resolved.`,
    };
  }

  if (candidateResult.totalMonthlyCost >= baseline.totalMonthlyCost) {
    return {
      valid: false,
      reason: `Secondary model "${candidate.id}" ($${candidateResult.totalMonthlyCost}) is not cheaper than primary model "${baseline.effectiveModelId}" ($${baseline.totalMonthlyCost}).`,
    };
  }

  return {
    valid: true,
    monthlyCost: candidateResult.totalMonthlyCost,
  };
}

/**
 * Evaluates splitting a workload between the primary model and a cheaper eligible
 * secondary model using only an explicit, configurable routing percentage.
 */
export function calculateModelRouting(params: {
  workload: EngineWorkload;
  workloadKey: string;
  baseline: WorkloadBaseCostResult;
  options: EngineOptions;
}): ModelRoutingResult {
  const { workload, workloadKey, baseline, options } = params;
  const routingPercentage = resolveRoutingSplitPercent(
    workload,
    workloadKey,
    options
  );

  if (!baseline.pricingResolved || baseline.totalMonthlyCost === null) {
    return {
      applicable: false,
      eligibleForRouting: false,
      routingPercentage: 0,
      reason:
        "Cannot evaluate model routing because primary model pricing is unknown.",
      primaryPortion: null,
      secondaryPortion: null,
      routedMonthlyCost: null,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  if (baseline.totalMonthlyCost <= 0 || workload.monthlyRequests <= 0) {
    return {
      applicable: false,
      eligibleForRouting: false,
      routingPercentage: 0,
      reason: "Workload has zero monthly spend or requests; routing yields $0.",
      primaryPortion: null,
      secondaryPortion: null,
      routedMonthlyCost: baseline.totalMonthlyCost,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  const requiredSecondaryQuality =
    options.routing.secondaryMinQuality ?? workload.qualityRequirement;

  let selectedSecondaryEntry: ModelCatalogEntry | null = null;
  let selectedSecondaryCost: number | null = null;

  if (options.routing.secondaryModel) {
    const requested = getModelById(
      options.routing.secondaryModel.provider,
      options.routing.secondaryModel.modelId
    );
    if (!requested) {
      return {
        applicable: false,
        eligibleForRouting: false,
        routingPercentage: 0,
        reason: `Configured secondary model "${options.routing.secondaryModel.modelId}" for provider "${options.routing.secondaryModel.provider}" was not found in the catalog.`,
        primaryPortion: null,
        secondaryPortion: null,
        routedMonthlyCost: baseline.totalMonthlyCost,
        monthlySavings: 0,
        savingsPercentage: 0,
        assumptions: [],
      };
    }

    const validation = validateSecondaryCandidate({
      candidate: requested,
      workload,
      baseline,
      minQuality: requiredSecondaryQuality,
      options,
    });

    if (!validation.valid) {
      return {
        applicable: false,
        eligibleForRouting: false,
        routingPercentage: 0,
        reason: validation.reason,
        primaryPortion: null,
        secondaryPortion: null,
        routedMonthlyCost: baseline.totalMonthlyCost,
        monthlySavings: 0,
        savingsPercentage: 0,
        assumptions: [],
      };
    }

    selectedSecondaryEntry = requested;
    selectedSecondaryCost = validation.monthlyCost;
  } else {
    for (const candidate of MODEL_PRICING_CATALOG) {
      const validation = validateSecondaryCandidate({
        candidate,
        workload,
        baseline,
        minQuality: requiredSecondaryQuality,
        options,
      });
      if (
        validation.valid &&
        (selectedSecondaryCost === null ||
          validation.monthlyCost < selectedSecondaryCost)
      ) {
        selectedSecondaryCost = validation.monthlyCost;
        selectedSecondaryEntry = candidate;
      }
    }
  }

  if (!selectedSecondaryEntry || selectedSecondaryCost === null) {
    return {
      applicable: false,
      eligibleForRouting: false,
      routingPercentage: 0,
      reason: `No cheaper verified secondary model meets the "${requiredSecondaryQuality}" quality requirement, "${workload.taskType}" task type, availability, and context window.`,
      primaryPortion: null,
      secondaryPortion: null,
      routedMonthlyCost: baseline.totalMonthlyCost,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [],
    };
  }

  if (routingPercentage <= 0) {
    return {
      applicable: false,
      eligibleForRouting: true,
      routingPercentage: 0,
      reason: `Routing is eligible (e.g., simpler requests could route to ${selectedSecondaryEntry.displayName}), but configured routing split is 0%; SpendLens does not invent an unconfigured routing percentage.`,
      primaryPortion: null,
      secondaryPortion: null,
      routedMonthlyCost: baseline.totalMonthlyCost,
      monthlySavings: 0,
      savingsPercentage: 0,
      assumptions: [
        "No routing split percentage configured (default 0%). Configure EngineOptions.routing to model traffic splitting.",
      ],
    };
  }

  const secondaryRatio = routingPercentage / 100;
  const primaryRatio = 1 - secondaryRatio;

  const primaryRequests = workload.monthlyRequests * primaryRatio;
  const secondaryRequests = workload.monthlyRequests * secondaryRatio;

  const primaryCost = multiplyUsd(baseline.totalMonthlyCost, primaryRatio);
  const secondaryCost = multiplyUsd(selectedSecondaryCost, secondaryRatio);
  const routedMonthlyCost = addUsd(primaryCost, secondaryCost);
  const monthlySavings = subtractUsd(
    baseline.totalMonthlyCost,
    routedMonthlyCost
  );

  return {
    applicable: monthlySavings > 0,
    eligibleForRouting: true,
    routingPercentage,
    reason: `Routes ${routingPercentage}% of ${workload.taskType} requests to ${selectedSecondaryEntry.displayName} while keeping ${100 - routingPercentage}% on ${baseline.effectiveDisplayName}.`,
    primaryPortion: {
      role: "primary",
      provider: baseline.provider,
      modelId: baseline.effectiveModelId,
      displayName: baseline.effectiveDisplayName,
      tier: baseline.tier,
      trafficPercent: 100 - routingPercentage,
      monthlyRequests: primaryRequests,
      monthlyCost: primaryCost,
    },
    secondaryPortion: {
      role: "secondary",
      provider: selectedSecondaryEntry.provider,
      modelId: selectedSecondaryEntry.id,
      displayName: selectedSecondaryEntry.displayName,
      tier: selectedSecondaryEntry.tier,
      trafficPercent: routingPercentage,
      monthlyRequests: secondaryRequests,
      monthlyCost: secondaryCost,
    },
    routedMonthlyCost,
    monthlySavings: Math.max(0, monthlySavings),
    savingsPercentage: calculateSavingsPercent(
      baseline.totalMonthlyCost,
      Math.max(0, monthlySavings)
    ),
    assumptions: [
      `Applied explicit ${routingPercentage}% secondary-model routing split to ${selectedSecondaryEntry.displayName} (min quality: ${requiredSecondaryQuality}); assumes a classifier/router identifies simpler requests without degrading output quality.`,
    ],
  };
}
