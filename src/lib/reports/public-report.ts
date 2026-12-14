import type { Metadata } from "next";
import { cache } from "react";
import {
  buildDashboardViewModel,
  formatPercent,
  formatUsd,
  type WorkloadBreakdownRowView,
} from "@/components/dashboard/dashboard-selectors";
import {
  DatabasePersistenceError,
  SupabaseClientConfigError,
  SupabaseReportsRepository,
  type PublicReportRecord,
  type ReportsRepository,
} from "@/lib/db";
import {
  QUALITY_TIER_LABELS,
  QualityRequirementSchema,
  TASK_TYPE_LABELS,
  TaskTypeSchema,
} from "@/lib/schemas";
import { buildPublicReportPath, getConfiguredAppOrigin } from "./save-report";

export const PUBLIC_REPORT_ID_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;

export interface PublicReportWorkloadView extends WorkloadBreakdownRowView {
  taskTypeLabel: string;
  qualityRequirementLabel: string;
  monthlyRequests: number;
  avgInputTokens: number;
  avgOutputTokens: number;
}

export interface PublicReportView {
  publicId: string;
  schemaVersion: string;
  title: string;
  createdAt: string;
  calculationDate: string;
  workloadCount: number;
  resolvedWorkloadCount: number;
  unresolvedWorkloadCount: number;
  hasIncompletePricing: boolean;
  hasIncompleteCachingCalculations: boolean;
  totalCurrentMonthlySpend: number;
  totalOptimizedMonthlySpend: number;
  totalMonthlySavings: number;
  totalAnnualSavings: number;
  savingsPercentage: number;
  combinedSavingsByStage: {
    modelSelection: number;
    tokenOptimizations: number;
    committedCapacity: number;
  };
  workloads: PublicReportWorkloadView[];
  assumptions: string[];
  warnings: string[];
}

export type PublicReportLookupOutcome =
  | { status: "found"; report: PublicReportView }
  | { status: "not_found" }
  | { status: "error"; message: string };

export interface PublicReportOgModel {
  found: boolean;
  title: string;
  subtitle: string;
  monthlySavingsLabel: string;
  savingsPercentageLabel: string;
  currentSpendLabel: string;
  optimizedSpendLabel: string;
  annualSavingsLabel: string;
  metaLine: string;
}

export function isValidPublicReportId(publicId: string): boolean {
  return PUBLIC_REPORT_ID_PATTERN.test(publicId.trim());
}

/**
 * Strips any internal database identifiers, lead metadata, or freeform notes
 * and returns strictly public, read-only cost intelligence fields.
 */
export function sanitizePublicReportRecord(
  record: PublicReportRecord
): PublicReportView {
  const dashboardView = buildDashboardViewModel(record.calculationResults);

  const sanitizedWorkloads: PublicReportWorkloadView[] =
    dashboardView.workloads.map((row, idx) => {
      const engineBreakdown = record.calculationResults.workloads[idx];
      const base = engineBreakdown?.baseline;
      const fallbackInput = record.workloads[idx];

      const taskType = TaskTypeSchema.catch("chat").parse(
        base?.taskType ?? fallbackInput?.taskType ?? "chat"
      );
      const qualityReq = QualityRequirementSchema.catch(
        "good_enough_is_fine"
      ).parse(
        base?.qualityRequirement ??
          fallbackInput?.qualityRequirement ??
          "good_enough_is_fine"
      );

      return {
        ...row,
        workloadKey: `wl-${idx + 1}`,
        taskTypeLabel: TASK_TYPE_LABELS[taskType],
        qualityRequirementLabel: QUALITY_TIER_LABELS[qualityReq],
        monthlyRequests:
          base?.monthlyRequests ?? fallbackInput?.monthlyRequests ?? 0,
        avgInputTokens: base
          ? Math.round(
              base.monthlyInputTokens / Math.max(1, base.monthlyRequests)
            )
          : fallbackInput?.avgInputTokens ?? 0,
        avgOutputTokens: base
          ? Math.round(
              base.monthlyOutputTokens / Math.max(1, base.monthlyRequests)
            )
          : fallbackInput?.avgOutputTokens ?? 0,
      };
    });

  const cleanTitle =
    record.title && record.title.trim().length > 0
      ? record.title.trim()
      : "LLM Cost Intelligence Report";

  return {
    publicId: record.publicId,
    schemaVersion: record.schemaVersion,
    title: cleanTitle,
    createdAt: record.createdAt,
    calculationDate: record.calculationResults.calculationDate,
    workloadCount: sanitizedWorkloads.length,
    resolvedWorkloadCount: dashboardView.completeness.resolvedWorkloadCount,
    unresolvedWorkloadCount: dashboardView.completeness.unresolvedWorkloadCount,
    hasIncompletePricing: dashboardView.completeness.hasIncompletePricing,
    hasIncompleteCachingCalculations:
      dashboardView.completeness.hasIncompleteCachingCalculations,
    totalCurrentMonthlySpend: dashboardView.kpis.totalCurrentMonthlySpend,
    totalOptimizedMonthlySpend: dashboardView.kpis.totalOptimizedMonthlySpend,
    totalMonthlySavings: dashboardView.kpis.totalMonthlySavings,
    totalAnnualSavings: dashboardView.kpis.totalAnnualSavings,
    savingsPercentage: dashboardView.kpis.savingsPercentage,
    combinedSavingsByStage: record.calculationResults.combinedSavingsByStage,
    workloads: sanitizedWorkloads,
    assumptions: dashboardView.completeness.assumptions,
    warnings: dashboardView.completeness.warnings,
  };
}

export type PublicReportExistenceOutcome =
  | { status: "found" }
  | { status: "not_found" }
  | { status: "error" };

export async function checkPublicReportExists(
  publicId: string,
  dependencies?: {
    repository?: ReportsRepository;
  }
): Promise<PublicReportExistenceOutcome> {
  if (!isValidPublicReportId(publicId)) {
    return { status: "not_found" };
  }

  try {
    const repo =
      dependencies?.repository ?? new SupabaseReportsRepository();
    if (repo.existsByPublicId) {
      const exists = await repo.existsByPublicId(publicId.trim());
      return exists ? { status: "found" } : { status: "not_found" };
    }

    if (repo.findByPublicId) {
      const record = await repo.findByPublicId(publicId.trim());
      return record ? { status: "found" } : { status: "not_found" };
    }

    return { status: "error" };
  } catch {
    return { status: "error" };
  }
}

export async function getPublicReportByPublicId(
  publicId: string,
  dependencies?: {
    repository?: ReportsRepository;
  }
): Promise<PublicReportLookupOutcome> {
  if (!isValidPublicReportId(publicId)) {
    return { status: "not_found" };
  }

  try {
    const repo =
      dependencies?.repository ?? new SupabaseReportsRepository();
    if (!repo.findByPublicId) {
      return {
        status: "error",
        message: "Public report retrieval is not supported by the active repository.",
      };
    }

    const record = await repo.findByPublicId(publicId.trim());
    if (!record) {
      return { status: "not_found" };
    }

    return {
      status: "found",
      report: sanitizePublicReportRecord(record),
    };
  } catch (err) {
    if (
      err instanceof SupabaseClientConfigError ||
      err instanceof DatabasePersistenceError
    ) {
      return {
        status: "error",
        message:
          "Public report storage is temporarily unavailable. Please try again shortly.",
      };
    }

    return {
      status: "error",
      message:
        "Unable to load this report right now. Please try again shortly.",
    };
  }
}

export const loadCachedPublicReport = cache(async (publicId: string) =>
  getPublicReportByPublicId(publicId)
);

export function buildPublicReportMetadata(
  publicId: string,
  outcome: PublicReportLookupOutcome
): Metadata {
  const origin = getConfiguredAppOrigin();
  const reportPath = buildPublicReportPath(publicId);
  const ogImagePath = `${reportPath}/opengraph-image`;
  const canonicalUrl = origin ? `${origin}${reportPath}` : undefined;
  const ogImageUrl = origin ? `${origin}${ogImagePath}` : ogImagePath;

  if (outcome.status === "not_found") {
    return {
      title: "Report Not Found | SpendLens",
      description:
        "The requested SpendLens cost intelligence report could not be found.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  if (outcome.status === "error") {
    return {
      title: "Report Temporarily Unavailable | SpendLens",
      description:
        "SpendLens could not load this public cost intelligence report right now.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const { report } = outcome;
  const savingsStr = formatUsd(report.totalMonthlySavings);
  const currentStr = formatUsd(report.totalCurrentMonthlySpend);
  const optimizedStr = formatUsd(report.totalOptimizedMonthlySpend);
  const pctStr = formatPercent(report.savingsPercentage);
  const workloadNoun = report.workloadCount === 1 ? "workload" : "workloads";

  const title = `${report.title} — Est. ${savingsStr}/mo Savings | SpendLens`;
  const description = `SpendLens analyzed ${report.workloadCount} ${workloadNoun}: estimated spend drops from ${currentStr}/mo to ${optimizedStr}/mo (${pctStr} savings, ${formatUsd(report.totalAnnualSavings)}/yr).`;

  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title,
    description,
    ...(canonicalUrl
      ? {
          alternates: {
            canonical: canonicalUrl,
          },
        }
      : {}),
    openGraph: {
      type: "website",
      title,
      description,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      siteName: "SpendLens by Meterline",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${report.title} — ${savingsStr}/mo estimated LLM savings`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export function buildPublicReportOgModel(
  outcome: PublicReportLookupOutcome
): PublicReportOgModel {
  if (outcome.status !== "found") {
    return {
      found: false,
      title: "SpendLens — LLM Cost Intelligence",
      subtitle:
        "Deterministic multi-provider API cost analysis and optimization by Meterline.",
      monthlySavingsLabel: "Verify Savings",
      savingsPercentageLabel: "6 Providers",
      currentSpendLabel: "Deterministic Engine",
      optimizedSpendLabel: "Verified Pricing",
      annualSavingsLabel: "Free Report",
      metaLine: "spendlens by meterline",
    };
  }

  const { report } = outcome;
  const workloadNoun = report.workloadCount === 1 ? "workload" : "workloads";

  return {
    found: true,
    title: report.title,
    subtitle: `${report.workloadCount} ${workloadNoun} analyzed • Pricing verified as of ${report.calculationDate}`,
    monthlySavingsLabel: `${formatUsd(report.totalMonthlySavings)}/mo`,
    savingsPercentageLabel: `${formatPercent(report.savingsPercentage)} est. reduction`,
    currentSpendLabel: `${formatUsd(report.totalCurrentMonthlySpend)}/mo`,
    optimizedSpendLabel: `${formatUsd(report.totalOptimizedMonthlySpend)}/mo`,
    annualSavingsLabel: `${formatUsd(report.totalAnnualSavings)}/yr`,
    metaLine: `Snapshot ${report.publicId} • Estimates based on supplied workloads`,
  };
}
