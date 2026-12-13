import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Calendar,
  Info,
  Layers,
  TrendingDown,
} from "lucide-react";
import {
  formatPercent,
  formatUsd,
} from "@/components/dashboard/dashboard-selectors";
import { Button } from "@/components/ui/button";
import type { PublicReportView as PublicReportData } from "@/lib/reports";
import { ShareReportActions } from "./ShareReportActions";

interface PublicReportViewProps {
  report: PublicReportData;
  reportPath: string;
  reportUrl: string | null;
}

export function PublicReportView({
  report,
  reportPath,
  reportUrl,
}: PublicReportViewProps) {
  const workloadNoun = report.workloadCount === 1 ? "workload" : "workloads";
  const createdLabel = report.createdAt.slice(0, 10);

  return (
    <div className="space-y-8">
      {/* Report Summary Header & Share Controls */}
      <section className="rounded-xl border border-border bg-card p-6 text-card-foreground">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-medium text-foreground">
                Public Report Snapshot
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {report.workloadCount} {workloadNoun} analyzed
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Pricing verified as of {report.calculationDate}
              </span>
              <span>Saved {createdLabel}</span>
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {report.title}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Server-calculated cost intelligence snapshot computed by
              SpendLens&apos;s deterministic engine from supplied workload
              parameters. No personal or account details are included on this
              page.
            </p>
          </div>

          <Button asChild className="min-h-11 shrink-0 gap-2 self-start">
            <Link href="/">
              <Calculator className="h-4 w-4" aria-hidden="true" />
              Calculate Your Savings
            </Link>
          </Button>
        </div>

        <div className="mt-5">
          <ShareReportActions
            reportPath={reportPath}
            reportUrl={reportUrl}
            shareTitle={`${report.title} — SpendLens`}
            shareText={`Estimated monthly savings of ${formatUsd(report.totalMonthlySavings)}/mo (${formatPercent(report.savingsPercentage)}).`}
            showOpenReportButton={false}
          />
        </div>
      </section>

      {/* Incomplete Pricing / Caching Notice */}
      {(report.hasIncompletePricing ||
        report.hasIncompleteCachingCalculations ||
        report.warnings.length > 0) && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
            <div className="space-y-1.5 text-xs">
              <p className="text-sm font-semibold">
                Partial Estimate Notice
              </p>
              <p>
                {report.hasIncompletePricing
                  ? `Confirmed totals reflect ${report.resolvedWorkloadCount} of ${report.workloadCount} workloads with verified pricing; unresolved models are excluded rather than estimated.`
                  : "One or more caching optimization inputs were incomplete; confirmed savings exclude unverified components."}
              </p>
              {report.warnings.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4">
                  {report.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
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
            {report.resolvedWorkloadCount > 0
              ? formatUsd(report.totalCurrentMonthlySpend)
              : "Unavailable"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Optimized Monthly Spend
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {report.resolvedWorkloadCount > 0
              ? formatUsd(report.totalOptimizedMonthlySpend)
              : "Unavailable"}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Estimated Monthly Savings
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-300">
            <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
            {report.resolvedWorkloadCount > 0
              ? formatUsd(report.totalMonthlySavings)
              : "Unavailable"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Savings Percentage
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {report.resolvedWorkloadCount > 0
              ? formatPercent(report.savingsPercentage)
              : "Unavailable"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <p className="text-xs font-medium text-muted-foreground">
            Estimated Annual Savings
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {report.resolvedWorkloadCount > 0
              ? formatUsd(report.totalAnnualSavings)
              : "Unavailable"}
          </p>
        </div>
      </div>

      {/* Sequential Stage Breakdown Summary */}
      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <h2 className="text-sm font-semibold text-foreground">
          Non-Overlapping Savings Breakdown by Stage
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Sequential attribution across Model Selection → Caching &amp; Batch →
          Meterline Committed Capacity.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-background p-3.5">
            <p className="text-xs text-muted-foreground">Model Selection</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {formatUsd(report.combinedSavingsByStage.modelSelection)}/mo
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3.5">
            <p className="text-xs text-muted-foreground">Caching &amp; Batch</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {formatUsd(report.combinedSavingsByStage.tokenOptimizations)}/mo
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3.5">
            <p className="text-xs text-muted-foreground">
              Meterline Committed Capacity
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {formatUsd(report.combinedSavingsByStage.committedCapacity)}/mo
            </p>
          </div>
        </div>
      </section>

      {/* Public Workload-Level Breakdown Table */}
      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <div className="mb-4">
          <h2
            id="public-workload-table-heading"
            className="text-sm font-semibold text-foreground"
          >
            Workload-Level Cost Breakdown
          </h2>
          <p className="text-xs text-muted-foreground">
            Public workload metrics and deterministic recommendations (all
            private notes and contact details are excluded).
          </p>
        </div>

        <div
          className="spendlens-table-container"
          role="region"
          tabIndex={0}
          aria-labelledby="public-workload-table-heading"
        >
          <table className="spendlens-responsive-table text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-semibold text-muted-foreground">
                <th scope="col" className="py-2.5 pr-4">
                  Workload
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Usage Profile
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
              {report.workloads.map((row) => (
                <tr key={row.workloadKey}>
                  <th
                    scope="row"
                    className="py-3 pr-4 align-top font-semibold text-foreground"
                  >
                    {row.workloadName}
                    <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                      {row.taskTypeLabel} • {row.qualityRequirementLabel}
                    </span>
                  </th>
                  <td
                    data-label="Usage Profile"
                    className="py-3 pr-4 align-top text-xs text-muted-foreground tabular-nums"
                  >
                    {row.monthlyRequests.toLocaleString()} req/mo
                    <span className="block">
                      {row.avgInputTokens.toLocaleString()} in /{" "}
                      {row.avgOutputTokens.toLocaleString()} out tokens
                    </span>
                  </td>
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
                    className="py-3 align-top text-right font-semibold text-emerald-700 tabular-nums dark:text-emerald-300"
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
      </section>

      {/* Per-Workload Explanations & Eligible Alternatives */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-foreground">
          Optimization Rationale &amp; Alternatives
        </h2>
        <div className="grid grid-cols-1 gap-4">
          {report.workloads.map((row) => (
            <article
              key={`detail-${row.workloadKey}`}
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
                <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                  {row.explanations.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}

              {row.alternatives.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  {row.alternatives.map((alt) => (
                    <div
                      key={`${alt.provider}-${alt.modelId}`}
                      className="rounded-lg border border-border bg-background p-3 text-xs"
                    >
                      <p className="font-semibold text-foreground">
                        {alt.displayName}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {alt.providerLabel} • {alt.modelId}
                      </p>
                      <p className="mt-1.5 font-medium text-foreground tabular-nums">
                        {formatUsd(alt.monthlyEstimatedCost)}/mo{" "}
                        <span className="text-emerald-700 dark:text-emerald-300">
                          (-{formatUsd(alt.estimatedMonthlySavings)})
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Estimate Disclaimer & Calculation Assumptions */}
      <aside className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <div className="flex items-start gap-2.5">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="space-y-1.5 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">
              Estimate Notice &amp; Assumptions
            </p>
            <p>
              All savings figures shown above are deterministic estimates based
              solely on the supplied workload parameters and verified provider
              pricing as of {report.calculationDate}. Actual production bills
              depend on real request volumes, prompt length distributions, cache
              hit rates, and provider terms.
            </p>
            {report.assumptions.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 pt-1">
                {report.assumptions.map((assumption, idx) => (
                  <li key={idx}>{assumption}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </aside>

      {/* Bottom CTA */}
      <section className="flex flex-col items-center justify-between gap-4 rounded-xl border border-border bg-card p-6 text-center text-card-foreground sm:flex-row sm:text-left">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">
            Want to optimize your own LLM API stack?
          </h2>
          <p className="text-xs text-muted-foreground">
            Run a free deterministic analysis across OpenAI, Anthropic, Google
            Gemini, Mistral, DeepSeek, and Together AI in under a minute.
          </p>
        </div>
        <Button asChild size="lg" className="min-h-11 shrink-0 gap-2">
          <Link href="/">
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Analyze Your LLM Spend
          </Link>
        </Button>
      </section>
    </div>
  );
}
