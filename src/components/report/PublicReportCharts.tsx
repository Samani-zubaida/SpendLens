"use client";

import React from "react";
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
import { formatUsd } from "@/components/dashboard/dashboard-selectors";
import { useIsHydrated } from "@/components/layout/use-spendlens-stores";
import type { PublicReportView } from "@/lib/reports/public-report";

interface PublicReportChartsProps {
  report: PublicReportView;
}

function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  if (Math.abs(value) >= 1000) {
    return `$${(value / 1000).toFixed(1)}k`;
  }
  return `$${value.toFixed(0)}`;
}

export function PublicReportCharts({ report }: PublicReportChartsProps) {
  const hydrated = useIsHydrated();

  const resolvedWorkloads = report.workloads.filter(
    (w) =>
      w.pricingResolved &&
      w.currentMonthlyCost !== null &&
      w.optimizedMonthlyCost !== null
  );

  if (resolvedWorkloads.length === 0) {
    return null;
  }

  const spendData = [
    { name: "Current Spend", amount: report.totalCurrentMonthlySpend },
    { name: "Optimized Spend", amount: report.totalOptimizedMonthlySpend },
  ];

  const stageData = [
    {
      stage: "Model Selection",
      savings: report.combinedSavingsByStage.modelSelection,
      color: "#059669",
    },
    {
      stage: "Caching & Batch",
      savings: report.combinedSavingsByStage.tokenOptimizations,
      color: "#0d9488",
    },
    {
      stage: "Committed Capacity",
      savings: report.combinedSavingsByStage.committedCapacity,
      color: "#4f46e5",
    },
  ];

  const perWorkloadData = resolvedWorkloads.map((w) => ({
    name: w.workloadName,
    currentCost: w.currentMonthlyCost as number,
    optimizedCost: w.optimizedMonthlyCost as number,
  }));

  return (
    <section
      aria-labelledby="public-report-visuals-heading"
      className="space-y-5"
    >
      <div>
        <h2
          id="public-report-visuals-heading"
          className="text-base font-semibold text-foreground"
        >
          Cost Visualizations
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Graphical comparison derived directly from this server-calculated
          snapshot.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <figure
          aria-labelledby="public-chart-spend-title"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="public-chart-spend-title"
              className="text-sm font-semibold text-foreground"
            >
              Current vs. Optimized Monthly Spend
            </h3>
          </figcaption>

          {!hydrated ? (
            <div className="h-64 w-full animate-pulse rounded-lg bg-muted/40" />
          ) : (
            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label={`Current monthly spend ${formatUsd(report.totalCurrentMonthlySpend)} compared to optimized monthly spend ${formatUsd(report.totalOptimizedMonthlySpend)}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={spendData}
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
                    {spendData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={idx === 0 ? "#475569" : "#059669"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </figure>

        <figure
          aria-labelledby="public-chart-stage-title"
          className="rounded-xl border border-border bg-card p-5 text-card-foreground"
        >
          <figcaption className="mb-4">
            <h3
              id="public-chart-stage-title"
              className="text-sm font-semibold text-foreground"
            >
              Monthly Savings Attribution by Stage
            </h3>
          </figcaption>

          {!hydrated ? (
            <div className="h-64 w-full animate-pulse rounded-lg bg-muted/40" />
          ) : (
            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label={`Monthly savings by stage: ${stageData
                .map((s) => `${s.stage} ${formatUsd(s.savings)}`)
                .join(", ")}.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stageData}
                  margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="stage"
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
                    {stageData.map((entry) => (
                      <Cell key={entry.stage} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </figure>

        {perWorkloadData.length > 0 && (
          <figure
            aria-labelledby="public-chart-workload-title"
            className="rounded-xl border border-border bg-card p-5 text-card-foreground lg:col-span-2"
          >
            <figcaption className="mb-4">
              <h3
                id="public-chart-workload-title"
                className="text-sm font-semibold text-foreground"
              >
                Workload Monthly Spend Comparison
              </h3>
            </figcaption>

            {!hydrated ? (
              <div className="h-72 w-full animate-pulse rounded-lg bg-muted/40" />
            ) : (
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label={`Bar chart comparing current and optimized monthly spend across ${perWorkloadData.length} workload(s).`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={perWorkloadData}
                    margin={{ top: 8, right: 16, left: 4, bottom: 12 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                    />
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
                      fill="#475569"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                    <Bar
                      dataKey="optimizedCost"
                      name="optimizedCost"
                      fill="#059669"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </figure>
        )}
      </div>
    </section>
  );
}
