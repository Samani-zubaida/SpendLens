"use client";

import React, { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatUsd,
  type DashboardViewModel,
} from "./dashboard-selectors";

interface SavingsChartsProps {
  charts: DashboardViewModel["charts"];
  unresolvedWorkloadCount: number;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  if (Math.abs(value) >= 1000) {
    return `$${(value / 1000).toFixed(1)}k`;
  }
  return `$${value.toFixed(0)}`;
}

function EmptyChartState({ message }: { message: string }) {
  return (
    <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}

export function SavingsCharts({
  charts,
  unresolvedWorkloadCount,
}: SavingsChartsProps) {
  const isClient = useIsClient();

  const hasCombinedSavings = charts.combinedLeverContribution.some(
    (item) => item.savings > 0
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Chart 1: Current vs. Optimized Monthly Spend */}
      <figure
        aria-labelledby="chart-spend-comparison-title"
        className="rounded-xl border border-border bg-card p-5 text-card-foreground"
      >
        <figcaption className="mb-4 space-y-1">
          <h3
            id="chart-spend-comparison-title"
            className="text-sm font-semibold text-foreground"
          >
            Current vs. Optimized Monthly Spend
          </h3>
          <p className="text-xs text-muted-foreground">
            Confirmed baseline spend compared against combined deterministic
            optimized monthly spend.
          </p>
        </figcaption>

        {charts.spendComparison.length === 0 ? (
          <EmptyChartState message="No resolved pricing data available to plot current versus optimized spend." />
        ) : !isClient ? (
          <div className="h-64 w-full animate-pulse rounded-lg bg-muted/30" />
        ) : (
          <div
            className="h-64 w-full min-w-0"
            role="img"
            aria-label={`Bar chart comparing Current Spend (${formatUsd(charts.spendComparison[0]?.amount)}) and Optimized Spend (${formatUsd(charts.spendComparison[1]?.amount)}).`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={charts.spendComparison}
                margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="name"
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
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={72}>
                  {charts.spendComparison.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={idx === 0 ? "#64748b" : "#10b981"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </figure>

      {/* Chart 2: Savings Contribution by Optimization Lever */}
      <figure
        aria-labelledby="chart-lever-contribution-title"
        className="rounded-xl border border-border bg-card p-5 text-card-foreground"
      >
        <figcaption className="mb-4 space-y-1">
          <h3
            id="chart-lever-contribution-title"
            className="text-sm font-semibold text-foreground"
          >
            Savings Contribution by Optimization Lever
          </h3>
          <p className="text-xs text-muted-foreground">
            Non-overlapping sequential stage attribution (Model Selection →
            Caching &amp; Batch → Meterline Capacity).
          </p>
        </figcaption>

        {charts.combinedLeverContribution.length === 0 ? (
          <EmptyChartState message="Calculate savings on at least one workload with verified pricing to inspect lever contributions." />
        ) : !hasCombinedSavings ? (
          <EmptyChartState message="Zero combined savings across active optimization levers under the current configuration." />
        ) : !isClient ? (
          <div className="h-64 w-full animate-pulse rounded-lg bg-muted/30" />
        ) : (
          <div
            className="h-64 w-full min-w-0"
            role="img"
            aria-label={`Bar chart showing non-overlapping monthly savings by optimization stage: ${charts.combinedLeverContribution
              .map((item) => `${item.lever} ${formatUsd(item.savings)}`)
              .join(", ")}.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={charts.combinedLeverContribution}
                margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="lever"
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
                  {charts.combinedLeverContribution.map((entry, idx) => (
                    <Cell
                      key={entry.lever}
                      fill={
                        idx === 0
                          ? "#10b981"
                          : idx === 1
                            ? "#0ea5e9"
                            : "#6366f1"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {charts.standaloneLeverBenchmarks.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-[11px] font-medium text-muted-foreground">
              Standalone lever potential (evaluated independently; cannot be
              summed):
            </p>
            <div className="flex flex-wrap gap-2">
              {charts.standaloneLeverBenchmarks.map((item) => (
                <span
                  key={item.lever}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
                >
                  <span className="text-muted-foreground">{item.lever}:</span>
                  <span className="font-semibold">
                    {formatUsd(item.savings)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </figure>

      {/* Chart 3: Per-Workload Cost Comparison */}
      <figure
        aria-labelledby="chart-per-workload-title"
        className="rounded-xl border border-border bg-card p-5 text-card-foreground lg:col-span-2"
      >
        <figcaption className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h3
              id="chart-per-workload-title"
              className="text-sm font-semibold text-foreground"
            >
              Per-Workload Cost Comparison
            </h3>
            <p className="text-xs text-muted-foreground">
              Monthly baseline cost compared against optimized cost for each
              pricing-resolved workload.
            </p>
          </div>
          {unresolvedWorkloadCount > 0 && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
              {unresolvedWorkloadCount} unresolved workload(s) excluded from bars
            </span>
          )}
        </figcaption>

        {charts.perWorkloadComparison.length === 0 ? (
          <EmptyChartState message="No workloads with verified pricing are available for per-workload cost plotting." />
        ) : !isClient ? (
          <div className="h-72 w-full animate-pulse rounded-lg bg-muted/30" />
        ) : (
          <div
            className="h-72 w-full min-w-0"
            role="img"
            aria-label={`Grouped bar chart comparing current and optimized monthly costs across ${charts.perWorkloadComparison.length} workload(s).`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={charts.perWorkloadComparison}
                margin={{ top: 8, right: 16, left: 4, bottom: 12 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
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
                      ? "Current Monthly Cost"
                      : "Optimized Monthly Cost",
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
                      ? "Current Monthly Cost"
                      : "Optimized Monthly Cost"
                  }
                />
                <Bar
                  dataKey="currentCost"
                  name="currentCost"
                  fill="#64748b"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                />
                <Bar
                  dataKey="optimizedCost"
                  name="optimizedCost"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </figure>
    </div>
  );
}
