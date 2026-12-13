import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST as saveReportRoute } from "@/app/api/reports/route";
import { createDefaultEngineOptions } from "@/components/calculator/storage";
import {
  SupabaseReportsRepository,
  getServerSupabaseClient,
  getSupabaseEnvStatus,
  resetServerSupabaseClientForTesting,
  verifySupabaseConnection,
  type ReportsRepository,
  type SavedLeadRecord,
  type SavedReportRecord,
} from "@/lib/db";
import { setEmailTransportForTesting } from "@/lib/email";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import { resetRateLimiterForTesting } from "@/lib/limits";
import {
  saveAndEmailReport,
  setReportsRepositoryForTesting,
} from "@/lib/reports";

const originalEnv = { ...process.env };

const SAMPLE_WORKLOAD = {
  id: "wl-1",
  name: "Enterprise Support",
  provider: "openai" as const,
  modelId: "gpt-6.2-sol",
  monthlyRequests: 100_000,
  avgInputTokens: 2_000,
  avgOutputTokens: 500,
  taskType: "chat_support" as const,
  qualityRequirement: "balanced" as const,
  repeatedPrefixPercent: 40,
  deferrable24hPercent: 25,
};

function createMemoryReportsRepository(): {
  repo: ReportsRepository;
  reports: SavedReportRecord[];
  leads: SavedLeadRecord[];
} {
  const reports: SavedReportRecord[] = [];
  const leads: SavedLeadRecord[] = [];

  const repo: ReportsRepository = {
    async findByIdempotencyKey(key) {
      const report = reports.find((r) => r.idempotencyKey === key);
      if (!report) return null;
      const lead = leads.find((l) => l.reportId === report.id) ?? null;
      return { report, lead };
    },
    async createReport(input) {
      if (
        input.idempotencyKey &&
        reports.some((r) => r.idempotencyKey === input.idempotencyKey)
      ) {
        throw new Error("duplicate idempotencyKey");
      }
      const row: SavedReportRecord = {
        id: `rep-${reports.length + 1}`,
        publicId: input.publicId,
        idempotencyKey: input.idempotencyKey ?? null,
        schemaVersion: "1.0",
        title: input.title ?? null,
        workloads: input.workloads,
        optimizationSettings: input.optimizationSettings,
        calculationResults: input.calculationResults,
        createdAt: "2026-12-13T17:15:00.000Z",
      };
      reports.push(row);
      return row;
    },
    async createLead(input) {
      const row: SavedLeadRecord = {
        id: `lead-${leads.length + 1}`,
        reportId: input.reportId,
        email: input.lead.email,
        company: input.lead.company ?? null,
        jobRole: input.lead.jobRole ?? null,
        reportedMonthlyAiSpendUsd:
          input.lead.reportedMonthlyAiSpendUsd ?? null,
        emailDeliveryStatus: "pending",
        emailMessageId: null,
        emailErrorCode: null,
        emailErrorMessage: null,
        createdAt: "2026-12-13T17:15:00.000Z",
      };
      leads.push(row);
      return row;
    },
    async updateLeadEmailStatus(input) {
      const lead = leads.find((l) => l.id === input.leadId);
      if (!lead) return;
      lead.emailDeliveryStatus = input.status;
      lead.emailMessageId = input.messageId ?? null;
      lead.emailErrorCode = input.errorCode ?? null;
      lead.emailErrorMessage = input.errorMessage ?? null;
    },
  };

  return { repo, reports, leads };
}

afterEach(async () => {
  setReportsRepositoryForTesting(null);
  setEmailTransportForTesting(null);
  resetServerSupabaseClientForTesting();
  await resetRateLimiterForTesting();
  process.env = { ...originalEnv };
});

describe("Phase 6 Supabase integration, report saving, lead capture & security", () => {
  it("verifies Supabase server connection cleanly without exposing secrets", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_super_hidden_value";

    const status = getSupabaseEnvStatus();
    expect(status.configured).toBe(true);
    expect(status.missingKeys).toEqual([]);
    expect(JSON.stringify(status)).not.toContain("sb_secret_super_hidden_value");

    const client = getServerSupabaseClient();
    expect(client).toBeDefined();

    const healthOk = await verifySupabaseConnection({
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    expect(healthOk).toEqual({ ok: true, statusCode: 200 });

    const healthFail = await verifySupabaseConnection({
      fetchImpl: async () => new Response("unauthorized", { status: 401 }),
    });
    expect(healthFail.ok).toBe(false);
    if (!healthFail.ok) {
      expect(healthFail.message).not.toContain("sb_secret_super_hidden_value");
    }
  });

  it("blocks browser execution of server-only Supabase helpers and avoids secrets in client components", () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {};
    try {
      expect(() => getSupabaseEnvStatus()).toThrow("server");
      expect(() => getServerSupabaseClient()).toThrow("server");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }

    // Verify client dashboard & calculator components never reference server secret keys
    const uiFiles = [
      "src/components/dashboard/SaveReportCard.tsx",
      "src/components/dashboard/TestReportEmailCard.tsx",
      "src/components/dashboard/ResultsDashboard.tsx",
      "src/components/calculator/WorkloadIntakeWorkspace.tsx",
    ];
    for (const relPath of uiFiles) {
      const content = fs.readFileSync(
        path.join(process.cwd(), relPath),
        "utf8"
      );
      expect(content).not.toContain("SUPABASE_SECRET_KEY");
      expect(content).not.toContain("RESEND_API_KEY");
      expect(content).not.toContain("GEMINI_API_KEY");
    }
  });

  it("persists report and lead through SupabaseReportsRepository with proper column mapping", async () => {
    const insertedTables: string[] = [];
    const mockClient = {
      from(table: string) {
        insertedTables.push(table);
        return {
          insert(payload: Record<string, unknown>) {
            return {
              select() {
                return {
                  async single() {
                    if (table === "reports") {
                      return {
                        data: {
                          id: "uuid-rep-1",
                          public_id: payload.public_id,
                          idempotency_key: payload.idempotency_key,
                          schema_version: payload.schema_version,
                          title: payload.title,
                          workloads: payload.workloads,
                          optimization_settings: payload.optimization_settings,
                          calculation_results: payload.calculation_results,
                          created_at: "2026-12-13T17:20:00Z",
                        },
                        error: null,
                      };
                    }
                    return {
                      data: {
                        id: "uuid-lead-1",
                        report_id: payload.report_id,
                        email: payload.email,
                        company: payload.company,
                        job_role: payload.job_role,
                        reported_monthly_ai_spend_usd:
                          payload.reported_monthly_ai_spend_usd,
                        email_delivery_status: payload.email_delivery_status,
                        email_message_id: null,
                        email_error_code: null,
                        email_error_message: null,
                        created_at: "2026-12-13T17:20:00Z",
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      },
    } as unknown as SupabaseClient;

    const repo = new SupabaseReportsRepository(mockClient);
    const options = createDefaultEngineOptions("2026-12-13");
    const calc = calculateOptimizedPortfolio({
      workloads: [SAMPLE_WORKLOAD],
      options,
    });

    const report = await repo.createReport({
      publicId: "pub_test_12345678",
      idempotencyKey: "idem_12345678",
      workloads: [SAMPLE_WORKLOAD],
      optimizationSettings: options,
      calculationResults: calc,
    });
    const lead = await repo.createLead({
      reportId: report.id,
      lead: {
        email: "founder@example.com",
        company: "Meterline",
        jobRole: "CTO",
        reportedMonthlyAiSpendUsd: 2500,
      },
    });

    expect(insertedTables).toEqual(["reports", "leads"]);
    expect(lead.reportId).toBe(report.id);
    expect(lead.email).toBe("founder@example.com");
  });

  it("ignores tampered client calculations, recalculates deterministically, strips PII from report data, and emails via Resend", async () => {
    const { repo, reports, leads } = createMemoryReportsRepository();
    const options = createDefaultEngineOptions("2026-12-13");
    const expectedEngineResult = calculateOptimizedPortfolio({
      workloads: [SAMPLE_WORKLOAD],
      options,
    });

    const outcome = await saveAndEmailReport(
      {
        workloads: [SAMPLE_WORKLOAD],
        options,
        idempotencyKey: "submit_key_001",
        // Malicious tampered client totals must be ignored
        totalCurrentMonthlySpend: 999_999,
        totalMonthlySavings: 888_888,
        lead: {
          email: "OWNER@EXAMPLE.COM",
          company: "Test Corp",
          jobRole: "Staff Engineer",
          reportedMonthlyAiSpendUsd: 1500,
        },
      },
      {
        repository: repo,
        publicIdGenerator: () => "pub_abc_12345678",
        sendEmailFn: async (input) => ({
          ok: true,
          status: "sent",
          messageId: "msg_resend_01",
          from: "SpendLens <onboarding@resend.dev>",
          recipientEmail: input.recipientEmail,
          isSandboxTestSender: true,
        }),
      }
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.httpStatus).toBe(201);
    expect(outcome.deduplicated).toBe(false);
    expect(outcome.reportSaved).toBe(true);
    expect(outcome.leadSaved).toBe(true);
    expect(outcome.email).toEqual({
      status: "sent",
      messageId: "msg_resend_01",
      isSandboxTestSender: true,
    });

    // Server recalculated totals match deterministic engine, NOT tampered client input
    expect(outcome.report.calculationResults.totalCurrentMonthlySpend).toBe(
      expectedEngineResult.totalCurrentMonthlySpend
    );
    expect(outcome.report.calculationResults.totalMonthlySavings).toBe(
      expectedEngineResult.totalMonthlySavings
    );

    // Report payload contains zero lead PII
    const reportSerialized = JSON.stringify(outcome.report);
    expect(reportSerialized).not.toContain("owner@example.com");
    expect(reportSerialized).not.toContain("Test Corp");
    expect(reportSerialized).not.toContain("Staff Engineer");

    // Lead linked cleanly to report & normalized to lowercase
    expect(reports).toHaveLength(1);
    expect(leads).toHaveLength(1);
    expect(leads[0]?.reportId).toBe(reports[0]?.id);
    expect(leads[0]?.email).toBe("owner@example.com");
    expect(leads[0]?.emailDeliveryStatus).toBe("sent");
    expect(leads[0]?.emailMessageId).toBe("msg_resend_01");
  });

  it("keeps report and lead saved when Resend returns 403 recipient restriction", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "SpendLens <onboarding@resend.dev>";

    const { repo, reports, leads } = createMemoryReportsRepository();
    const options = createDefaultEngineOptions("2026-12-13");

    setEmailTransportForTesting({
      async send() {
        return {
          data: null,
          error: {
            name: "validation_error",
            statusCode: 403,
            message:
              "You can only send testing emails to your own email address.",
          },
        };
      },
    });

    setReportsRepositoryForTesting(repo);

    const req = new NextRequest("http://localhost:3000/api/reports", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.22",
      },
      body: JSON.stringify({
        workloads: [SAMPLE_WORKLOAD],
        options,
        idempotencyKey: "submit_key_403_test",
        lead: {
          email: "arbitrary-recipient@example.com",
        },
      }),
    });

    const response = await saveReportRoute(req);
    expect(response.status).toBe(201);

    const body = (await response.json()) as {
      ok: boolean;
      reportSaved: boolean;
      leadSaved: boolean;
      email: { status: string; code: string; message: string };
    };
    expect(body.ok).toBe(true);
    expect(body.reportSaved).toBe(true);
    expect(body.leadSaved).toBe(true);
    expect(body.email.status).toBe("failed");
    expect(body.email.code).toBe("RECIPIENT_RESTRICTED");

    // Both report and lead stayed in database!
    expect(reports).toHaveLength(1);
    expect(leads).toHaveLength(1);
    expect(leads[0]?.emailDeliveryStatus).toBe("failed");
    expect(leads[0]?.emailErrorCode).toBe("RECIPIENT_RESTRICTED");
  });

  it("prevents duplicate submissions via idempotencyKey without re-saving or re-emailing", async () => {
    const { repo, reports, leads } = createMemoryReportsRepository();
    const options = createDefaultEngineOptions("2026-12-13");
    let emailSendCount = 0;

    const sendEmailFn = async () => {
      emailSendCount += 1;
      return {
        ok: true as const,
        status: "sent" as const,
        messageId: "msg_dedup_1",
        from: "SpendLens <onboarding@resend.dev>",
        recipientEmail: "owner@example.com",
        isSandboxTestSender: true,
      };
    };

    const payload = {
      workloads: [SAMPLE_WORKLOAD],
      options,
      idempotencyKey: "idem_same_submission_1",
      lead: { email: "owner@example.com" },
    };

    const first = await saveAndEmailReport(payload, {
      repository: repo,
      sendEmailFn,
    });
    const second = await saveAndEmailReport(payload, {
      repository: repo,
      sendEmailFn,
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.httpStatus).toBe(201);
      expect(first.deduplicated).toBe(false);
      expect(second.httpStatus).toBe(200);
      expect(second.deduplicated).toBe(true);
      expect(second.report.publicId).toBe(first.report.publicId);
    }

    expect(reports).toHaveLength(1);
    expect(leads).toHaveLength(1);
    expect(emailSendCount).toBe(1);
  });

  it("rejects honeypot spam, invalid payloads, oversized payloads, and enforces HTTP 429 rate limiting on POST /api/reports", async () => {
    process.env.REPORT_SAVE_RATE_LIMIT_MAX = "3";
    process.env.REPORT_SAVE_RATE_LIMIT_WINDOW_MS = "60000";
    const options = createDefaultEngineOptions("2026-12-13");

    const buildReq = (body: unknown, contentLength?: number) =>
      new NextRequest("http://localhost:3000/api/reports", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.77",
          ...(contentLength !== undefined
            ? { "content-length": String(contentLength) }
            : {}),
        },
        body: JSON.stringify(body),
      });

    // 1. Honeypot spam rejection (HTTP 400)
    const spamRes = await saveReportRoute(
      buildReq({
        workloads: [SAMPLE_WORKLOAD],
        options,
        website: "https://spam.example",
        lead: { email: "bot@example.com" },
      })
    );
    expect(spamRes.status).toBe(400);
    const spamJson = (await spamRes.json()) as { code: string };
    expect(spamJson.code).toBe("SPAM_DETECTED");

    // 2. Invalid email validation (HTTP 400)
    const invalidRes = await saveReportRoute(
      buildReq({
        workloads: [SAMPLE_WORKLOAD],
        options,
        lead: { email: "not-an-email" },
      })
    );
    expect(invalidRes.status).toBe(400);

    // 3. Valid request reaches handler (Supabase unconfigured -> 503 safely)
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    const unconfiguredRes = await saveReportRoute(
      buildReq({
        workloads: [SAMPLE_WORKLOAD],
        options,
        lead: { email: "owner@example.com" },
      })
    );
    expect(unconfiguredRes.status).toBe(503);

    // 4. 4th request exceeds limit -> HTTP 429
    const limitedRes = await saveReportRoute(
      buildReq({
        workloads: [SAMPLE_WORKLOAD],
        options,
        lead: { email: "owner@example.com" },
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get("Retry-After")).not.toBeNull();

    // 5. Oversized payload rejected before JSON parsing -> HTTP 413
    const oversizedRes = await saveReportRoute(
      buildReq({ test: "ok" }, 512 * 1024)
    );
    expect(oversizedRes.status).toBe(413);
  });
});
