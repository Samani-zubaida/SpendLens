import type { EngineOptions, EngineWorkload } from "@/lib/schemas";
import type { WorkloadBaseCostResult } from "@/types/engine";
import { addUsd, calculateTokenCostUsd, multiplyUsd } from "./money";
import { resolveEffectiveModelPricing } from "./resolve-model-pricing";

export function getWorkloadKey(
  workload: EngineWorkload,
  index: number
): string {
  return workload.id?.trim() || `workload-${index + 1}`;
}

export function getWorkloadDisplayName(
  workload: EngineWorkload,
  index: number
): string {
  return workload.name?.trim() || `Workload ${index + 1} (${workload.modelId})`;
}

/**
 * Calculates deterministic monthly and annual baseline token costs for a single workload.
 */
export function calculateBaseCost(params: {
  workload: EngineWorkload;
  index?: number;
  options: EngineOptions;
}): WorkloadBaseCostResult {
  const { workload, index = 0, options } = params;
  const workloadKey = getWorkloadKey(workload, index);
  const workloadName = getWorkloadDisplayName(workload, index);

  const monthlyInputTokens = workload.monthlyRequests * workload.avgInputTokens;
  const monthlyOutputTokens = workload.monthlyRequests * workload.avgOutputTokens;

  const resolvedPricing = resolveEffectiveModelPricing({
    provider: workload.provider,
    modelId: workload.modelId,
    avgInputTokens: workload.avgInputTokens,
    avgOutputTokens: workload.avgOutputTokens,
    options,
  });

  const warnings = [...resolvedPricing.warnings];
  const assumptions = [...resolvedPricing.assumptions];

  if (workload.monthlyRequests === 0) {
    assumptions.push("Workload has zero monthly requests; baseline cost is $0.");
  } else if (monthlyInputTokens === 0 && monthlyOutputTokens === 0) {
    assumptions.push("Workload has zero input and output tokens; baseline cost is $0.");
  }

  if (
    !resolvedPricing.pricingResolved ||
    resolvedPricing.inputPricePer1M === null ||
    resolvedPricing.outputPricePer1M === null
  ) {
    return {
      workloadKey,
      workloadName,
      provider: workload.provider,
      requestedModelId: resolvedPricing.requestedModelId,
      effectiveModelId: resolvedPricing.effectiveModelId,
      effectiveDisplayName: resolvedPricing.effectiveDisplayName,
      tier: resolvedPricing.tier,
      qualityRequirement: workload.qualityRequirement,
      taskType: workload.taskType,
      monthlyRequests: workload.monthlyRequests,
      monthlyInputTokens,
      monthlyOutputTokens,
      pricingResolved: false,
      monthlyInputCost: null,
      monthlyOutputCost: null,
      totalMonthlyCost: null,
      totalAnnualCost: null,
      resolvedPricing,
      warnings,
      assumptions,
    };
  }

  const monthlyInputCost = calculateTokenCostUsd(
    monthlyInputTokens,
    resolvedPricing.inputPricePer1M
  );
  const monthlyOutputCost = calculateTokenCostUsd(
    monthlyOutputTokens,
    resolvedPricing.outputPricePer1M
  );
  const totalMonthlyCost = addUsd(monthlyInputCost, monthlyOutputCost);
  const totalAnnualCost = multiplyUsd(totalMonthlyCost, 12);

  return {
    workloadKey,
    workloadName,
    provider: workload.provider,
    requestedModelId: resolvedPricing.requestedModelId,
    effectiveModelId: resolvedPricing.effectiveModelId,
    effectiveDisplayName: resolvedPricing.effectiveDisplayName,
    tier: resolvedPricing.tier,
    qualityRequirement: workload.qualityRequirement,
    taskType: workload.taskType,
    monthlyRequests: workload.monthlyRequests,
    monthlyInputTokens,
    monthlyOutputTokens,
    pricingResolved: true,
    monthlyInputCost,
    monthlyOutputCost,
    totalMonthlyCost,
    totalAnnualCost,
    resolvedPricing,
    warnings,
    assumptions,
  };
}
