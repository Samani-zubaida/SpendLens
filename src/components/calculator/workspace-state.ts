import { ZodError } from "zod";
import {
  calculateOptimizedPortfolio,
  resolveEffectiveModelPricing,
} from "@/lib/engine";
import {
  WORKLOAD_NUMERIC_LIMITS,
  WorkloadSchema,
  type EngineOptions,
  type Workload,
} from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";

export interface CachingConfigGapReport {
  needsCacheWriteShare: Array<{
    workloadName: string;
    modelDisplayName: string;
    cacheWritePricePer1M: number;
  }>;
  needsCacheStorageHours: Array<{
    workloadName: string;
    modelDisplayName: string;
    cacheStoragePricePer1MPerHour: number;
  }>;
}

export function addWorkloadToList(
  workloads: Workload[],
  candidate: Workload
):
  | { ok: true; workloads: Workload[] }
  | { ok: false; error: string } {
  if (workloads.length >= WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection) {
    return {
      ok: false,
      error: `You can analyze up to ${WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection} workloads at once.`,
    };
  }

  const parsed = WorkloadSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Workload did not pass schema validation.",
    };
  }

  const withId: Workload = {
    ...parsed.data,
    id: parsed.data.id ?? `wl-${Date.now()}-${workloads.length + 1}`,
  };

  return {
    ok: true,
    workloads: [...workloads, withId],
  };
}

export function updateWorkloadAtIndex(
  workloads: Workload[],
  index: number,
  candidate: Workload
):
  | { ok: true; workloads: Workload[] }
  | { ok: false; error: string } {
  if (index < 0 || index >= workloads.length) {
    return {
      ok: false,
      error: "Selected workload no longer exists.",
    };
  }

  const parsed = WorkloadSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Updated workload did not pass schema validation.",
    };
  }

  const existingId = workloads[index]?.id;
  const next = workloads.map((item, idx) =>
    idx === index
      ? {
          ...parsed.data,
          id: parsed.data.id ?? existingId ?? `wl-${idx + 1}`,
        }
      : item
  );

  return {
    ok: true,
    workloads: next,
  };
}

export function removeWorkloadAtIndex(
  workloads: Workload[],
  index: number
): Workload[] {
  if (index < 0 || index >= workloads.length) {
    return workloads;
  }
  return workloads.filter((_, idx) => idx !== index);
}

/**
 * Checks whether any active workload with repeated input prefixes uses a model
 * that charges explicit cache-write or cache-storage fees while the corresponding
 * EngineOptions caching inputs remain unconfigured.
 */
export function inspectCachingConfigurationGaps(
  workloads: Workload[],
  options: EngineOptions
): CachingConfigGapReport {
  const needsCacheWriteShare: CachingConfigGapReport["needsCacheWriteShare"] =
    [];
  const needsCacheStorageHours: CachingConfigGapReport["needsCacheStorageHours"] =
    [];

  if (!options.applyPromptCaching) {
    return { needsCacheWriteShare, needsCacheStorageHours };
  }

  workloads.forEach((wl, index) => {
    if (wl.repeatedPrefixPercent <= 0) {
      return;
    }

    try {
      const resolved = resolveEffectiveModelPricing({
        provider: wl.provider,
        modelId: wl.modelId,
        avgInputTokens: wl.avgInputTokens,
        avgOutputTokens: wl.avgOutputTokens,
        options,
      });

      const workloadName = wl.name || `Workload ${index + 1}`;

      if (
        resolved.pricingResolved &&
        resolved.cachedInputPricePer1M !== null &&
        resolved.cacheWritePricePer1M !== null &&
        options.caching.cacheWriteShareOfRepeatedPrefix === undefined
      ) {
        needsCacheWriteShare.push({
          workloadName,
          modelDisplayName: resolved.effectiveDisplayName,
          cacheWritePricePer1M: resolved.cacheWritePricePer1M,
        });
      }

      if (
        resolved.pricingResolved &&
        resolved.cachedInputPricePer1M !== null &&
        resolved.cacheStoragePricePer1MPerHour !== null &&
        resolved.cacheStoragePricePer1MPerHour > 0 &&
        options.caching.cacheStorageHoursPerMonth === undefined
      ) {
        needsCacheStorageHours.push({
          workloadName,
          modelDisplayName: resolved.effectiveDisplayName,
          cacheStoragePricePer1MPerHour: resolved.cacheStoragePricePer1MPerHour,
        });
      }
    } catch {
      // Unknown catalog entries are surfaced later by the deterministic engine
    }
  });

  return {
    needsCacheWriteShare,
    needsCacheStorageHours,
  };
}

export type SavingsCalculationOutcome =
  | {
      ok: true;
      summary: PortfolioOptimizationSummary;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Executes the deterministic SpendLens cost engine on explicit user request.
 * Never auto-called on edits; catches schema or runtime errors gracefully.
 */
export function runSavingsCalculation(
  workloads: Workload[],
  options: EngineOptions
): SavingsCalculationOutcome {
  if (workloads.length === 0) {
    return {
      ok: false,
      error: "Add at least one validated workload before calculating savings.",
    };
  }

  try {
    const summary = calculateOptimizedPortfolio({
      workloads,
      options,
    });
    return {
      ok: true,
      summary,
    };
  } catch (err) {
    if (err instanceof ZodError) {
      return {
        ok: false,
        error:
          err.issues[0]?.message ??
          "Workloads or optimization settings failed validation.",
      };
    }

    if (err instanceof Error && err.message.trim().length > 0) {
      return {
        ok: false,
        error: err.message,
      };
    }

    return {
      ok: false,
      error: "Unable to calculate savings for the current workload configuration.",
    };
  }
}
