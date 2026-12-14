"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  BarChart3,
  Bell,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import { OptimizationSettingsPanel } from "@/components/calculator/OptimizationSettingsPanel";
import {
  writeCalculationClientSnapshot,
  writeWorkspaceClientSnapshot,
} from "@/components/calculator/storage";
import { runSavingsCalculation } from "@/components/calculator/workspace-state";
import {
  buildDashboardViewModel,
  formatPercent,
  formatUsd,
} from "@/components/dashboard/dashboard-selectors";
import { SaveReportCard } from "@/components/dashboard/SaveReportCard";
import { TestReportEmailCard } from "@/components/dashboard/TestReportEmailCard";
import {
  useIsHydrated,
  useWorkspaceCalculationState,
} from "@/components/layout/use-spendlens-stores";
import { Button } from "@/components/ui/button";
import type { EngineOptions } from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import { AnalysisCharts } from "./AnalysisCharts";
import { OptimizationRecommendationsGrid } from "./OptimizationRecommendationsGrid";

function filterSummaryToWorkload(
  summary: PortfolioOptimizationSummary,
  workloadKey: string
): PortfolioOptimizationSummary {
  const item = summary.workloads.find((w) => w.workloadKey === workloadKey);
  if (!item) return summary;

  const resolved =
    item.baseline.pricingResolved && item.baseline.totalMonthlyCost !== null;
  const baselineSpend = resolved ? (item.baseline.totalMonthlyCost ?? 0) : 0;
  const optimizedSpend =
    resolved && item.combined.optimizedMonthlyCost !== null
      ? item.combined.optimizedMonthlyCost
      : baselineSpend;
  const monthlySavings = resolved ? item.combined.monthlySavings : 0;
  const annualSavings = resolved ? item.combined.annualSavings : 0;
  const savingsPercentage = resolved ? item.combined.savingsPercentage : 0;

  return {
    ...summary,
    unresolvedWorkloadCount: item.baseline.pricingResolved ? 0 : 1,
    hasIncompletePricing: !item.baseline.pricingResolved,
    hasIncompleteCachingCalculations:
      item.standaloneLevers.promptCaching.status === "incomplete",
    totalCurrentMonthlySpend: baselineSpend,
    totalOptimizedMonthlySpend: optimizedSpend,
    totalMonthlySavings: monthlySavings,
    totalAnnualSavings: annualSavings,
    savingsPercentage,
    standaloneSavingsByLever: {
      modelDowngrade: item.standaloneLevers.modelDowngrade.recommendedModel
        ?.estimatedMonthlySavings ?? 0,
      promptCaching: item.standaloneLevers.promptCaching.monthlySavings,
      batchProcessing: item.standaloneLevers.batchProcessing.monthlySavings,
      modelRouting: item.standaloneLevers.modelRouting.monthlySavings,
    },
    combinedSavingsByStage: {
      modelSelection: item.combined.leverAttribution.modelSelectionSavings,
      tokenOptimizations:
        item.combined.leverAttribution.tokenOptimizationSavings,
      committedCapacity:
        item.combined.leverAttribution.committedCapacitySavings,
    },
    workloads: [item],
    warnings: item.warnings,
    assumptions: item.assumptions,
  };
}

export function CostAnalysisClient() {
  const hydrated = useIsHydrated();
  const { workspace, calculation, isStale } = useWorkspaceCalculationState();

  const [selectedWorkloadKey, setSelectedWorkloadKey] = useState<string>("all");
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [justRecalculated, setJustRecalculated] = useState(false);

  const workloads = workspace.workloads;
  const options = workspace.options;

  const fullSummary = calculation.snapshot?.summary ?? null;

  const effectiveSummary = useMemo(() => {
    if (!fullSummary) return null;
    if (selectedWorkloadKey === "all") return fullSummary;
    const exists = fullSummary.workloads.some(
      (w) => w.workloadKey === selectedWorkloadKey
    );
    return exists
      ? filterSummaryToWorkload(fullSummary, selectedWorkloadKey)
      : fullSummary;
  }, [fullSummary, selectedWorkloadKey]);

  const view = useMemo(
    () => (effectiveSummary ? buildDashboardViewModel(effectiveSummary) : null),
    [effectiveSummary]
  );

  const handleOptionsChange = (nextOptions: EngineOptions) => {
    writeWorkspaceClientSnapshot({
      workloads,
      options: nextOptions,
    });
    setJustRecalculated(false);
  };

  const handleDateChange = (nextDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    handleOptionsChange({
      ...options,
      calculationDate: nextDate,
    });
  };

  const handleRecalculate = () => {
    if (workloads.length === 0 || isRecalculating) return;
    setCalcError(null);
    setIsRecalculating(true);

    const outcome = runSavingsCalculation(workloads, options);
    if (!outcome.ok) {
      setIsRecalculating(false);
      setCalcError(outcome.error);
      return;
    }

    writeCalculationClientSnapshot({
      workloads,
      options,
      summary: outcome.summary,
    });
    setIsRecalculating(false);
    setJustRecalculated(true);
    setShowSettingsDrawer(false);
    setSelectedWorkloadKey("all");

    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (!hydrated) {
    return (
      <div className="space-y-6" aria-label="Loading cost analysis">
        <div className="h-20 animate-pulse rounded-xl border border-border bg-card" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-border bg-card"
            />
          ))}
        </div>
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action & Filter Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 xl:flex-row xl:items-center">
        <div>
          <h1
            id="cost-analysis-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Cost Analysis
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Understand your LLM spending and identify opportunities to reduce
            costs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Pricing Reference Date */}
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs">
            <Calendar
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="sr-only">Pricing reference date</span>
            <input
              type="date"
              value={options.calculationDate}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Pricing reference date"
              className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
            />
          </label>

          {/* Workload Filter */}
          {fullSummary && fullSummary.workloads.length > 1 && (
            <select
              aria-label="Filter analysis by workload"
              value={selectedWorkloadKey}
              onChange={(e) => setSelectedWorkloadKey(e.target.value)}
              className="min-h-9 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">
                All Workloads ({fullSummary.workloads.length})
              </option>
              {fullSummary.workloads.map((w) => (
                <option key={w.workloadKey} value={w.workloadKey}>
                  {w.workloadName}
                </option>
              ))}
            </select>
          )}

          {/* Toggle Optimization Controls */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={showSettingsDrawer}
            onClick={() => setShowSettingsDrawer((prev) => !prev)}
            className="min-h-9 gap-1.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Optimization Levers</span>
            {showSettingsDrawer ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>

          {/* Recalculate */}
          <Button
            type="button"
            disabled={workloads.length === 0 || isRecalculating}
            onClick={handleRecalculate}
            className="min-h-9 gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
          >
            {isRecalculating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Calculator className="h-4 w-4" aria-hidden="true" />
            )}
            {fullSummary ? "Recalculate" : "Calculate Costs"}
          </Button>

          {fullSummary && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="min-h-9 gap-1.5 border-emerald-600/30 text-emerald-800 hover:bg-accent"
            >
              <a href="#save-report-section">
                <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                Save Report
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Collapsible Optimization Settings Panel */}
      {showSettingsDrawer && (
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <OptimizationSettingsPanel
            workloads={workloads}
            options={options}
            hasCalculatedOnce={fullSummary !== null}
            isResultStale={isStale}
            onOptionsChange={handleOptionsChange}
            onCalculateSavings={handleRecalculate}
          />
        </div>
      )}

      {/* Calculation Status & Warnings */}
      {calcError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Cost Calculation Failed</p>
            <p className="mt-0.5 text-xs">{calcError}</p>
          </div>
        </div>
      )}

      {justRecalculated && !isStale && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-600/30 bg-accent px-4 py-2.5 text-xs text-accent-foreground"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Analysis refreshed deterministically using pricing as of{" "}
            <strong className="font-mono">{options.calculationDate}</strong>.
          </span>
        </div>
      )}

      {isStale && fullSummary && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-950 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your workloads or optimization lever settings have changed since
              the snapshot below was calculated. Click{" "}
              <strong>Recalculate</strong> to update all charts and totals.
            </span>
          </div>
          <Button
            type="button"
            size="xs"
            onClick={handleRecalculate}
            disabled={workloads.length === 0 || isRecalculating}
            className="bg-amber-900 text-white hover:bg-amber-800"
          >
            Recalculate Now
          </Button>
        </div>
      )}

      {/* Empty State when no workloads or not calculated yet */}
      {!view || !fullSummary ? (
        <div className="space-y-6">
          <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <BarChart3
              className="h-10 w-10 text-muted-foreground/60"
              aria-hidden="true"
            />
            <h2 className="mt-4 text-lg font-semibold text-foreground">
              {workloads.length === 0
                ? "Add workloads to analyze spending"
                : "Ready to run deterministic cost analysis"}
            </h2>
            <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
              {workloads.length === 0
                ? "SpendLens requires at least one validated workload before computing provider costs, charts, and optimization recommendations."
                : `You have ${workloads.length} workload(s) configured. Adjust Optimization Levers above if needed, then click Calculate Costs to view full-width charts and recommendations.`}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {workloads.length === 0 ? (
                <Button
                  asChild
                  size="lg"
                  className="min-h-11 gap-2 bg-slate-900 text-white hover:bg-slate-800"
                >
                  <Link href="/workloads/new">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Workload
                  </Link>
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleRecalculate}
                    disabled={isRecalculating}
                    className="min-h-11 gap-2 bg-slate-900 text-white hover:bg-slate-800"
                  >
                    <Calculator className="h-4 w-4" aria-hidden="true" />
                    Calculate Costs
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    onClick={() => setShowSettingsDrawer(true)}
                  >
                    Review Optimization Levers
                  </Button>
                </>
              )}
            </div>
          </section>

          {workloads.length > 0 && !showSettingsDrawer && (
            <OptimizationSettingsPanel
              workloads={workloads}
              options={options}
              hasCalculatedOnce={false}
              isResultStale={false}
              onOptionsChange={handleOptionsChange}
              onCalculateSavings={handleRecalculate}
            />
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {/* 4 Prominent Summary KPI Cards */}
          <section aria-label="Cost summary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-5">
              <p className="text-xs font-medium text-muted-foreground">
                Current Estimated Cost
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {view.completeness.resolvedWorkloadCount > 0
                  ? formatUsd(view.kpis.totalCurrentMonthlySpend)
                  : "Unavailable"}
                <span className="text-xs font-normal text-muted-foreground">
                  /mo
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {view.completeness.hasIncompletePricing
                  ? `Partial total (${view.completeness.resolvedWorkloadCount}/${view.completeness.totalWorkloadCount} resolved)`
                  : `Baseline as of ${view.calculationDate}`}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <p className="text-xs font-medium text-muted-foreground">
                Optimized Estimated Cost
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {view.completeness.resolvedWorkloadCount > 0
                  ? formatUsd(view.kpis.totalOptimizedMonthlySpend)
                  : "Unavailable"}
                <span className="text-xs font-normal text-muted-foreground">
                  /mo
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {view.completeness.isPartialTotals
                  ? "Subject to incomplete pricing warnings"
                  : "After non-overlapping lever stages"}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-600/30 bg-card p-5">
              <p className="text-xs font-medium text-muted-foreground">
                Potential Savings
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
                <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
                {view.completeness.resolvedWorkloadCount > 0
                  ? formatUsd(view.kpis.totalMonthlySavings)
                  : "Unavailable"}
                <span className="text-xs font-normal text-muted-foreground">
                  /mo
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Annualized:{" "}
                <strong className="text-foreground">
                  {formatUsd(view.kpis.totalAnnualSavings)}/yr
                </strong>
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <p className="text-xs font-medium text-muted-foreground">
                Savings Percentage
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {view.completeness.resolvedWorkloadCount > 0
                  ? formatPercent(view.kpis.savingsPercentage)
                  : "Unavailable"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Across resolved baseline spend
              </p>
            </div>
          </section>

          {/* Incomplete Pricing Warning */}
          {(view.completeness.isPartialTotals ||
            view.completeness.warnings.length > 0) && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="space-y-2 text-xs">
                  <p className="text-sm font-semibold">
                    {view.completeness.hasIncompletePricing
                      ? "Incomplete Pricing Detected — Showing Confirmed Partial Totals Only"
                      : "Incomplete Optimization Configuration — Review Warnings Below"}
                  </p>
                  {view.completeness.unresolvedWorkloads.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4">
                      {view.completeness.unresolvedWorkloads.map((u) => (
                        <li key={u.workloadKey}>
                          <strong>{u.workloadName}</strong> — {u.providerLabel}{" "}
                          (<span className="font-mono">{u.modelId}</span>)
                        </li>
                      ))}
                    </ul>
                  )}
                  {view.completeness.warnings.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4">
                      {view.completeness.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Business Threshold Notices */}
          {view.thresholdBanner?.kind === "high_savings" && (
            <div className="rounded-xl border border-emerald-600/30 bg-accent/60 p-5 text-accent-foreground">
              <div className="flex items-start gap-3">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold">
                    {view.thresholdBanner.title}
                  </h2>
                  <p className="text-sm leading-relaxed">
                    {view.thresholdBanner.message}
                  </p>
                </div>
              </div>
            </div>
          )}

          {view.thresholdBanner?.kind === "low_savings" && (
            <div className="rounded-xl border border-border bg-card p-5 text-foreground">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="space-y-2">
                  <h2 className="text-sm font-semibold">
                    {view.thresholdBanner.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {view.thresholdBanner.message}
                  </p>
                  <div className="flex items-start gap-2 rounded-lg border border-dashed border-border bg-background p-3 text-xs text-muted-foreground">
                    <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{view.thresholdBanner.priceDropPlaceholderLabel}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Main Full-Width Visualization + 2x2 Secondary Grid */}
          <AnalysisCharts
            view={view}
            isFiltered={selectedWorkloadKey !== "all"}
          />

          {/* 5 Optimization Strategy Recommendation Cards */}
          <OptimizationRecommendationsGrid
            summary={effectiveSummary!}
            options={options}
          />

          {/* Per-Workload Breakdown Table */}
          <section className="rounded-xl border border-border bg-card p-6 text-card-foreground">
            <div className="mb-4">
              <h2
                id="analysis-breakdown-table-heading"
                className="text-base font-semibold text-foreground"
              >
                Per-Workload Cost &amp; Model Recommendations
              </h2>
              <p className="text-xs text-muted-foreground">
                Verified current spend vs. optimized model selection and token
                lever stack.
              </p>
            </div>

            <div
              className="spendlens-table-container"
              role="region"
              tabIndex={0}
              aria-labelledby="analysis-breakdown-table-heading"
            >
              <table className="spendlens-responsive-table text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-semibold text-muted-foreground">
                    <th scope="col" className="py-3 pr-4">
                      Workload
                    </th>
                    <th scope="col" className="py-3 pr-4">
                      Current Model
                    </th>
                    <th scope="col" className="py-3 pr-4 text-right">
                      Current / Mo
                    </th>
                    <th scope="col" className="py-3 pr-4">
                      Recommended Setup
                    </th>
                    <th scope="col" className="py-3 pr-4 text-right">
                      Optimized / Mo
                    </th>
                    <th scope="col" className="py-3 text-right">
                      Savings / Mo
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {view.workloads.map((row) => (
                    <tr key={row.workloadKey}>
                      <th
                        scope="row"
                        className="py-3.5 pr-4 align-top font-semibold text-foreground"
                      >
                        {row.workloadName}
                      </th>
                      <td
                        data-label="Current Model"
                        className="py-3.5 pr-4 align-top text-xs"
                      >
                        <span className="font-medium text-foreground">
                          {row.currentProviderLabel}
                        </span>
                        <span className="block font-mono text-muted-foreground">
                          {row.currentModelId}
                        </span>
                      </td>
                      <td
                        data-label="Current / Mo"
                        className="py-3.5 pr-4 align-top text-right font-medium tabular-nums"
                      >
                        {formatUsd(row.currentMonthlyCost)}
                      </td>
                      <td
                        data-label="Recommended Setup"
                        className="py-3.5 pr-4 align-top text-xs"
                      >
                        {row.pricingResolved && row.recommendedProviderLabel ? (
                          <>
                            <span className="font-medium text-foreground">
                              {row.recommendedProviderLabel} —{" "}
                              {row.recommendedDisplayName}
                            </span>
                            <span className="block font-mono text-muted-foreground">
                              {row.recommendedModelId}
                            </span>
                            {row.secondaryModelNote && (
                              <span className="mt-0.5 block text-[11px] text-teal-700">
                                {row.secondaryModelNote}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-amber-700">
                            Pricing unavailable
                          </span>
                        )}
                      </td>
                      <td
                        data-label="Optimized / Mo"
                        className="py-3.5 pr-4 align-top text-right font-medium tabular-nums"
                      >
                        {formatUsd(row.optimizedMonthlyCost)}
                      </td>
                      <td
                        data-label="Savings / Mo"
                        className="py-3.5 align-top text-right font-semibold tabular-nums text-emerald-700"
                      >
                        {row.pricingResolved ? (
                          <>
                            {formatUsd(row.monthlySavings)}
                            <span className="block text-[11px] font-normal text-muted-foreground">
                              ({formatPercent(row.savingsPercentage)})
                            </span>
                          </>
                        ) : (
                          <span className="text-amber-700">Unavailable</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Eligible Model Alternatives per Workload */}
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">
              Detailed Rationale &amp; Eligible Model Alternatives
            </h2>
            <div className="grid grid-cols-1 gap-4">
              {view.workloads.map((row) => (
                <article
                  key={`alt-card-${row.workloadKey}`}
                  className="rounded-xl border border-border bg-card p-5 text-card-foreground"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {row.workloadName}
                      </h3>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>
                          {row.currentProviderLabel} ({row.currentModelId})
                        </span>
                        {row.pricingResolved && row.recommendedModelId && (
                          <>
                            <ArrowRight
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span className="font-medium text-foreground">
                              {row.recommendedProviderLabel} (
                              {row.recommendedModelId})
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {row.appliedStrategies.length > 0 ? (
                        row.appliedStrategies.map((strategy) => (
                          <span
                            key={strategy}
                            className="rounded-full border border-emerald-600/30 bg-accent px-2.5 py-0.5 text-[11px] font-medium text-accent-foreground"
                          >
                            {strategy}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">
                          No optimization lever applied
                        </span>
                      )}
                    </div>
                  </div>

                  {row.explanations.length > 0 && (
                    <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {row.explanations.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-4">
                    <p className="text-xs font-medium text-foreground">
                      Eligible Alternatives ({row.alternatives.length}/3)
                    </p>
                    {row.alternatives.length === 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.pricingResolved
                          ? "No cheaper verified model meets this workload's quality tier, task type, and context window requirements."
                          : "Cannot evaluate alternatives because pricing for this workload's model is unresolved."}
                      </p>
                    ) : (
                      <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
                        {row.alternatives.map((alt) => (
                          <div
                            key={`${alt.provider}-${alt.modelId}`}
                            className="rounded-lg border border-border bg-background p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-foreground">
                                  {alt.displayName}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  {alt.providerLabel} • {alt.modelId}
                                </p>
                              </div>
                              <span className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {alt.tierLabel}
                              </span>
                            </div>
                            <p className="mt-2 font-medium tabular-nums text-foreground">
                              {formatUsd(alt.monthlyEstimatedCost)}/mo{" "}
                              <span className="text-emerald-700">
                                (-{formatUsd(alt.estimatedMonthlySavings)} /{" "}
                                {formatPercent(alt.savingsPercentage)})
                              </span>
                            </p>
                            <p className="mt-1 text-muted-foreground">
                              {alt.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Engine Methodology Assumptions */}
          {view.completeness.assumptions.length > 0 && (
            <aside
              aria-label="Calculation assumptions"
              className="rounded-xl border border-border bg-card p-5 text-card-foreground"
            >
              <div className="flex items-start gap-2.5">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Calculation Assumptions
                  </h2>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {view.completeness.assumptions.map((assumption, idx) => (
                      <li key={idx}>{assumption}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </aside>
          )}

          {/* Save Full Portfolio Report & Gmail Delivery */}
          <div id="save-report-section" className="scroll-mt-20 space-y-6">
            <SaveReportCard
              workloads={workloads}
              options={options}
              summary={fullSummary}
              isStale={isStale}
            />

            <TestReportEmailCard summary={fullSummary} />
          </div>
        </div>
      )}
    </div>
  );
}
