import React from "react";
import {
  CheckCircle2,
  Cpu,
  GitBranch,
  Layers,
  MinusCircle,
  Percent,
  Zap,
} from "lucide-react";
import { formatUsd } from "@/components/dashboard/dashboard-selectors";
import type { EngineOptions } from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";

interface OptimizationRecommendationsGridProps {
  summary: PortfolioOptimizationSummary;
  options: EngineOptions;
}

export function OptimizationRecommendationsGrid({
  summary,
  options,
}: OptimizationRecommendationsGridProps) {
  const baselineTotal = summary.totalCurrentMonthlySpend;

  const downgradeAppliedCount = summary.workloads.filter(
    (w) => w.combined.activeModelStrategy === "downgraded"
  ).length;
  const routingAppliedCount = summary.workloads.filter(
    (w) => w.combined.activeModelStrategy === "routed"
  ).length;
  const cachingAppliedCount = summary.workloads.filter(
    (w) =>
      w.combined.stackingMode === "caching_only" ||
      w.combined.stackingMode === "caching_and_batch_stacked" ||
      w.combined.stackingMode === "mutually_exclusive_buckets"
  ).length;
  const batchAppliedCount = summary.workloads.filter(
    (w) =>
      w.combined.stackingMode === "batch_only" ||
      w.combined.stackingMode === "caching_and_batch_stacked" ||
      w.combined.stackingMode === "mutually_exclusive_buckets"
  ).length;
  const committedAppliedCount = summary.workloads.filter(
    (w) => w.combined.committedCapacity.applicable
  ).length;

  const cards = [
    {
      id: "model-downgrade",
      title: "Model Downgrade",
      icon: Layers,
      enabled: options.applyModelDowngrade,
      activeCount: downgradeAppliedCount,
      standaloneSavings: summary.standaloneSavingsByLever.modelDowngrade,
      combinedStageLabel: `Shared Model Selection Stage: ${formatUsd(summary.combinedSavingsByStage.modelSelection)}/mo`,
      explanation:
        downgradeAppliedCount > 0
          ? `${downgradeAppliedCount} workload(s) matched a cheaper verified model meeting their required quality tier, task type, and context window.`
          : "Current models are already the lowest-cost verified option for their quality tier and task constraints.",
      assumption:
        "Evaluated first in the combined pipeline (mutually exclusive with Model Routing per workload to prevent double-counting).",
    },
    {
      id: "prompt-caching",
      title: "Prompt Caching",
      icon: Zap,
      enabled: options.applyPromptCaching,
      activeCount: cachingAppliedCount,
      standaloneSavings: summary.standaloneSavingsByLever.promptCaching,
      combinedStageLabel: `Shared Caching & Batch Stage: ${formatUsd(summary.combinedSavingsByStage.tokenOptimizations)}/mo`,
      explanation: summary.hasIncompleteCachingCalculations
        ? "One or more workloads with repeated prefixes lack required explicit cache-write share or cache-storage duration configuration."
        : cachingAppliedCount > 0
          ? `${cachingAppliedCount} workload(s) use repeated input prefix caching priced at verified provider read, write, and storage rates.`
          : "No eligible caching reductions found (0% repeated prefix or model lacks verified cached rates).",
      assumption:
        "Optional write or hourly storage fees are never assumed to be free when a provider charges them.",
    },
    {
      id: "batch-processing",
      title: "Batch Processing",
      icon: Cpu,
      enabled: options.applyBatchProcessing,
      activeCount: batchAppliedCount,
      standaloneSavings: summary.standaloneSavingsByLever.batchProcessing,
      combinedStageLabel: `Shared Caching & Batch Stage: ${formatUsd(summary.combinedSavingsByStage.tokenOptimizations)}/mo`,
      explanation:
        batchAppliedCount > 0
          ? `${batchAppliedCount} workload(s) shift 24h-deferrable request volume to provider-verified asynchronous batch pricing.`
          : "No batch discount applied (0% deferrable traffic or target model lacks verified batch pricing).",
      assumption:
        "Evaluated alongside Prompt Caching using provider-specific stacking or mutually exclusive request buckets—never assuming a flat 50% discount.",
    },
    {
      id: "model-routing",
      title: "Model Routing",
      icon: GitBranch,
      enabled: options.applyModelRouting,
      activeCount: routingAppliedCount,
      standaloneSavings: summary.standaloneSavingsByLever.modelRouting,
      combinedStageLabel: `Shared Model Selection Stage: ${formatUsd(summary.combinedSavingsByStage.modelSelection)}/mo`,
      explanation: !options.applyModelRouting
        ? "Model routing is currently disabled in Optimization Settings."
        : routingAppliedCount > 0
          ? `${routingAppliedCount} workload(s) split ${options.routing.defaultSplitPercent}% of traffic onto an eligible lower-cost secondary model.`
          : "Enable a non-zero routing percentage with an eligible cheaper secondary model to split traffic across tiers.",
      assumption:
        "Competes cleanly with Model Downgrade in Stage 1 so the combined engine picks whichever yields greater confirmed savings.",
    },
    {
      id: "committed-capacity",
      title: "Meterline Committed Capacity",
      icon: Percent,
      enabled: options.committedCapacity.enabled,
      activeCount: committedAppliedCount,
      standaloneSavings: summary.combinedSavingsByStage.committedCapacity,
      combinedStageLabel: `Final Committed Capacity Stage (${Math.round(options.committedCapacity.discountRate * 100)}%): ${formatUsd(summary.combinedSavingsByStage.committedCapacity)}/mo`,
      explanation: !options.committedCapacity.enabled
        ? "Committed-capacity discount is turned off in Optimization Settings."
        : committedAppliedCount > 0
          ? `Applies Meterline's ${Math.round(options.committedCapacity.discountRate * 100)}% committed-capacity discount sequentially after model and token optimizations.`
          : "No eligible spend remained for commitment discounting.",
      assumption:
        "Evaluated only on post-optimization remaining spend so percentages never compound against original gross baseline.",
    },
  ];

  return (
    <section aria-labelledby="optimization-strategies-heading" className="space-y-4">
      <div>
        <h2
          id="optimization-strategies-heading"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          Optimization Recommendations
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Standalone lever potentials are benchmarked individually against your{" "}
          <strong className="text-foreground">{formatUsd(baselineTotal)}/mo</strong>{" "}
          baseline and cannot simply be summed; the combined engine sequences
          compatible stages to prevent double-counting.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          const isActive = card.enabled && card.activeCount > 0;
          const estimatedAfterStandalone =
            baselineTotal > 0
              ? Math.max(0, baselineTotal - card.standaloneSavings)
              : null;

          return (
            <article
              key={card.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 text-card-foreground"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-foreground">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h3 className="text-sm font-semibold text-foreground">
                      {card.title}
                    </h3>
                  </div>

                  {isActive ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Active ({card.activeCount})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      <MinusCircle className="h-3 w-3" aria-hidden="true" />
                      {card.enabled ? "Inactive" : "Disabled"}
                    </span>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-3 text-xs tabular-nums">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">
                      Standalone Savings
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-emerald-700">
                      {summary.workloads.some((w) => w.baseline.pricingResolved)
                        ? `${formatUsd(card.standaloneSavings)}/mo`
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">
                      {card.id === "committed-capacity"
                        ? "After Final Stage"
                        : "If Applied Alone"}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-foreground">
                      {estimatedAfterStandalone !== null
                        ? `${formatUsd(
                            card.id === "committed-capacity"
                              ? summary.totalOptimizedMonthlySpend
                              : estimatedAfterStandalone
                          )}/mo`
                        : "Unavailable"}
                    </dd>
                  </div>
                </dl>

                <p className="mt-3 text-xs leading-relaxed text-foreground">
                  {card.explanation}
                </p>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-[11px] text-muted-foreground">
                <p className="font-medium text-foreground">
                  {card.combinedStageLabel}
                </p>
                <p className="leading-relaxed">{card.assumption}</p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
