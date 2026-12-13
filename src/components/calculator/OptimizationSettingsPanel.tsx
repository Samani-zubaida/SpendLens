"use client";

import React, { useId, useState } from "react";
import { AlertTriangle, Calculator, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  EngineOptionsSchema,
  QUALITY_REQUIREMENTS,
  QUALITY_TIER_LABELS,
  type EngineOptions,
  type QualityRequirement,
  type Workload,
} from "@/lib/schemas";
import { createDefaultEngineOptions } from "./storage";
import { inspectCachingConfigurationGaps } from "./workspace-state";

interface OptimizationSettingsPanelProps {
  workloads: Workload[];
  options: EngineOptions;
  hasCalculatedOnce: boolean;
  isResultStale: boolean;
  onOptionsChange: (nextOptions: EngineOptions) => void;
  onCalculateSavings: () => void;
}

export function OptimizationSettingsPanel({
  workloads,
  options,
  hasCalculatedOnce,
  isResultStale,
  onOptionsChange,
  onCalculateSavings,
}: OptimizationSettingsPanelProps) {
  const formId = useId();
  const [validationError, setValidationError] = useState<string | null>(null);

  const cachingGaps = inspectCachingConfigurationGaps(workloads, options);
  const hasCachingGaps =
    cachingGaps.needsCacheWriteShare.length > 0 ||
    cachingGaps.needsCacheStorageHours.length > 0;

  const applyCandidateOptions = (candidate: EngineOptions) => {
    const parsed = EngineOptionsSchema.safeParse(candidate);
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ??
          "Invalid optimization setting value."
      );
      return;
    }
    setValidationError(null);
    onOptionsChange(parsed.data);
  };

  const handleToggle = (
    key:
      | "applyModelDowngrade"
      | "applyPromptCaching"
      | "applyBatchProcessing"
      | "applyModelRouting",
    checked: boolean
  ) => {
    applyCandidateOptions({
      ...options,
      [key]: checked,
    });
  };

  const handleCommittedEnabledChange = (checked: boolean) => {
    applyCandidateOptions({
      ...options,
      committedCapacity: {
        ...options.committedCapacity,
        enabled: checked,
      },
    });
  };

  const handleDiscountRatePercentChange = (raw: string) => {
    if (raw.trim() === "") {
      applyCandidateOptions({
        ...options,
        committedCapacity: {
          ...options.committedCapacity,
          discountRate: 0,
        },
      });
      return;
    }
    const pct = Number(raw);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setValidationError(
        "Meterline committed-capacity discount must be between 0% and 100%."
      );
      return;
    }
    applyCandidateOptions({
      ...options,
      committedCapacity: {
        ...options.committedCapacity,
        discountRate: Number((pct / 100).toFixed(4)),
      },
    });
  };

  const handleCacheWriteShareChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      applyCandidateOptions({
        ...options,
        caching: {
          ...options.caching,
          cacheWriteShareOfRepeatedPrefix: undefined,
        },
      });
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 1) {
      setValidationError(
        "Cache-write share must be a decimal between 0 and 1 (for example, 0.05)."
      );
      return;
    }
    applyCandidateOptions({
      ...options,
      caching: {
        ...options.caching,
        cacheWriteShareOfRepeatedPrefix: num,
      },
    });
  };

  const handleCacheStorageHoursChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      applyCandidateOptions({
        ...options,
        caching: {
          ...options.caching,
          cacheStorageHoursPerMonth: undefined,
        },
      });
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 744) {
      setValidationError(
        "Cache storage hours per month must be between 0 and 744."
      );
      return;
    }
    applyCandidateOptions({
      ...options,
      caching: {
        ...options.caching,
        cacheStorageHoursPerMonth: num,
      },
    });
  };

  const handleRoutingSplitChange = (raw: string) => {
    const trimmed = raw.trim();
    const num = trimmed === "" ? 0 : Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setValidationError(
        "Model routing split percentage must be between 0 and 100."
      );
      return;
    }
    applyCandidateOptions({
      ...options,
      routing: {
        ...options.routing,
        defaultSplitPercent: num,
      },
    });
  };

  const handleOffPeakPercentChange = (raw: string) => {
    const trimmed = raw.trim();
    const num = trimmed === "" ? 0 : Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setValidationError(
        "Off-peak traffic percentage must be between 0 and 100."
      );
      return;
    }
    applyCandidateOptions({
      ...options,
      offPeakTrafficPercent: num,
    });
  };

  const handleCalculationDateChange = (raw: string) => {
    applyCandidateOptions({
      ...options,
      calculationDate: raw,
    });
  };

  const handleResetDefaults = () => {
    setValidationError(null);
    onOptionsChange(createDefaultEngineOptions());
  };

  const inputClassName =
    "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const discountPercentValue = Math.round(
    options.committedCapacity.discountRate * 10000
  ) / 100;

  return (
    <section
      aria-labelledby="optimization-settings-heading"
      className="rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="optimization-settings-heading"
            className="text-base font-semibold"
          >
            Optimization Settings
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Configure deterministic optimization levers and pricing conditions.
            Results only update when you click <strong>Calculate Savings</strong>.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleResetDefaults}
          className="gap-1.5 text-muted-foreground"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset defaults
        </Button>
      </div>

      {/* Strategy Toggles */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3.5">
          <input
            type="checkbox"
            checked={options.applyModelDowngrade}
            onChange={(e) =>
              handleToggle("applyModelDowngrade", e.target.checked)
            }
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span className="space-y-0.5 text-sm">
            <span className="block font-medium text-foreground">
              Model Downgrade
            </span>
            <span className="block text-xs text-muted-foreground">
              Evaluate verified lower-cost models meeting task &amp; quality
              requirements.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3.5">
          <input
            type="checkbox"
            checked={options.applyPromptCaching}
            onChange={(e) =>
              handleToggle("applyPromptCaching", e.target.checked)
            }
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span className="space-y-0.5 text-sm">
            <span className="block font-medium text-foreground">
              Prompt Caching
            </span>
            <span className="block text-xs text-muted-foreground">
              Apply cached read rates for repeated prefixes when supported and
              fully configured.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3.5">
          <input
            type="checkbox"
            checked={options.applyBatchProcessing}
            onChange={(e) =>
              handleToggle("applyBatchProcessing", e.target.checked)
            }
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span className="space-y-0.5 text-sm">
            <span className="block font-medium text-foreground">
              Batch Processing
            </span>
            <span className="block text-xs text-muted-foreground">
              Apply provider-verified 24h async batch rates on deferrable
              traffic.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3.5">
          <input
            type="checkbox"
            checked={options.applyModelRouting}
            onChange={(e) =>
              handleToggle("applyModelRouting", e.target.checked)
            }
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span className="space-y-0.5 text-sm">
            <span className="block font-medium text-foreground">
              Model Routing
            </span>
            <span className="block text-xs text-muted-foreground">
              Route an explicit percentage of simpler requests to an eligible
              secondary model.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3.5 sm:col-span-2">
          <input
            type="checkbox"
            checked={options.committedCapacity.enabled}
            onChange={(e) => handleCommittedEnabledChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span className="space-y-0.5 text-sm">
            <span className="block font-medium text-foreground">
              Meterline Committed-Capacity Discount
            </span>
            <span className="block text-xs text-muted-foreground">
              Model Meterline&apos;s committed-capacity discount (default 20%)
              on remaining eligible spend after model &amp; token optimizations.
            </span>
          </span>
        </label>
      </div>

      {/* Explicit Numeric Controls */}
      <div className="mt-5 grid grid-cols-1 gap-4 rounded-lg border border-border bg-background p-4 sm:grid-cols-2 lg:grid-cols-3">
        {options.applyPromptCaching && (
          <>
            <div>
              <label
                htmlFor={`${formId}-cache-write`}
                className="block text-xs font-medium text-foreground"
              >
                Cache-Write Share (0–1, optional)
              </label>
              <input
                id={`${formId}-cache-write`}
                type="number"
                min={0}
                max={1}
                step="0.01"
                value={options.caching.cacheWriteShareOfRepeatedPrefix ?? ""}
                onChange={(e) => handleCacheWriteShareChange(e.target.value)}
                placeholder="Unset (required if write fees apply)"
                className={inputClassName}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Fraction of repeated input prefix billed as cache writes (e.g.,
                0.05 = 5%). Left blank, providers with write fees will mark
                caching incomplete rather than guessing.
              </p>
            </div>

            <div>
              <label
                htmlFor={`${formId}-cache-storage`}
                className="block text-xs font-medium text-foreground"
              >
                Cache Storage Hours / Month (0–744, optional)
              </label>
              <input
                id={`${formId}-cache-storage`}
                type="number"
                min={0}
                max={744}
                step="1"
                value={options.caching.cacheStorageHoursPerMonth ?? ""}
                onChange={(e) => handleCacheStorageHoursChange(e.target.value)}
                placeholder="Unset (required if storage fees apply)"
                className={inputClassName}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Explicit cache residency hours for models that charge hourly
                storage (e.g., Gemini Flash). Blank is never treated as free.
              </p>
            </div>
          </>
        )}

        {options.applyModelRouting && (
          <>
            <div>
              <label
                htmlFor={`${formId}-routing-split`}
                className="block text-xs font-medium text-foreground"
              >
                Model Routing Split (% to secondary, 0–100)
              </label>
              <input
                id={`${formId}-routing-split`}
                type="number"
                min={0}
                max={100}
                step="1"
                value={options.routing.defaultSplitPercent}
                onChange={(e) => handleRoutingSplitChange(e.target.value)}
                className={inputClassName}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Set above 0% to route simple traffic explicitly. 0% keeps
                routing disabled without inventing a split.
              </p>
            </div>

            <div>
              <label
                htmlFor={`${formId}-routing-quality`}
                className="block text-xs font-medium text-foreground"
              >
                Secondary Model Minimum Quality
              </label>
              <select
                id={`${formId}-routing-quality`}
                value={options.routing.secondaryMinQuality ?? "inherit"}
                onChange={(e) =>
                  applyCandidateOptions({
                    ...options,
                    routing: {
                      ...options.routing,
                      secondaryMinQuality:
                        e.target.value === "inherit"
                          ? undefined
                          : (e.target.value as QualityRequirement),
                    },
                  })
                }
                className={inputClassName}
              >
                <option value="inherit">Match workload quality tier</option>
                {QUALITY_REQUIREMENTS.map((tier) => (
                  <option key={tier} value={tier}>
                    {QUALITY_TIER_LABELS[tier]}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {options.committedCapacity.enabled && (
          <div>
            <label
              htmlFor={`${formId}-discount-rate`}
              className="block text-xs font-medium text-foreground"
            >
              Meterline Commitment Discount (%, 0–100)
            </label>
            <input
              id={`${formId}-discount-rate`}
              type="number"
              min={0}
              max={100}
              step="1"
              value={discountPercentValue}
              onChange={(e) => handleDiscountRatePercentChange(e.target.value)}
              className={inputClassName}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Default 20% Meterline committed-capacity estimate; does not
              represent an active contract.
            </p>
          </div>
        )}

        <div>
          <label
            htmlFor={`${formId}-off-peak`}
            className="block text-xs font-medium text-foreground"
          >
            Off-Peak Traffic Share (%, 0–100)
          </label>
          <input
            id={`${formId}-off-peak`}
            type="number"
            min={0}
            max={100}
            step="1"
            value={options.offPeakTrafficPercent}
            onChange={(e) => handleOffPeakPercentChange(e.target.value)}
            className={inputClassName}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Applies to providers with verified off-peak schedules (e.g., DeepSeek
            UTC 16:30–00:30).
          </p>
        </div>

        <div>
          <label
            htmlFor={`${formId}-calc-date`}
            className="block text-xs font-medium text-foreground"
          >
            Pricing Reference Date
          </label>
          <input
            id={`${formId}-calc-date`}
            type="date"
            value={options.calculationDate}
            onChange={(e) => handleCalculationDateChange(e.target.value)}
            className={inputClassName}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Determines scheduled pricing transitions (e.g., Gemini 3.8 Flash on
            2027-01-01).
          </p>
        </div>
      </div>

      {/* Explicit Caching Configuration Gap Warnings */}
      {hasCachingGaps && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">
                Explicit caching cost inputs missing for active workloads
              </p>
              {cachingGaps.needsCacheWriteShare.map((gap) => (
                <p key={`write-${gap.workloadName}`}>
                  • <strong>{gap.workloadName}</strong> ({gap.modelDisplayName})
                  charges ${gap.cacheWritePricePer1M}/1M cache-write tokens.
                  Leave <em>Cache-Write Share</em> blank to treat caching as
                  incomplete rather than assuming write fees are zero.
                </p>
              ))}
              {cachingGaps.needsCacheStorageHours.map((gap) => (
                <p key={`storage-${gap.workloadName}`}>
                  • <strong>{gap.workloadName}</strong> ({gap.modelDisplayName})
                  charges ${gap.cacheStoragePricePer1MPerHour}/1M tokens/hour for
                  cache storage. Provide <em>Cache Storage Hours / Month</em>{" "}
                  for complete caching savings.
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {validationError && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
        >
          {validationError}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <div className="text-xs text-muted-foreground">
          {workloads.length === 0 ? (
            <span>Add at least one validated workload above to run analysis.</span>
          ) : hasCalculatedOnce && isResultStale ? (
            <span className="font-medium text-amber-700 dark:text-amber-300">
              Workloads or settings changed since the last run. Click Calculate
              Savings to refresh results.
            </span>
          ) : (
            <span>
              Ready to analyze {workloads.length} workload
              {workloads.length === 1 ? "" : "s"} deterministically.
            </span>
          )}
        </div>

        <Button
          type="button"
          size="lg"
          disabled={workloads.length === 0 || Boolean(validationError)}
          onClick={onCalculateSavings}
          className="min-h-11 gap-2"
        >
          <Calculator className="h-4 w-4" aria-hidden="true" />
          Calculate Savings
        </Button>
      </div>
    </section>
  );
}
