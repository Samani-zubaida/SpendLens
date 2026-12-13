import type { SupabaseClient } from "@supabase/supabase-js";
import type { EngineOptions, EngineWorkload, LeadCapture } from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import { getServerSupabaseClient } from "./supabase";

export const REPORT_SCHEMA_VERSION = "1.0";

export interface SavedReportRecord {
  id: string;
  publicId: string;
  idempotencyKey: string | null;
  schemaVersion: string;
  title: string | null;
  workloads: EngineWorkload[];
  optimizationSettings: EngineOptions;
  calculationResults: PortfolioOptimizationSummary;
  createdAt: string;
}

export interface SavedLeadRecord {
  id: string;
  reportId: string;
  email: string;
  company: string | null;
  jobRole: string | null;
  reportedMonthlyAiSpendUsd: number | null;
  emailDeliveryStatus: "pending" | "sent" | "failed";
  emailMessageId: string | null;
  emailErrorCode: string | null;
  emailErrorMessage: string | null;
  createdAt: string;
}

export interface PublicReportRecord {
  publicId: string;
  schemaVersion: string;
  title: string | null;
  workloads: EngineWorkload[];
  calculationResults: PortfolioOptimizationSummary;
  createdAt: string;
}

export interface ReportsRepository {
  findByIdempotencyKey(idempotencyKey: string): Promise<{
    report: SavedReportRecord;
    lead: SavedLeadRecord | null;
  } | null>;
  findByPublicId?(publicId: string): Promise<PublicReportRecord | null>;
  existsByPublicId?(publicId: string): Promise<boolean>;
  createReport(input: {
    publicId: string;
    idempotencyKey?: string;
    title?: string;
    workloads: EngineWorkload[];
    optimizationSettings: EngineOptions;
    calculationResults: PortfolioOptimizationSummary;
  }): Promise<SavedReportRecord>;
  createLead(input: {
    reportId: string;
    lead: LeadCapture;
  }): Promise<SavedLeadRecord>;
  updateLeadEmailStatus(input: {
    leadId: string;
    status: "sent" | "failed";
    messageId?: string;
    errorCode?: string;
    errorMessage?: string;
  }): Promise<void>;
}

export class DatabasePersistenceError extends Error {
  readonly code: "DB_ERROR" | "DUPLICATE_SUBMISSION";

  constructor(code: "DB_ERROR" | "DUPLICATE_SUBMISSION", message: string) {
    super(message);
    this.name = "DatabasePersistenceError";
    this.code = code;
  }
}

interface ReportDbRow {
  id: string;
  public_id: string;
  idempotency_key: string | null;
  schema_version: string;
  title: string | null;
  workloads: EngineWorkload[];
  optimization_settings: EngineOptions;
  calculation_results: PortfolioOptimizationSummary;
  created_at: string;
}

interface LeadDbRow {
  id: string;
  report_id: string;
  email: string;
  company: string | null;
  job_role: string | null;
  reported_monthly_ai_spend_usd: number | null;
  email_delivery_status: "pending" | "sent" | "failed";
  email_message_id: string | null;
  email_error_code: string | null;
  email_error_message: string | null;
  created_at: string;
}

function mapReportRow(row: ReportDbRow): SavedReportRecord {
  return {
    id: row.id,
    publicId: row.public_id,
    idempotencyKey: row.idempotency_key,
    schemaVersion: row.schema_version,
    title: row.title,
    workloads: row.workloads,
    optimizationSettings: row.optimization_settings,
    calculationResults: row.calculation_results,
    createdAt: row.created_at,
  };
}

function mapLeadRow(row: LeadDbRow): SavedLeadRecord {
  return {
    id: row.id,
    reportId: row.report_id,
    email: row.email,
    company: row.company,
    jobRole: row.job_role,
    reportedMonthlyAiSpendUsd:
      row.reported_monthly_ai_spend_usd !== null
        ? Number(row.reported_monthly_ai_spend_usd)
        : null,
    emailDeliveryStatus: row.email_delivery_status,
    emailMessageId: row.email_message_id,
    emailErrorCode: row.email_error_code,
    emailErrorMessage: row.email_error_message,
    createdAt: row.created_at,
  };
}

export class SupabaseReportsRepository implements ReportsRepository {
  private readonly getClient: () => SupabaseClient;

  constructor(clientOrFactory?: SupabaseClient | (() => SupabaseClient)) {
    if (!clientOrFactory) {
      this.getClient = () => getServerSupabaseClient();
    } else if (typeof clientOrFactory === "function") {
      this.getClient = clientOrFactory;
    } else {
      this.getClient = () => clientOrFactory;
    }
  }

  async findByIdempotencyKey(idempotencyKey: string): Promise<{
    report: SavedReportRecord;
    lead: SavedLeadRecord | null;
  } | null> {
    const client = this.getClient();

    const { data: reportRow, error: reportError } = await client
      .from("reports")
      .select("*")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (reportError) {
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to check existing report submission."
      );
    }

    if (!reportRow) {
      return null;
    }

    const mappedReport = mapReportRow(reportRow as ReportDbRow);

    const { data: leadRow, error: leadError } = await client
      .from("leads")
      .select("*")
      .eq("report_id", mappedReport.id)
      .maybeSingle();

    if (leadError) {
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to inspect associated lead status."
      );
    }

    return {
      report: mappedReport,
      lead: leadRow ? mapLeadRow(leadRow as LeadDbRow) : null,
    };
  }

  async existsByPublicId(publicId: string): Promise<boolean> {
    const client = this.getClient();

    // Minimal index-only existence check for pre-stream 404 handling
    const { data, error } = await client
      .from("reports")
      .select("public_id")
      .eq("public_id", publicId)
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to check public SpendLens report existence."
      );
    }

    return data !== null;
  }

  async findByPublicId(publicId: string): Promise<PublicReportRecord | null> {
    const client = this.getClient();

    // Select only non-PII, non-internal columns needed for public report rendering
    const { data, error } = await client
      .from("reports")
      .select(
        "public_id, schema_version, title, workloads, calculation_results, created_at"
      )
      .eq("public_id", publicId)
      .maybeSingle();

    if (error) {
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to load public SpendLens report."
      );
    }

    if (!data) {
      return null;
    }

    const row = data as Pick<
      ReportDbRow,
      | "public_id"
      | "schema_version"
      | "title"
      | "workloads"
      | "calculation_results"
      | "created_at"
    >;

    return {
      publicId: row.public_id,
      schemaVersion: row.schema_version,
      title: row.title,
      workloads: row.workloads,
      calculationResults: row.calculation_results,
      createdAt: row.created_at,
    };
  }

  async createReport(input: {
    publicId: string;
    idempotencyKey?: string;
    title?: string;
    workloads: EngineWorkload[];
    optimizationSettings: EngineOptions;
    calculationResults: PortfolioOptimizationSummary;
  }): Promise<SavedReportRecord> {
    const client = this.getClient();

    const { data, error } = await client
      .from("reports")
      .insert({
        public_id: input.publicId,
        idempotency_key: input.idempotencyKey ?? null,
        schema_version: REPORT_SCHEMA_VERSION,
        title: input.title ?? null,
        workloads: input.workloads,
        optimization_settings: input.optimizationSettings,
        calculation_results: input.calculationResults,
        calculation_date: input.calculationResults.calculationDate,
        total_current_monthly_spend:
          input.calculationResults.totalCurrentMonthlySpend,
        total_optimized_monthly_spend:
          input.calculationResults.totalOptimizedMonthlySpend,
        total_monthly_savings: input.calculationResults.totalMonthlySavings,
        savings_percentage: input.calculationResults.savingsPercentage,
        has_incomplete_pricing:
          input.calculationResults.hasIncompletePricing,
      })
      .select("*")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        throw new DatabasePersistenceError(
          "DUPLICATE_SUBMISSION",
          "This report submission was already saved."
        );
      }
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to save report to Supabase PostgreSQL."
      );
    }

    return mapReportRow(data as ReportDbRow);
  }

  async createLead(input: {
    reportId: string;
    lead: LeadCapture;
  }): Promise<SavedLeadRecord> {
    const client = this.getClient();

    const { data, error } = await client
      .from("leads")
      .insert({
        report_id: input.reportId,
        email: input.lead.email,
        company: input.lead.company ?? null,
        job_role: input.lead.jobRole ?? null,
        reported_monthly_ai_spend_usd:
          input.lead.reportedMonthlyAiSpendUsd ?? null,
        email_delivery_status: "pending",
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new DatabasePersistenceError(
        "DB_ERROR",
        "Failed to persist associated lead record."
      );
    }

    return mapLeadRow(data as LeadDbRow);
  }

  async updateLeadEmailStatus(input: {
    leadId: string;
    status: "sent" | "failed";
    messageId?: string;
    errorCode?: string;
    errorMessage?: string;
  }): Promise<void> {
    const client = this.getClient();

    const { error } = await client
      .from("leads")
      .update({
        email_delivery_status: input.status,
        email_message_id: input.messageId ?? null,
        email_error_code: input.errorCode ?? null,
        email_error_message: input.errorMessage
          ? input.errorMessage.slice(0, 500)
          : null,
      })
      .eq("id", input.leadId);

    if (error) {
      // Non-fatal: report & lead remain saved; log sanitized status code only
      console.error("[SpendLens] Failed to update lead email status:", error.code);
    }
  }
}
