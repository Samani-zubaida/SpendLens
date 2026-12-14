"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calculator,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import {
  writeCalculationClientSnapshot,
} from "@/components/calculator/storage";
import { runSavingsCalculation } from "@/components/calculator/workspace-state";
import {
  buildDashboardViewModel,
  formatPercent,
  formatUsd,
} from "@/components/dashboard/dashboard-selectors";
import {
  useIsHydrated,
  useSavedReportsStore,
  useWorkspaceCalculationState,
} from "@/components/layout/use-spendlens-stores";
import { Button } from "@/components/ui/button";
import {
  PROVIDER_LABELS,
  QUALITY_TIER_LABELS,
  TASK_TYPE_LABELS,
} from "@/lib/schemas";

export function OverviewDashboard() {
  const router = useRouter();
  const hydrated = useIsHydrated();
  const { workspace, calculation, isStale } = useWorkspaceCalculationState();
  const savedReports = useSavedReportsStore();

  const [isCalculating, setIsCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  const workloads = workspace.workloads;
  const totalMonthlyRequests = workloads.reduce(
    (acc, wl) => acc + wl.monthlyRequests,
    0
  );

  const activeSummary =
    calculation.snapshot && workloads.length > 0
      ? calculation.snapshot.summary
      : null;

  const view = activeSummary ? buildDashboardViewModel(activeSummary) : null;

  const opportunityCount = activeSummary
    ? activeSummary.workloads.reduce((count, w) => {
        const leversApplied =
          (w.combined.activeModelStrategy === "downgraded" ||
          w.combined.activeModelStrategy === "routed"
            ? 1
            : 0) +
          (w.combined.stackingMode !== "none" ? 1 : 0) +
          (w.combined.committedCapacity.applicable ? 1 : 0);
        return count + (leversApplied > 0 ? leversApplied : w.alternatives.length > 0 ? 1 : 0);
      }, 0)
    : null;

  const handleCalculateCosts = () => {
    if (workloads.length === 0 || isCalculating) return;
    setCalcError(null);
    setIsCalculating(true);

    const outcome = runSavingsCalculation(workloads, workspace.options);
    if (!outcome.ok) {
      setIsCalculating(false);
      setCalcError(outcome.error);
      return;
    }

    writeCalculationClientSnapshot({
      workloads,
      options: workspace.options,
      summary: outcome.summary,
    });
    router.push("/analysis");
  };

  if (!hydrated) {
    return (
      <div className="space-y-6" aria-label="Loading overview">
        <div className="h-16 animate-pulse rounded-xl border border-border bg-card" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-border bg-card"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <h1
            id="overview-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor active AI workloads, estimated LLM spend, and verified
            optimization potential.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" className="min-h-10 gap-2">
            <Link href="/workloads/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Workload
            </Link>
          </Button>
          <Button
            type="button"
            disabled={workloads.length === 0 || isCalculating}
            onClick={handleCalculateCosts}
            className="min-h-10 gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            {isCalculating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Calculator className="h-4 w-4" aria-hidden="true" />
            )}
            {isStale || !view ? "Calculate Costs" : "Open Cost Analysis"}
          </Button>
        </div>
      </div>

      {/* Storage or Calculation Warnings */}
      {(workspace.warning || calculation.warning || savedReports.warning) && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{workspace.warning || calculation.warning || savedReports.warning}</p>
        </div>
      )}

      {calcError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{calcError}</p>
        </div>
      )}

      {isStale && view && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your workloads or optimization settings changed after the last
              calculation. Run{" "}
              <strong>Calculate Costs</strong> to refresh portfolio figures.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleCalculateCosts}
            className="border-amber-600/30 bg-card hover:bg-muted"
          >
            Recalculate Now
          </Button>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Total Estimated Cost
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            {view
              ? view.completeness.resolvedWorkloadCount > 0
                ? formatUsd(view.kpis.totalCurrentMonthlySpend)
                : "Unavailable"
              : "Not calculated"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {view
              ? view.completeness.hasIncompletePricing
                ? `Partial total (${view.completeness.resolvedWorkloadCount}/${view.completeness.totalWorkloadCount} resolved)`
                : "Monthly confirmed baseline"
              : workloads.length > 0
                ? "Click Calculate Costs to compute"
                : "Add a workload to begin"}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-600/25 bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Potential Savings
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
            <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
            {view
              ? view.completeness.resolvedWorkloadCount > 0
                ? formatUsd(view.kpis.totalMonthlySavings)
                : "Unavailable"
              : "Not calculated"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {view
              ? `${formatPercent(view.kpis.savingsPercentage)} reduction • ${formatUsd(view.kpis.totalAnnualSavings)}/yr`
              : "Estimated across optimization levers"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Number of Workloads
          </p>
          <p className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            <Layers className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            {workloads.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {workloads.length === 0
              ? "No workloads configured yet"
              : `${totalMonthlyRequests.toLocaleString()} total monthly requests`}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Optimization Opportunities
          </p>
          <p className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            <Sparkles className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            {opportunityCount !== null ? opportunityCount : "Pending"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {opportunityCount !== null
              ? "Active lever / model opportunities found"
              : workloads.length > 0
                ? "Run analysis to evaluate levers"
                : "Requires at least 1 workload"}
          </p>
        </div>
      </div>

      {/* Main Overview Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Monthly Spending Overview */}
        <section
          aria-labelledby="monthly-spending-heading"
          className="rounded-xl border border-border bg-card p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="monthly-spending-heading"
                className="text-base font-semibold text-foreground"
              >
                Monthly Spending Overview
              </h2>
              <p className="text-xs text-muted-foreground">
                Baseline vs. optimized monthly cost across pricing-resolved
                workloads.
              </p>
            </div>
            {view && (
              <Link
                href="/analysis"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
              >
                Full Analysis
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          {!view ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/60 px-6 py-10 text-center">
              <BarChart3
                className="h-8 w-8 text-muted-foreground/70"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium text-foreground">
                {workloads.length === 0
                  ? "No workloads in your workspace yet"
                  : "Ready for cost analysis"}
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                {workloads.length === 0
                  ? "Add your first AI workload manually or via Gemini natural-language extraction to unlock deterministic spend modeling."
                  : `You have ${workloads.length} workload(s) saved. Click Calculate Costs to evaluate downgrade, caching, batch, routing, and commitment savings.`}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {workloads.length === 0 ? (
                  <Button asChild size="sm">
                    <Link href="/workloads/new">Add First Workload</Link>
                  </Button>
                ) : (
                  <Button type="button" size="sm" onClick={handleCalculateCosts}>
                    Calculate Costs
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-background p-3.5">
                  <p className="text-xs text-muted-foreground">Current / Mo</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatUsd(view.kpis.totalCurrentMonthlySpend)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-3.5">
                  <p className="text-xs text-muted-foreground">Optimized / Mo</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700">
                    {formatUsd(view.kpis.totalOptimizedMonthlySpend)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-3.5">
                  <p className="text-xs text-muted-foreground">
                    Annualized Savings
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {formatUsd(view.kpis.totalAnnualSavings)}
                  </p>
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <p className="text-xs font-semibold text-foreground">
                  Optimization Opportunity Summary (Non-Overlapping Stages)
                </p>
                {view.charts.combinedLeverContribution.map((stage) => {
                  const pct =
                    view.kpis.totalMonthlySavings > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (stage.savings / view.kpis.totalMonthlySavings) *
                              100
                          )
                        )
                      : 0;
                  return (
                    <div key={stage.lever} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {stage.lever}
                        </span>
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatUsd(stage.savings)}/mo
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Cost by Model */}
        <section
          aria-labelledby="cost-by-model-heading"
          className="rounded-xl border border-border bg-card p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="cost-by-model-heading"
                className="text-base font-semibold text-foreground"
              >
                Cost by Model
              </h2>
              <p className="text-xs text-muted-foreground">
                Share of baseline monthly spend per active model.
              </p>
            </div>
          </div>

          {!view || view.charts.costByModel.length === 0 ? (
            <div className="mt-5 flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/60 p-5 text-center text-xs text-muted-foreground">
              {view
                ? "No workloads with resolved pricing are available to summarize model costs."
                : "Calculate portfolio costs to inspect spend distribution across models."}
            </div>
          ) : (
            <ul className="mt-5 space-y-3">
              {view.charts.costByModel.slice(0, 5).map((entry) => (
                <li
                  key={entry.modelKey}
                  className="rounded-lg border border-border bg-background p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {entry.displayName}
                      </p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {entry.providerLabel} • {entry.modelId}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="font-semibold text-foreground">
                        {formatUsd(entry.currentCost)}/mo
                      </p>
                      <p className="text-[11px] text-emerald-700">
                        {entry.sharePercent.toFixed(1)}% of spend
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-slate-700"
                      style={{
                        width: `${Math.max(4, Math.min(100, entry.sharePercent))}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Workloads */}
        <section
          aria-labelledby="recent-workloads-heading"
          className="rounded-xl border border-border bg-card p-6 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="recent-workloads-heading"
                className="text-base font-semibold text-foreground"
              >
                Recent Workloads
              </h2>
              <p className="text-xs text-muted-foreground">
                Configured workloads stored in your workspace.
              </p>
            </div>
            <Link
              href="/workloads"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              Manage all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {workloads.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/60 px-5 py-8 text-center">
              <Layers
                className="h-7 w-7 text-muted-foreground/70"
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                No workloads added yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Start with AI-assisted natural language extraction or manual
                entry.
              </p>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link href="/workloads/new">Add Workload</Link>
              </Button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-background">
              {workloads.slice(0, 4).map((wl, idx) => (
                <li
                  key={wl.id ?? `${wl.modelId}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {wl.name || `Workload ${idx + 1}`}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {PROVIDER_LABELS[wl.provider]} •{" "}
                      <span className="font-mono">{wl.modelId}</span>
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-medium text-foreground">
                      {wl.monthlyRequests.toLocaleString()} req/mo
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {TASK_TYPE_LABELS[wl.taskType]} •{" "}
                      {QUALITY_TIER_LABELS[wl.qualityRequirement]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Reports */}
        <section
          aria-labelledby="recent-reports-heading"
          className="rounded-xl border border-border bg-card p-6 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="recent-reports-heading"
                className="text-base font-semibold text-foreground"
              >
                Recent Reports
              </h2>
              <p className="text-xs text-muted-foreground">
                Shareable cost intelligence reports saved from this workspace.
              </p>
            </div>
            <Link
              href="/reports"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              View reports
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {savedReports.reports.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/60 px-5 py-8 text-center">
              <FileSpreadsheet
                className="h-7 w-7 text-muted-foreground/70"
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                No saved reports yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Calculate costs on the Cost Analysis page and save a snapshot to
                generate a shareable link.
              </p>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link href="/analysis">Go to Cost Analysis</Link>
              </Button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-background">
              {savedReports.reports.slice(0, 4).map((rep) => (
                <li
                  key={rep.publicId}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {rep.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {rep.createdAt.slice(0, 10)} • {rep.publicId}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <div className="text-right">
                      <p className="font-semibold text-emerald-700">
                        -{formatUsd(rep.totalMonthlySavings)}/mo
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatPercent(rep.savingsPercentage)} savings
                      </p>
                    </div>
                    <Button asChild size="xs" variant="outline">
                      <Link href={rep.reportPath} className="gap-1">
                        Open
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
