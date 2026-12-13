import type { EngineOptions, ProviderId } from "@/lib/schemas";
import type { CommittedCapacityResult } from "@/types/engine";
import { multiplyUsd, subtractUsd } from "./money";

/**
 * Applies Meterline's configurable committed-capacity discount (default 20%)
 * once to eligible remaining spend after workload-level optimizations.
 */
export function calculateCommittedCapacityDiscount(params: {
  eligibleSpendBeforeDiscount: number | null;
  provider: ProviderId;
  options: EngineOptions;
}): CommittedCapacityResult {
  const { eligibleSpendBeforeDiscount, provider, options } = params;
  const { enabled, discountRate, eligibleProviders } = options.committedCapacity;

  if (eligibleSpendBeforeDiscount === null) {
    return {
      applicable: false,
      discountRate,
      eligibleSpendBeforeDiscount: null,
      monthlyDiscountAmount: 0,
      monthlyCostAfterDiscount: null,
      reason:
        "Meterline committed-capacity discount cannot be calculated when remaining spend is unknown.",
    };
  }

  if (!enabled || discountRate <= 0) {
    return {
      applicable: false,
      discountRate,
      eligibleSpendBeforeDiscount,
      monthlyDiscountAmount: 0,
      monthlyCostAfterDiscount: eligibleSpendBeforeDiscount,
      reason: "Meterline committed-capacity discount is disabled or 0%.",
    };
  }

  if (eligibleProviders && !eligibleProviders.includes(provider)) {
    return {
      applicable: false,
      discountRate,
      eligibleSpendBeforeDiscount,
      monthlyDiscountAmount: 0,
      monthlyCostAfterDiscount: eligibleSpendBeforeDiscount,
      reason: `Provider "${provider}" is not included in the configured Meterline committed-capacity scope.`,
    };
  }

  if (eligibleSpendBeforeDiscount <= 0) {
    return {
      applicable: false,
      discountRate,
      eligibleSpendBeforeDiscount,
      monthlyDiscountAmount: 0,
      monthlyCostAfterDiscount: 0,
      reason: "Remaining eligible spend is $0; no committed-capacity discount applies.",
    };
  }

  const monthlyDiscountAmount = multiplyUsd(
    eligibleSpendBeforeDiscount,
    discountRate
  );
  const monthlyCostAfterDiscount = subtractUsd(
    eligibleSpendBeforeDiscount,
    monthlyDiscountAmount
  );

  return {
    applicable: true,
    discountRate,
    eligibleSpendBeforeDiscount,
    monthlyDiscountAmount,
    monthlyCostAfterDiscount,
    reason: `Applied ${(discountRate * 100).toFixed(0)}% Meterline committed-capacity discount once to remaining eligible spend ($${eligibleSpendBeforeDiscount}).`,
  };
}
