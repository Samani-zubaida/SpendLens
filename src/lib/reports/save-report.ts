import crypto from "node:crypto";
import {
  DatabasePersistenceError,
  SupabaseReportsRepository,
  SupabaseClientConfigError,
  type ReportsRepository,
  type SavedLeadRecord,
  type SavedReportRecord,
} from "@/lib/db";
import {
  persistReportAndDispatchEmail,
  sendReportEmail,
  type SendReportEmailInput,
  type SendReportEmailResult,
} from "@/lib/email";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import {
  SaveReportRequestSchema,
  type SaveReportRequest,
} from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";

export interface PublicSavedReportSummary {
  publicId: string;
  schemaVersion: string;
  title: string | null;
  createdAt: string;
  reportPath: string;
  reportUrl: string | null;
  calculationResults: PortfolioOptimizationSummary;
}

export type SaveAndEmailReportResponse =
  | {
      ok: true;
      httpStatus: 200 | 201;
      deduplicated: boolean;
      reportSaved: true;
      leadSaved: boolean;
      report: PublicSavedReportSummary;
      email:
        | {
            status: "sent";
            messageId: string | null;
            isSandboxTestSender?: boolean;
          }
        | {
            status: "failed";
            code: string;
            message: string;
            isSandboxTestSender?: boolean;
          }
        | {
            status: "pending";
          };
    }
  | {
      ok: false;
      httpStatus: 400 | 500 | 503;
      code:
        | "SPAM_DETECTED"
        | "INVALID_REQUEST"
        | "SUPABASE_NOT_CONFIGURED"
        | "PERSISTENCE_FAILED";
      message: string;
      fieldErrors?: Partial<Record<string, string>>;
    };

let repositoryOverrideForTesting: ReportsRepository | null = null;

export function setReportsRepositoryForTesting(
  repo: ReportsRepository | null
): void {
  repositoryOverrideForTesting = repo;
}

export function generatePublicReportId(): string {
  return crypto.randomBytes(12).toString("base64url");
}

/**
 * Resolves the configured deployment origin from `NEXT_PUBLIC_APP_URL` or
 * Vercel deployment URLs. Never invents localhost as a production canonical URL.
 */
export function getConfiguredAppOrigin(): string | null {
  const explicitAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicitAppUrl) {
    try {
      const parsed = new URL(explicitAppUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.toString().replace(/\/+$/, "");
      }
    } catch {
      return null;
    }
  }

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    const withProtocol = /^https?:\/\//i.test(vercelHost)
      ? vercelHost
      : `https://${vercelHost}`;
    try {
      const parsed = new URL(withProtocol);
      return parsed.toString().replace(/\/+$/, "");
    } catch {
      return null;
    }
  }

  return null;
}

export function buildPublicReportPath(publicId: string): string {
  return `/report/${publicId}`;
}

export function buildPublicReportUrl(publicId: string): string | null {
  const origin = getConfiguredAppOrigin();
  if (!origin) {
    return null;
  }
  return `${origin}${buildPublicReportPath(publicId)}`;
}

function toPublicReportSummary(
  record: SavedReportRecord
): PublicSavedReportSummary {
  return {
    publicId: record.publicId,
    schemaVersion: record.schemaVersion,
    title: record.title,
    createdAt: record.createdAt,
    reportPath: buildPublicReportPath(record.publicId),
    reportUrl: buildPublicReportUrl(record.publicId),
    calculationResults: record.calculationResults,
  };
}

function formatDeduplicatedEmailStatus(
  lead: SavedLeadRecord | null
): Extract<SaveAndEmailReportResponse, { ok: true }>["email"] {
  if (!lead) {
    return { status: "pending" };
  }
  if (lead.emailDeliveryStatus === "sent") {
    return {
      status: "sent",
      messageId: lead.emailMessageId,
    };
  }
  if (lead.emailDeliveryStatus === "failed") {
    return {
      status: "failed",
      code: lead.emailErrorCode ?? "EMAIL_DELIVERY_FAILED",
      message:
        lead.emailErrorMessage ??
        "Initial email delivery failed, but your report remains saved.",
    };
  }
  return { status: "pending" };
}

export async function saveAndEmailReport(
  rawBody: unknown,
  dependencies?: {
    repository?: ReportsRepository;
    sendEmailFn?: (
      input: SendReportEmailInput
    ) => Promise<SendReportEmailResult>;
    publicIdGenerator?: () => string;
  }
): Promise<SaveAndEmailReportResponse> {
  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    "website" in rawBody &&
    typeof (rawBody as { website?: unknown }).website === "string" &&
    (rawBody as { website: string }).website.trim().length > 0
  ) {
    return {
      ok: false,
      httpStatus: 400,
      code: "SPAM_DETECTED",
      message: "Submission rejected by spam protection.",
    };
  }

  const parsed = SaveReportRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<string, string>> = {};
    for (const issue of parsed.error.issues) {
      const pathKey = issue.path.join(".") || "_form";
      if (!fieldErrors[pathKey]) {
        fieldErrors[pathKey] = issue.message;
      }
    }
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_REQUEST",
      message:
        parsed.error.issues[0]?.message ?? "Invalid report submission payload.",
      fieldErrors,
    };
  }

  const data: SaveReportRequest = parsed.data;
  const repo =
    dependencies?.repository ??
    repositoryOverrideForTesting ??
    new SupabaseReportsRepository();

  try {
    if (data.idempotencyKey) {
      const existing = await repo.findByIdempotencyKey(data.idempotencyKey);
      if (existing) {
        return {
          ok: true,
          httpStatus: 200,
          deduplicated: true,
          reportSaved: true,
          leadSaved: existing.lead !== null,
          report: toPublicReportSummary(existing.report),
          email: formatDeduplicatedEmailStatus(existing.lead),
        };
      }
    }

    // Never trust client-submitted cost totals: recalculate deterministically on the server.
    const calculationResults = calculateOptimizedPortfolio({
      title: data.title,
      workloads: data.workloads,
      options: data.options,
    });

    const publicId = (
      dependencies?.publicIdGenerator ?? generatePublicReportId
    )();

    let persisted: { report: SavedReportRecord; lead: SavedLeadRecord };
    try {
      const dispatchOutcome = await persistReportAndDispatchEmail({
        saveReport: async () => {
          const savedReport = await repo.createReport({
            publicId,
            idempotencyKey: data.idempotencyKey,
            title: data.title,
            workloads: data.workloads,
            optimizationSettings: data.options,
            calculationResults,
          });

          const savedLead = await repo.createLead({
            reportId: savedReport.id,
            lead: data.lead,
          });

          return { report: savedReport, lead: savedLead };
        },
        emailInput: {
          recipientEmail: data.lead.email,
          reportUrl: buildPublicReportUrl(publicId) ?? undefined,
          summary: {
            calculationDate: calculationResults.calculationDate,
            workloadCount: calculationResults.workloads.length,
            totalCurrentMonthlySpend:
              calculationResults.totalCurrentMonthlySpend,
            totalOptimizedMonthlySpend:
              calculationResults.totalOptimizedMonthlySpend,
            totalMonthlySavings: calculationResults.totalMonthlySavings,
            totalAnnualSavings: calculationResults.totalAnnualSavings,
            savingsPercentage: calculationResults.savingsPercentage,
            hasIncompletePricing: calculationResults.hasIncompletePricing,
            hasIncompleteCachingCalculations:
              calculationResults.hasIncompleteCachingCalculations,
          },
        },
        sendEmailFn:
          dependencies?.sendEmailFn ?? ((input) => sendReportEmail(input)),
      });

      persisted = dispatchOutcome.report;

      if (dispatchOutcome.email.ok) {
        await repo.updateLeadEmailStatus({
          leadId: persisted.lead.id,
          status: "sent",
          messageId: dispatchOutcome.email.messageId,
        });

        return {
          ok: true,
          httpStatus: 201,
          deduplicated: false,
          reportSaved: true,
          leadSaved: true,
          report: toPublicReportSummary(persisted.report),
          email: {
            status: "sent",
            messageId: dispatchOutcome.email.messageId,
            isSandboxTestSender: dispatchOutcome.email.isSandboxTestSender,
          },
        };
      }

      await repo.updateLeadEmailStatus({
        leadId: persisted.lead.id,
        status: "failed",
        errorCode: dispatchOutcome.email.code,
        errorMessage: dispatchOutcome.email.message,
      });

      return {
        ok: true,
        httpStatus: 201,
        deduplicated: false,
        reportSaved: true,
        leadSaved: true,
        report: toPublicReportSummary(persisted.report),
        email: {
          status: "failed",
          code: dispatchOutcome.email.code,
          message: dispatchOutcome.email.message,
          isSandboxTestSender: dispatchOutcome.email.isSandboxTestSender,
        },
      };
    } catch (err) {
      if (
        err instanceof DatabasePersistenceError &&
        err.code === "DUPLICATE_SUBMISSION" &&
        data.idempotencyKey
      ) {
        const existing = await repo.findByIdempotencyKey(data.idempotencyKey);
        if (existing) {
          return {
            ok: true,
            httpStatus: 200,
            deduplicated: true,
            reportSaved: true,
            leadSaved: existing.lead !== null,
            report: toPublicReportSummary(existing.report),
            email: formatDeduplicatedEmailStatus(existing.lead),
          };
        }
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof SupabaseClientConfigError) {
      return {
        ok: false,
        httpStatus: 503,
        code: "SUPABASE_NOT_CONFIGURED",
        message:
          "Database persistence is unavailable because Supabase credentials are missing or invalid.",
      };
    }

    if (err instanceof DatabasePersistenceError) {
      return {
        ok: false,
        httpStatus: 503,
        code: "PERSISTENCE_FAILED",
        message:
          "Unable to save your report right now. Verify Supabase tables and migrations are ready.",
      };
    }

    return {
      ok: false,
      httpStatus: 500,
      code: "PERSISTENCE_FAILED",
      message: "Unexpected error while saving the report.",
    };
  }
}
