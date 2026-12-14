"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatUsd,
  type DashboardViewModel,
} from "@/components/dashboard/dashboard-selectors";
import { useIsHydrated } from "@/components/layout/use-spendlens-stores";

interface AnalysisChartsProps {
  view: DashboardViewModel;
  isFiltered: boolean;
}

const DISTRIBUTION_COLORS = [
  "#0f172a",
  "#059669",
  "#0d9488",
  "#4f46e5",
  "#64748b",
  "#0284c7",
];

function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  if (Math.abs(value) >= 1000) {
    return `$${(value / 1000).toFixed(1)}k`;
  }
  return `$${value.toFixed(0)}`;
}

function EmptyChartBox({ message, heightClass = "h-72" }: { message: string; heightClass?: string }) {
  return (
    <div
      className={`flex ${heightClass} items-center justify-center rounded-xl border border-dashed border-border bg-background/60 p-6 text-center text-sm text-muted-foreground`}
    >
      {message}
    </div>
  );
}

export function AnalysisCharts({ view, isFiltered }: AnalysisChartsProps) {
  const hydrated = useIsHydrated();
  const resolvedCount = view.completeness.resolvedWorkloadCount;

  // Main wide progression dataset: Baseline -> After Model Selection -> After Caching & Batch -> Final Optimized
  const baseline = view.kpis.totalCurrentMonthlySpend;
  const afterModelSelection = Math.max(
    0,
    Number(
      (
        baseline -
        view.charts.combinedLeverContribution[0]!.savings
      ).toFixed(4)
    )
  );
  const afterTokenOpt = Math.max(
    0,
    Number(
      (
        afterModelSelection -
        view.charts.combinedLeverContribution[1]!.savings
      ).toFixed(4)
    )
  );
  const finalOptimized = view.kpis.totalOptimizedMonthlySpend;

  const progressionData =
    resolvedCount > 0
      ? [
          { stage: "Current Spend", monthlyCost: baseline, kind: "baseline" },
          {
            stage: "After Model Selection",
            monthlyCost: afterModelSelection,
            kind: "stage",
          },
          {
            stage: "After Caching & Batch",
            monthlyCost: afterTokenOpt,
            kind: "stage",
          },
          {
            stage: "Final Optimized Spend",
            monthlyCost: finalOptimized,
            kind: "optimized",
          },
        ]
      : [];

  const hasCombinedSavings = view.charts.combinedLeverContribution.some(
    (item) => item.savings > 0
  );

  return (
    <div className="space-y-6">
      {/* Main Full-Width Visualization */}
      <figure
        aria-labelledby="main-spend-progression-heading"
        className="rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xs"
      >
        <figcaption className="mb-5 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2
              id="main-spend-progression-heading"
              className="text-base font-semibold text-foreground"
            >
              Monthly Spend Reduction Path
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isFiltered
                ? "Filtered workload progression from baseline spend through sequential non-overlapping optimization stages."
                : "Portfolio progression from baseline monthly spend through Model Selection, Caching & Batch, and Meterline Committed Capacity."}
            </p>
          </div>
          {view.completeness.unresolvedWorkloadCount > 0 && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              {view.completeness.unresolvedWorkloadCount} unresolved workload(s)
              excluded
            </span>
          )}
        </figcaption>

        {progressionData.length === 0 ? (
          <EmptyChartBox
            heightClass="h-80"
            message="No pricing-resolved workloads available to chart monthly spend progression."
          />
        ) : !hydrated ? (
          <div className="h-80 w-full animate-pulse rounded-xl bg-muted/40" />
        ) : (
          <div
            className="h-80 w-full min-w-0 sm:h-96"
            role="img"
            aria-label={`Spend reduction chart from Current Spend ${formatUsd(baseline)} to Final Optimized Spend ${formatUsd(finalOptimized)}.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={progressionData}
                margin={{ top: 12, right: 24, left: 8, bottom: 12 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="stage"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  tickFormatter={formatAxisUsd}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <Tooltip
                  formatter={(value) => [
                    formatUsd(Number(value ?? 0)),
                    "Monthly Spend",
                  ]}
                  contentStyle={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="monthlyCost"
                  name="Monthly Spend (USD)"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={96}
                >
                  {progressionData.map((entry) => (
                    <Cell
                      key={entry.stage}
                      fill={
                        entry.kind === "baseline"
                          ? "#475569"
                          : entry.kind === "optimized"
                            ? "#059669"
                            : "#0d9488"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </figure>

      {/* Secondary 2x2 Chart Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Cost by Model */}
        <figure
          aria-labelledby="chart-cost-by-model-heading"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="chart-cost-by-model-heading"
              className="text-sm font-semibold text-foreground"
            >
              Cost by Model
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Baseline vs. optimized monthly cost grouped by source model.
            </p>
          </figcaption>

          {view.charts.costByModel.length === 0 ? (
            <EmptyChartBox message="No pricing-resolved model spend available." />
          ) : !hydrated ? (
            <div className="h-72 w-full animate-pulse rounded-xl bg-muted/40" />
          ) : (
            <div
              className="h-72 w-full min-w-0"
              role="img"
              aria-label={`Bar chart comparing baseline and optimized monthly spend across ${view.charts.costByModel.length} model(s).`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={view.charts.costByModel}
                  margin={{ top: 8, right: 16, left: 4, bottom: 12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="displayName"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis
                    tickFormatter={formatAxisUsd}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatUsd(Number(value ?? 0)),
                      name === "currentCost"
                        ? "Current Spend"
                        : "Optimized Spend",
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend
                    formatter={(value) =>
                      value === "currentCost"
                        ? "Current Spend"
                        : "Optimized Spend"
                    }
                  />
                  <Bar
                    dataKey="currentCost"
                    name="currentCost"
                    fill="#475569"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="optimizedCost"
                    name="optimizedCost"
                    fill="#059669"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </figure>

        {/* 2. Cost Distribution Donut Chart */}
        <figure
          aria-labelledby="chart-cost-distribution-heading"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="chart-cost-distribution-heading"
              className="text-sm font-semibold text-foreground"
            >
              Provider Cost Distribution
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Share of confirmed baseline spend across LLM providers.
            </p>
          </figcaption>

          {view.charts.costDistribution.length === 0 ? (
            <EmptyChartBox message="No resolved baseline spend available to plot provider share." />
          ) : !hydrated ? (
            <div className="h-72 w-full animate-pulse rounded-xl bg-muted/40" />
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div
                className="h-64 w-full min-w-0"
                role="img"
                aria-label={`Donut chart showing provider baseline spend distribution: ${view.charts.costDistribution
                  .map((d) => `${d.label} ${d.sharePercent}%`)
                  .join(", ")}.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={view.charts.costDistribution}
                      dataKey="amount"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {view.charts.costDistribution.map((entry, idx) => (
                        <Cell
                          key={entry.key}
                          fill={
                            DISTRIBUTION_COLORS[
                              idx % DISTRIBUTION_COLORS.length
                            ]!
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => [
                        formatUsd(Number(value ?? 0)),
                        "Baseline Spend",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul className="space-y-2 text-xs">
                {view.charts.costDistribution.map((entry, idx) => (
                  <li
                    key={entry.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            DISTRIBUTION_COLORS[
                              idx % DISTRIBUTION_COLORS.length
                            ],
                        }}
                      />
                      <span className="font-medium text-foreground">
                        {entry.label}
                      </span>
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      <strong className="text-foreground">
                        {entry.sharePercent.toFixed(1)}%
                      </strong>{" "}
                      ({formatUsd(entry.amount)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </figure>

        {/* 3. Workload Cost Breakdown (Horizontal Bar Chart) */}
        <figure
          aria-labelledby="chart-workload-horizontal-heading"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="chart-workload-horizontal-heading"
              className="text-sm font-semibold text-foreground"
            >
              Workload Cost Breakdown
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Horizontal comparison of current vs. optimized monthly spend per
              workload.
            </p>
          </figcaption>

          {view.charts.perWorkloadComparison.length === 0 ? (
            <EmptyChartBox message="No pricing-resolved workloads available for comparison." />
          ) : !hydrated ? (
            <div className="h-72 w-full animate-pulse rounded-xl bg-muted/40" />
          ) : (
            <div
              className="h-72 w-full min-w-0"
              role="img"
              aria-label={`Horizontal bar chart comparing current and optimized monthly costs across ${view.charts.perWorkloadComparison.length} workload(s).`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={view.charts.perWorkloadComparison}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    type="number"
                    tickFormatter={formatAxisUsd}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatUsd(Number(value ?? 0)),
                      name === "currentCost"
                        ? "Current Spend"
                        : "Optimized Spend",
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend
                    formatter={(value) =>
                      value === "currentCost"
                        ? "Current Spend"
                        : "Optimized Spend"
                    }
                  />
                  <Bar
                    dataKey="currentCost"
                    name="currentCost"
                    fill="#475569"
                    radius={[0, 6, 6, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="optimizedCost"
                    name="optimizedCost"
                    fill="#059669"
                    radius={[0, 6, 6, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </figure>

        {/* 4. Optimization Savings Comparison */}
        <figure
          aria-labelledby="chart-savings-comparison-heading"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="chart-savings-comparison-heading"
              className="text-sm font-semibold text-foreground"
            >
              Optimization Savings Comparison
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Non-overlapping monthly savings attributed by sequential stage.
            </p>
          </figcaption>

          {!hasCombinedSavings ? (
            <EmptyChartBox message="Zero combined optimization savings under the active workload and lever settings." />
          ) : !hydrated ? (
            <div className="h-72 w-full animate-pulse rounded-xl bg-muted/40" />
          ) : (
            <div
              className="h-60 w-full min-w-0"
              role="img"
              aria-label={`Bar chart showing non-overlapping monthly savings by stage: ${view.charts.combinedLeverContribution
                .map((item) => `${item.lever} ${formatUsd(item.savings)}`)
                .join(", ")}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={view.charts.combinedLeverContribution}
                  margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="lever"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <YAxis
                    tickFormatter={formatAxisUsd}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    axisLine={{ stroke: "var(--border)" }}
                  />
                  <Tooltip
                    formatter={(value) => [
                      formatUsd(Number(value ?? 0)),
                      "Monthly Savings",
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="savings" radius={[6, 6, 0, 0]} maxBarSize={64}>
                    {view.charts.combinedLeverContribution.map((entry, idx) => (
                      <Cell
                        key={entry.lever}
                        fill={
                          idx === 0
                            ? "#059669"
                            : idx === 1
                              ? "#0d9488"
                              : "#4f46e5"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {view.charts.standaloneLeverBenchmarks.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                Standalone lever benchmarks (evaluated independently against
                baseline; cannot be summed):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {view.charts.standaloneLeverBenchmarks.map((item) => (
                  <span
                    key={item.lever}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
                  >
                    <span className="text-muted-foreground">{item.lever}:</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatUsd(item.savings)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </figure>
      </div>
    </div>
  );
}
