import type {
  ModelTier,
  ProviderId,
  QualityRequirement,
  TaskType,
} from "@/lib/schemas";

export interface ResolvedModelPricing {
  requestedModelId: string;
  effectiveModelId: string;
  effectiveDisplayName: string;
  provider: ProviderId;
  tier: ModelTier;
  pricingResolved: boolean;
  wasDeprecationRouted: boolean;
  scheduledPriceApplied: boolean;
  offPeakApplied: boolean;
  inputPricePer1M: number | null;
  outputPricePer1M: number | null;
  cachedInputPricePer1M: number | null;
  cacheWriteMultiplier: number | null;
  cacheWritePricePer1M: number | null;
  cacheStoragePricePer1MPerHour: number | null;
  implicitCachingMinPrefixTokens: number | null;
  cachingBatchCompatibility: "supported" | "unsupported" | "unknown";
  cachingBatchCompatibilityReason: string;
  batchPricingAvailable: boolean;
  batchInputPricePer1M: number | null;
  batchOutputPricePer1M: number | null;
  batchDiscountRate: number | null;
  contextWindowTokens: number | null;
  warnings: string[];
  assumptions: string[];
}

export interface WorkloadBaseCostResult {
  workloadKey: string;
  workloadName: string;
  provider: ProviderId;
  requestedModelId: string;
  effectiveModelId: string;
  effectiveDisplayName: string;
  tier: ModelTier;
  qualityRequirement: QualityRequirement;
  taskType: TaskType;
  monthlyRequests: number;
  monthlyInputTokens: number;
  monthlyOutputTokens: number;
  pricingResolved: boolean;
  monthlyInputCost: number | null;
  monthlyOutputCost: number | null;
  totalMonthlyCost: number | null;
  totalAnnualCost: number | null;
  resolvedPricing: ResolvedModelPricing;
  warnings: string[];
  assumptions: string[];
}

export interface CachingSavingsResult {
  status: "complete" | "incomplete" | "unavailable";
  isReliable: boolean;
  applicable: boolean;
  reason: string;
  eligibleCachedInputTokens: number;
  uncachedInputTokens: number;
  standardInputCost: number | null;
  optimizedInputCost: number | null;
  cacheReadCost: number;
  cacheWriteCost: number;
  cacheStorageCost: number;
  monthlySavings: number;
  savingsPercentage: number;
  warnings: string[];
  assumptions: string[];
}

export interface BatchSavingsResult {
  applicable: boolean;
  reason: string;
  batchRequests: number;
  realtimeRequests: number;
  batchInputTokens: number;
  batchOutputTokens: number;
  standardCostForBatchSlice: number | null;
  batchCostForBatchSlice: number | null;
  monthlySavings: number;
  savingsPercentage: number;
  assumptions: string[];
}

export interface ModelAlternative {
  provider: ProviderId;
  modelId: string;
  displayName: string;
  tier: ModelTier;
  monthlyEstimatedCost: number;
  estimatedMonthlySavings: number;
  savingsPercentage: number;
  reason: string;
  limitations: string[];
}

export interface ModelDowngradeResult {
  applicable: boolean;
  reason: string;
  recommendedModel: ModelAlternative | null;
  alternatives: ModelAlternative[];
}

export interface RoutedPortionBreakdown {
  role: "primary" | "secondary";
  provider: ProviderId;
  modelId: string;
  displayName: string;
  tier: ModelTier;
  trafficPercent: number;
  monthlyRequests: number;
  monthlyCost: number;
}

export interface ModelRoutingResult {
  applicable: boolean;
  eligibleForRouting: boolean;
  routingPercentage: number;
  reason: string;
  primaryPortion: RoutedPortionBreakdown | null;
  secondaryPortion: RoutedPortionBreakdown | null;
  routedMonthlyCost: number | null;
  monthlySavings: number;
  savingsPercentage: number;
  assumptions: string[];
}

export interface CommittedCapacityResult {
  applicable: boolean;
  discountRate: number;
  eligibleSpendBeforeDiscount: number | null;
  monthlyDiscountAmount: number;
  monthlyCostAfterDiscount: number | null;
  reason: string;
}

export interface WorkloadOptimizationBreakdown {
  workloadKey: string;
  workloadName: string;
  baseline: WorkloadBaseCostResult;
  standaloneLevers: {
    modelDowngrade: ModelDowngradeResult;
    promptCaching: CachingSavingsResult;
    batchProcessing: BatchSavingsResult;
    modelRouting: ModelRoutingResult;
  };
  combined: {
    pricingResolved: boolean;
    activeModelStrategy:
      | "original"
      | "downgraded"
      | "routed"
      | "unresolved";
    selectedPrimaryModel: {
      provider: ProviderId;
      modelId: string;
      displayName: string;
      tier: ModelTier;
    };
    selectedSecondaryModel: {
      provider: ProviderId;
      modelId: string;
      displayName: string;
      tier: ModelTier;
      trafficPercent: number;
    } | null;
    stackingMode:
      | "caching_and_batch_stacked"
      | "mutually_exclusive_buckets"
      | "caching_only"
      | "batch_only"
      | "none";
    costAfterModelSelection: number | null;
    costAfterTokenOptimizations: number | null;
    committedCapacity: CommittedCapacityResult;
    optimizedMonthlyCost: number | null;
    optimizedAnnualCost: number | null;
    monthlySavings: number;
    annualSavings: number;
    savingsPercentage: number;
    leverAttribution: {
      modelSelectionSavings: number;
      tokenOptimizationSavings: number;
      committedCapacitySavings: number;
    };
    explanation: string[];
  };
  alternatives: ModelAlternative[];
  warnings: string[];
  assumptions: string[];
}

export interface PortfolioOptimizationSummary {
  calculationDate: string;
  currency: "USD";
  hasIncompletePricing: boolean;
  hasIncompleteCachingCalculations: boolean;
  unresolvedWorkloadCount: number;
  totalCurrentMonthlySpend: number;
  totalOptimizedMonthlySpend: number;
  totalMonthlySavings: number;
  totalAnnualSavings: number;
  savingsPercentage: number;
  standaloneSavingsByLever: {
    modelDowngrade: number;
    promptCaching: number;
    batchProcessing: number;
    modelRouting: number;
  };
  combinedSavingsByStage: {
    modelSelection: number;
    tokenOptimizations: number;
    committedCapacity: number;
  };
  recommendedModel: {
    workloadKey: string;
    workloadName: string;
    provider: ProviderId;
    modelId: string;
    displayName: string;
    tier: ModelTier;
    estimatedMonthlySavings: number;
  } | null;
  workloads: WorkloadOptimizationBreakdown[];
  assumptions: string[];
  warnings: string[];
}
