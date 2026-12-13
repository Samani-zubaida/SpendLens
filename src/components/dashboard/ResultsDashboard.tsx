"use client";

import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Info,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import type { EngineOptions, Workload } from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import {
  buildDashboardViewModel,
  formatPercent,
  formatUsd,
} from "./dashboard-selectors";
import { SaveReportCard } from "./SaveReportCard";
import { SavingsCharts } from "./SavingsCharts";
import { TestReportEmailCard } from "./TestReportEmailCard";

interface ResultsDashboardProps {
  summary: PortfolioOptimizationSummary | null;
  workloads: Workload[];
  options: EngineOptions;
  error: string | null;
  isStale: boolean;
  workloadCount: number;
}

export function ResultsDashboard({
  summary,
  workloads,
  options,
  error,
  isStale,
  workloadCount,
}: ResultsDashboardProps) {
  if (error) {
    return (
      <section
        aria-labelledby="results-dashboard-heading"
        className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-destructive"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <h2
              id="results-dashboard-heading"
              className="text-base font-semibold"
            >
              Cost Calculation Could Not Complete
            </h2>
            <p className="text-sm">{error}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!summary) {
    return (
      <section
        aria-labelledby="results-dashboard-heading"
        className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-card-foreground"
      >
        <h2
          id="results-dashboard-heading"
          className="text-base font-semibold text-foreground"
        >
          Results Dashboard
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
          {workloadCount === 0
            ? "Add one or more validated workloads above, configure your optimization settings, and click Calculate Savings to generate deterministic cost breakdowns and savings charts."
            : `You have ${workloadCount} validated workload${workloadCount === 1 ? "" : "s"} ready. Review Optimization Settings above and click Calculate Savings to view your breakdown and savings visualizations.`}
        </p>
      </section>
    );
  }

  const view = buildDashboardViewModel(summary);

  return (
    <section
      aria-labelledby="results-dashboard-heading"
      className="space-y-6"
    >
      {/* Header & Refresh Context */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="results-dashboard-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Cost Intelligence &amp; Savings Dashboard
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Deterministic engine output pinned to {view.calculationDate} •{" "}
            {view.completeness.resolvedWorkloadCount} of{" "}
            {view.completeness.totalWorkloadCount} workload
            {view.completeness.totalWorkloadCount === 1 ? "" : "s"} pricing-resolved
          </p>
        </div>

        {isStale && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Inputs updated — click Calculate Savings to refresh
          </span>
        )}
      </div>

      {/* Incomplete Pricing / Unresolved Workload Warning */}
      {(view.completeness.isPartialTotals ||
        view.completeness.warnings.length > 0) && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
            <div className="space-y-2 text-sm">
              <p className="font-semibold">
                {view.completeness.hasIncompletePricing
                  ? "Incomplete Pricing Detected — Showing Confirmed Partial Totals Only"
                  : "Incomplete Optimization Details — Review Warnings Below"}
              </p>
              <p className="text-xs leading-relaxed">
                {view.completeness.hasIncompletePricing
                  ? `Spend totals below include only the ${view.completeness.resolvedWorkloadCount} workload(s) with verified pricing. Unresolved workload(s) are never estimated or zero-filled.`
                  : "One or more optimization steps could not be completed without additional pricing/caching configuration. Confirmed savings below exclude unverified components."}
              </p>

              {view.completeness.unresolvedWorkloads.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-background/70 p-3">
                  <p className="text-xs font-semibold">
                    Unresolved Workloads ({view.completeness.unresolvedWorkloads.length}):
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                    {view.completeness.unresolvedWorkloads.map((u) => (
                      <li key={u.workloadKey}>
                        <strong>{u.workloadName}</strong> — {u.providerLabel} (
                        <span className="font-mono">{u.modelId}</span>)
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {view.completeness.warnings.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  {view.completeness.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Business Threshold Messaging */}
      {view.thresholdBanner?.kind === "high_savings" && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-emerald-950 dark:text-emerald-100">
          <div className="flex items-start gap-3">
            <Sparkles
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">
                {view.thresholdBanner.title}
              </h3>
              <p className="text-sm leading-relaxed">
                {view.thresholdBanner.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {view.thresholdBanner?.kind === "low_savings" && (
        <div className="rounded-xl border border-border bg-muted/40 p-5 text-foreground">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                {view.thresholdBanner.title}
              </h3>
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

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Current Monthly Spend
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {view.completeness.resolvedWorkloadCount > 0
              ? formatUsd(view.kpis.totalCurrentMonthlySpend)
              : "Unavailable"}
          </p>
          {view.completeness.hasIncompletePricing && (
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              Confirmed partial total
            </p>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Optimized Monthly Spend
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {view.completeness.resolvedWorkloadCount > 0
              ? formatUsd(view.kpis.totalOptimizedMonthlySpend)
              : "Unavailable"}
          </p>
          {view.completeness.isPartialTotals && (
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              Subject to unresolved warnings
            </p>
          )}
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Monthly Savings
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-300">
            <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
            {view.completeness.resolvedWorkloadCount > 0
              ? formatUsd(view.kpis.totalMonthlySavings)
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {view.completeness.isPartialTotals
              ? "Confirmed subset only"
              : "Confirmed monthly reduction"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Annualized Savings
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {view.completeness.resolvedWorkloadCount > 0
              ? formatUsd(view.kpis.totalAnnualSavings)
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            12 × monthly confirmed savings
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Savings Percentage
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {view.completeness.resolvedWorkloadCount > 0
              ? formatPercent(view.kpis.savingsPercentage)
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Across resolved baseline spend
          </p>
        </div>
      </div>

      {/* Recharts Visualizations */}
      <SavingsCharts
        charts={view.charts}
        unresolvedWorkloadCount={view.completeness.unresolvedWorkloadCount}
      />

      {/* Responsive Per-Workload Breakdown Table */}
      <div className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              id="workload-breakdown-table-heading"
              className="text-sm font-semibold text-foreground"
            >
              Per-Workload Cost Breakdown
            </h3>
            <p className="text-xs text-muted-foreground">
              Baseline vs. optimized spend across each workload using verified
              engine pricing.
            </p>
          </div>
        </div>

        <div
          className="spendlens-table-container"
          role="region"
          tabIndex={0}
          aria-labelledby="workload-breakdown-table-heading"
        >
          <table className="spendlens-responsive-table text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-semibold text-muted-foreground">
                <th scope="col" className="py-2.5 pr-4">
                  Workload
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Current Model
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right">
                  Current / Mo
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Recommended Setup
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right">
                  Optimized / Mo
                </th>
                <th scope="col" className="py-2.5 text-right">
                  Savings / Mo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {view.workloads.map((row) => (
                <tr key={row.workloadKey}>
                  <th
                    scope="row"
                    className="py-3 pr-4 align-top font-semibold text-foreground"
                  >
                    {row.workloadName}
                  </th>
                  <td
                    data-label="Current Model"
                    className="py-3 pr-4 align-top text-xs"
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
                    className="py-3 pr-4 align-top text-right font-medium tabular-nums"
                  >
                    {formatUsd(row.currentMonthlyCost)}
                  </td>
                  <td
                    data-label="Recommended Setup"
                    className="py-3 pr-4 align-top text-xs"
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
                          <span className="mt-0.5 block text-[11px] text-sky-700 dark:text-sky-300">
                            {row.secondaryModelNote}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-300">
                        Pricing unavailable
                      </span>
                    )}
                  </td>
                  <td
                    data-label="Optimized / Mo"
                    className="py-3 pr-4 align-top text-right font-medium tabular-nums"
                  >
                    {formatUsd(row.optimizedMonthlyCost)}
                  </td>
                  <td
                    data-label="Savings / Mo"
                    className="py-3 align-top text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"
                  >
                    {row.pricingResolved ? (
                      <>
                        {formatUsd(row.monthlySavings)}
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          ({formatPercent(row.savingsPercentage)})
                        </span>
                      </>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-300">
                        Unavailable
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Workload Explanations, Strategies, and Alternatives */}
      <div className="space-y-4">
        <h3 className="text-base font-semibold text-foreground">
          Optimization Details &amp; Eligible Model Alternatives
        </h3>

        <div className="grid grid-cols-1 gap-4">
          {view.workloads.map((row) => (
            <article
              key={`detail-${row.workloadKey}`}
              className="rounded-xl border border-border bg-card p-5 text-card-foreground"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">
                    {row.workloadName}
                  </h4>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span>
                      {row.currentProviderLabel} ({row.currentModelId})
                    </span>
                    {row.pricingResolved && row.recommendedModelId && (
                      <>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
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
                        className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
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
                <div className="mt-3 space-y-1">
                  <p className="text-xs font-medium text-foreground">
                    Engine Explanation
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {row.explanations.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}

              {row.warnings.length > 0 && (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <ul className="list-disc space-y-0.5 pl-4">
                    {row.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4">
                <p className="text-xs font-medium text-foreground">
                  Eligible Model Alternatives ({row.alternatives.length}/3)
                </p>

                {row.alternatives.length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {row.pricingResolved
                      ? "No cheaper verified model meets this workload's quality tier, task type, and context window requirements."
                      : "Cannot evaluate alternatives because pricing for the selected workload model is unresolved."}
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
                        <p className="mt-2 font-medium text-foreground tabular-nums">
                          {formatUsd(alt.monthlyEstimatedCost)}/mo{" "}
                          <span className="text-emerald-700 dark:text-emerald-300">
                            (-{formatUsd(alt.estimatedMonthlySavings)} /{" "}
                            {formatPercent(alt.savingsPercentage)})
                          </span>
                        </p>
                        <p className="mt-1.5 text-muted-foreground">
                          {alt.reason}
                        </p>
                        {alt.limitations.length > 0 && (
                          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                            Note: {alt.limitations.join(" ")}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>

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
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Calculation Assumptions
              </h3>
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {view.completeness.assumptions.map((assumption, idx) => (
                  <li key={idx}>{assumption}</li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      )}

      {/* Save Report & Lead Capture */}
      <SaveReportCard
        workloads={workloads}
        options={options}
        summary={summary}
        isStale={isStale}
      />

      {/* Server-Side Test Report Email */}
      <TestReportEmailCard summary={summary} />
    </section>
  );
}
