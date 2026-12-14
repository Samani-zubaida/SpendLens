import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Lock,
  Percent,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { createDefaultEngineOptions } from "@/components/calculator/storage";
import {
  buildDashboardViewModel,
  formatPercent,
  formatUsd,
} from "@/components/dashboard/dashboard-selectors";
import { SpendLensLogo } from "@/components/layout/SpendLensLogo";
import { Button } from "@/components/ui/button";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import { LandingNavbar } from "./LandingNavbar";

function buildIllustrativePreview() {
  const options = createDefaultEngineOptions("2026-12-13");
  options.applyModelRouting = true;
  options.routing.defaultSplitPercent = 25;

  const summary = calculateOptimizedPortfolio({
    title: "Illustrative Sample SaaS AI Portfolio",
    workloads: [
      {
        id: "sample-support",
        name: "Customer Support Triage",
        provider: "openai",
        modelId: "gpt-6.2-sol",
        monthlyRequests: 180_000,
        avgInputTokens: 2_200,
        avgOutputTokens: 450,
        taskType: "chat",
        qualityRequirement: "good_enough_is_fine",
        repeatedPrefixPercent: 45,
        deferrable24hPercent: 20,
      },
      {
        id: "sample-coding",
        name: "PR Review Assistant",
        provider: "anthropic",
        modelId: "claude-opus-5-5",
        monthlyRequests: 35_000,
        avgInputTokens: 5_000,
        avgOutputTokens: 900,
        taskType: "code_generation",
        qualityRequirement: "must_stay_frontier",
        repeatedPrefixPercent: 0,
        deferrable24hPercent: 15,
      },
      {
        id: "sample-docs",
        name: "Nightly Contract Extraction",
        provider: "google",
        modelId: "gemini-3.8-flash",
        monthlyRequests: 120_000,
        avgInputTokens: 3_500,
        avgOutputTokens: 600,
        taskType: "classification_extraction",
        qualityRequirement: "good_enough_is_fine",
        repeatedPrefixPercent: 0,
        deferrable24hPercent: 80,
      },
    ],
    options,
  });

  return buildDashboardViewModel(summary);
}

const OPTIMIZATION_STRATEGIES = [
  {
    name: "Model Downgrade",
    icon: Layers,
    summary:
      "Evaluates lower-cost verified models across all six providers that still meet the workload's quality tier, task type, and context window.",
  },
  {
    name: "Prompt Caching",
    icon: Zap,
    summary:
      "Applies provider-verified cached input rates against repeated system prefixes, flagging unconfigured cache-write or storage fees instead of guessing.",
  },
  {
    name: "Batch Processing",
    icon: Cpu,
    summary:
      "Applies model-specific 24-hour batch pricing to deferrable traffic slices without assuming a uniform 50% discount across vendors.",
  },
  {
    name: "Model Routing",
    icon: GitBranch,
    summary:
      "Routes explicit percentages of eligible workloads to lower-tier secondary models rather than forcing flagship pricing on every request.",
  },
  {
    name: "Meterline Committed Capacity",
    icon: Percent,
    summary:
      "Models Meterline's configurable 20% committed-capacity rate sequentially on remaining eligible spend so discounts never double-count.",
  },
] as const;

export function LandingPage() {
  const preview = buildIllustrativePreview();

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background text-foreground">
      <a
        href="#landing-main"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        Skip to main content
      </a>

      <LandingNavbar />

      <main id="landing-main" tabIndex={-1} className="flex-1 outline-none">
        {/* Hero Section */}
        <section className="border-b border-border bg-card/70">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Deterministic LLM Cost Intelligence by Meterline
              </p>

              <h1 className="mt-5 text-3xl font-semibold tracking-tight text-foreground sm:text-5xl sm:leading-[1.12]">
                Take Control of Your LLM Spending.
              </h1>

              <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Understand your AI infrastructure costs, discover optimization
                opportunities, and make smarter decisions about your LLM
                spending.
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="min-h-11 w-full gap-2 bg-slate-900 px-6 text-white hover:bg-slate-800 sm:w-auto"
                >
                  <Link href="/workloads">
                    Analyze Your Workloads
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>

                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="min-h-11 w-full px-6 sm:w-auto"
                >
                  <a href="#how-it-works">Explore How It Works</a>
                </Button>
              </div>
            </div>

            {/* Interactive-Style Dashboard Preview using deterministic engine output on sample workloads */}
            <div className="mt-12 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  <p className="text-xs font-semibold text-foreground sm:text-sm">
                    SpendLens Cost Analysis Preview
                  </p>
                </div>
                <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  Illustrative sample portfolio • Computed deterministically
                </span>
              </div>

              {/* Preview KPI Row */}
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Current Estimated Cost
                  </p>
                  <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                    {formatUsd(preview.kpis.totalCurrentMonthlySpend)}
                    <span className="text-xs font-normal text-muted-foreground">
                      /mo
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Optimized Estimated Cost
                  </p>
                  <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                    {formatUsd(preview.kpis.totalOptimizedMonthlySpend)}
                    <span className="text-xs font-normal text-muted-foreground">
                      /mo
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-600/25 bg-accent/50 p-4">
                  <p className="text-xs font-medium text-accent-foreground">
                    Potential Monthly Savings
                  </p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
                    <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {formatUsd(preview.kpis.totalMonthlySavings)}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Savings Percentage
                  </p>
                  <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                    {formatPercent(preview.kpis.savingsPercentage)}
                  </p>
                </div>
              </div>

              {/* Preview Portfolio Table + Non-Overlapping Attribution */}
              <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-border bg-background p-4 lg:col-span-2">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">
                      Sample Workload Breakdown
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {preview.workloads.length} workloads evaluated
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {preview.workloads.map((wl) => (
                      <div
                        key={wl.workloadKey}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">
                            {wl.workloadName}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {wl.currentModelId} →{" "}
                            <span className="font-medium text-emerald-700">
                              {wl.recommendedModelId ?? wl.currentModelId}
                            </span>
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-semibold text-foreground">
                            {formatUsd(wl.optimizedMonthlyCost)}/mo
                          </p>
                          <p className="text-[11px] font-medium text-emerald-700">
                            Save {formatUsd(wl.monthlySavings)} (
                            {formatPercent(wl.savingsPercentage)})
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-border bg-background p-4">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Sequential Stage Attribution
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Prevents double-counting across overlapping levers.
                    </p>

                    <div className="mt-4 space-y-3">
                      {preview.charts.combinedLeverContribution.map((stage) => {
                        const pct =
                          preview.kpis.totalMonthlySavings > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (stage.savings /
                                    preview.kpis.totalMonthlySavings) *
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
                                {formatUsd(stage.savings)}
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

                  <div className="mt-5 border-t border-border pt-3">
                    <Link
                      href="/workloads"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Model your own workloads
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Problem & Solution */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                The Problem
              </p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
                LLM pricing spreads across providers, tiers, and hidden token fees
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Teams often compare list prices in ad-hoc spreadsheets without
                accounting for input/output ratios, scheduled rate changes,
                cache-write charges, or whether caching and batch discounts can
                actually stack—making savings projections unreliable.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-600/20 bg-card p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                The SpendLens Solution
              </p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
                Structured intake meets auditable BigInt cost math
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                SpendLens pairs AI-assisted or manual workload intake with a
                pure TypeScript optimization engine and verified pricing across
                OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Together
                AI—producing transparent, reproducible savings reports.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="border-y border-border bg-card/60 py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                How It Works
              </p>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                From plain-English usage notes to shareable financial intelligence
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  step: "01",
                  title: "Add Workloads",
                  desc: "Enter workloads manually or describe traffic in plain English for Gemini structured extraction and explicit field review.",
                },
                {
                  step: "02",
                  title: "Configure Levers",
                  desc: "Choose quality boundaries, caching write/storage inputs, 24h batch flexibility, routing ratios, and committed capacity.",
                },
                {
                  step: "03",
                  title: "Run Cost Analysis",
                  desc: "Execute deterministic BigInt picodollar calculations to inspect breakdowns, charts, and eligible model alternatives.",
                },
                {
                  step: "04",
                  title: "Save & Share Report",
                  desc: "Persist a server-recalculated snapshot, receive an optional Gmail SMTP summary, and share a PII-free public URL.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-border bg-card p-5"
                >
                  <span className="inline-flex h-7 items-center rounded-md bg-muted px-2 font-mono text-xs font-semibold text-foreground">
                    Step {item.step}
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Main Product Capabilities */}
        <section
          id="features"
          className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Platform Capabilities
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
              Built for engineering accuracy and clean team reporting
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-6">
              <Sparkles className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold text-foreground">
                Human-Reviewed Gemini Extraction
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Converts natural-language descriptions into Zod-validated JSON,
                marking explicit, inferred, and missing fields clearly before any
                workload enters your calculation list.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-6">
              <BarChart3 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold text-foreground">
                Full-Width Cost Visualizations
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Inspect spend by model, provider cost distribution, per-workload
                comparisons, and non-overlapping optimization stage attribution in
                a dedicated analysis workspace.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-6">
              <FileSpreadsheet
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
              <h3 className="mt-3 text-base font-semibold text-foreground">
                Public Reports &amp; Email Summaries
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Generate non-sequential public report links with Open Graph social
                cards (`1200×630` PNG) and deliver report summaries via Gmail SMTP
                with private lead isolation.
              </p>
            </div>
          </div>
        </section>

        {/* Supported Optimization Strategies */}
        <section
          id="optimization"
          className="border-y border-border bg-card/60 py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Optimization Levers
              </p>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                Five strategies modeled sequentially to prevent double-counting
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {OPTIMIZATION_STRATEGIES.map((strategy) => {
                const Icon = strategy.icon;
                return (
                  <div
                    key={strategy.name}
                    className="rounded-xl border border-border bg-card p-5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="text-sm font-semibold text-foreground">
                        {strategy.name}
                      </h3>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                      {strategy.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Technical Advantages */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-center">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Engineering Safeguards
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                  Reliable numbers you can present to finance and leadership
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Every design boundary in SpendLens prioritizes financial
                  correctness and credential safety over optimistic guesses.
                </p>
              </div>

              <ul className="space-y-3 text-sm">
                {[
                  {
                    icon: CheckCircle2,
                    text: "BigInt fixed-point picodollar arithmetic avoids floating-point drift.",
                  },
                  {
                    icon: Lock,
                    text: "Unknown model fees remain unresolved—never silently zeroed out.",
                  },
                  {
                    icon: Database,
                    text: "Authoritative server recalculation, Row Level Security, and private lead isolation.",
                  },
                  {
                    icon: ShieldCheck,
                    text: "Persistent PostgreSQL rate limiting and atomic $5/day Gemini budget protection.",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <li
                      key={item.text}
                      className="flex items-start gap-2.5 rounded-lg border border-border bg-background px-3.5 py-2.5"
                    >
                      <Icon
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <span className="text-xs leading-relaxed text-foreground sm:text-sm">
                        {item.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t border-border bg-slate-900 py-14 text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-semibold tracking-tight">
                Ready to audit your LLM API spending?
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Add your workloads manually or extract them with Gemini, run the
                deterministic cost engine, and export a shareable report.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="min-h-11 gap-2 bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <Link href="/workloads">
                  Analyze Your Workloads
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="min-h-11 border-slate-700 bg-transparent text-white hover:bg-slate-800 hover:text-white"
              >
                <Link href="/dashboard">Open Dashboard</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-8 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SpendLensLogo href="/" compact />
            <span>
              Deterministic LLM Cost Intelligence built for Meterline.
            </span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-5">
            <Link href="/dashboard" className="hover:text-foreground hover:underline">
              Overview
            </Link>
            <Link href="/workloads" className="hover:text-foreground hover:underline">
              Workloads
            </Link>
            <Link href="/analysis" className="hover:text-foreground hover:underline">
              Cost Analysis
            </Link>
            <Link href="/reports" className="hover:text-foreground hover:underline">
              Reports
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
