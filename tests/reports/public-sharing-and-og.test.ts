import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { createDefaultEngineOptions } from "@/components/calculator/storage";
import { resolveShareableReportUrl } from "@/components/report/ShareReportActions";
import {
  DatabasePersistenceError,
  SupabaseReportsRepository,
  type PublicReportRecord,
  type ReportsRepository,
} from "@/lib/db";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import {
  buildPublicReportMetadata,
  buildPublicReportOgModel,
  checkPublicReportExists,
  decidePublicReportProxyAction,
  executePublicReportProxy,
  getConfiguredAppOrigin,
  getPublicReportByPublicId,
  isValidPublicReportId,
  sanitizePublicReportRecord,
  saveAndEmailReport,
} from "@/lib/reports";

const originalEnv = { ...process.env };

const SAMPLE_WORKLOAD = {
  id: "internal-wl-uuid-999",
  name: "Customer Support Triage",
  provider: "openai" as const,
  modelId: "gpt-6.2-sol",
  monthlyRequests: 100_000,
  avgInputTokens: 2_000,
  avgOutputTokens: 500,
  taskType: "chat" as const,
  qualityRequirement: "good_enough_is_fine" as const,
  repeatedPrefixPercent: 40,
  deferrable24hPercent: 25,
  notes: "CONFIDENTIAL INTERNAL NOTE: contact alice@secret-corp.example",
};

function makePublicRecord(
  overrides?: Partial<PublicReportRecord>
): PublicReportRecord {
  const options = createDefaultEngineOptions("2026-12-13");
  const calc = calculateOptimizedPortfolio({
    title: "Q4 LLM Optimization Snapshot",
    workloads: [SAMPLE_WORKLOAD],
    options,
  });

  return {
    publicId: "AbCdEf123456_xyz",
    schemaVersion: "1.0",
    title: "Q4 LLM Optimization Snapshot",
    workloads: [SAMPLE_WORKLOAD],
    calculationResults: calc,
    createdAt: "2026-12-13T18:00:00.000Z",
    ...overrides,
  };
}

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("Phase 7 public report retrieval, privacy, Open Graph, and sharing", () => {
  it("validates publicId formats strictly and rejects malformed IDs without hitting DB", async () => {
    expect(isValidPublicReportId("AbCdEf123456_xyz")).toBe(true);
    expect(isValidPublicReportId("short")).toBe(false);
    expect(isValidPublicReportId("../etc/passwd")).toBe(false);
    expect(isValidPublicReportId("has spaces inside")).toBe(false);

    let dbCalled = false;
    const repo: ReportsRepository = {
      async findByIdempotencyKey() {
        return null;
      },
      async findByPublicId() {
        dbCalled = true;
        return null;
      },
      async createReport() {
        throw new Error("unused");
      },
      async createLead() {
        throw new Error("unused");
      },
      async updateLeadEmailStatus() {},
    };

    const invalidOutcome = await getPublicReportByPublicId("../bad-id", {
      repository: repo,
    });
    expect(invalidOutcome).toEqual({ status: "not_found" });
    expect(dbCalled).toBe(false);

    const missingOutcome = await getPublicReportByPublicId(
      "MissingReportId_1234",
      { repository: repo }
    );
    expect(missingOutcome).toEqual({ status: "not_found" });
    expect(dbCalled).toBe(true);
  });

  it("queries only non-PII public columns in SupabaseReportsRepository.findByPublicId", async () => {
    let selectedColumns = "";
    const record = makePublicRecord();

    const mockSupabase = {
      from(table: string) {
        expect(table).toBe("reports");
        return {
          select(columns: string) {
            selectedColumns = columns;
            return {
              eq(col: string, val: string) {
                expect(col).toBe("public_id");
                expect(val).toBe(record.publicId);
                return {
                  async maybeSingle() {
                    return {
                      data: {
                        public_id: record.publicId,
                        schema_version: record.schemaVersion,
                        title: record.title,
                        workloads: record.workloads,
                        calculation_results: record.calculationResults,
                        created_at: record.createdAt,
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

    const repo = new SupabaseReportsRepository(mockSupabase);
    const loaded = await repo.findByPublicId(record.publicId);

    expect(loaded).not.toBeNull();
    expect(selectedColumns).not.toContain("*");
    expect(selectedColumns).not.toContain("idempotency_key");
    expect(selectedColumns).not.toContain("leads");
    expect(selectedColumns).toBe(
      "public_id, schema_version, title, workloads, calculation_results, created_at"
    );
  });

  it("excludes lead PII, internal database keys, and freeform workload notes from public output", async () => {
    const record = makePublicRecord();
    const sanitized = sanitizePublicReportRecord(record);
    const serialized = JSON.stringify(sanitized);

    expect(sanitized.publicId).toBe(record.publicId);
    expect(sanitized.title).toBe("Q4 LLM Optimization Snapshot");
    expect(sanitized.workloadCount).toBe(1);
    expect(sanitized.workloads[0]?.workloadKey).toBe("wl-1");
    expect(serialized).not.toContain("CONFIDENTIAL INTERNAL NOTE");
    expect(serialized).not.toContain("alice@secret-corp.example");
    expect(serialized).not.toContain("internal-wl-uuid-999");
    expect(serialized).not.toContain("idempotencyKey");
  });

  it("handles Supabase unavailability gracefully without leaking credentials", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;

    const unconfiguredOutcome = await getPublicReportByPublicId(
      "AbCdEf123456_xyz"
    );
    expect(unconfiguredOutcome.status).toBe("error");
    if (unconfiguredOutcome.status === "error") {
      expect(unconfiguredOutcome.message).toContain("temporarily unavailable");
    }

    const failingRepo: ReportsRepository = {
      async findByIdempotencyKey() {
        return null;
      },
      async findByPublicId() {
        throw new DatabasePersistenceError("DB_ERROR", "pg internal secret");
      },
      async createReport() {
        throw new Error("unused");
      },
      async createLead() {
        throw new Error("unused");
      },
      async updateLeadEmailStatus() {},
    };

    const dbErrOutcome = await getPublicReportByPublicId("AbCdEf123456_xyz", {
      repository: failingRepo,
    });
    expect(dbErrOutcome.status).toBe("error");
    if (dbErrOutcome.status === "error") {
      expect(dbErrOutcome.message).not.toContain("pg internal secret");
    }
  });

  it("builds dynamic Open Graph & Twitter metadata without hardcoding localhost canonicals", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;

    expect(getConfiguredAppOrigin()).toBeNull();

    const record = makePublicRecord();
    const foundOutcome = {
      status: "found" as const,
      report: sanitizePublicReportRecord(record),
    };

    const localMeta = buildPublicReportMetadata(record.publicId, foundOutcome);
    expect(localMeta.alternates?.canonical).toBeUndefined();
    expect(JSON.stringify(localMeta)).not.toContain("localhost");
    expect(localMeta.openGraph?.images).toEqual([
      expect.objectContaining({
        url: `/report/${record.publicId}/opengraph-image`,
        width: 1200,
        height: 630,
      }),
    ]);

    process.env.NEXT_PUBLIC_APP_URL = "https://spendlens.meterline.dev/";
    const prodMeta = buildPublicReportMetadata(record.publicId, foundOutcome);
    expect(prodMeta.alternates?.canonical).toBe(
      `https://spendlens.meterline.dev/report/${record.publicId}`
    );
    expect(prodMeta.openGraph).toMatchObject({
      type: "website",
      url: `https://spendlens.meterline.dev/report/${record.publicId}`,
    });
    expect(prodMeta.twitter).toMatchObject({
      card: "summary_large_image",
      images: [
        `https://spendlens.meterline.dev/report/${record.publicId}/opengraph-image`,
      ],
    });

    const missingMeta = buildPublicReportMetadata("MissingReportId_1234", {
      status: "not_found",
    });
    expect(missingMeta.robots).toEqual({ index: false, follow: false });
  });

  it("produces clean Open Graph image view models for valid and missing reports", () => {
    const record = makePublicRecord();
    const view = sanitizePublicReportRecord(record);

    const foundOg = buildPublicReportOgModel({
      status: "found",
      report: view,
    });
    expect(foundOg.found).toBe(true);
    expect(foundOg.title).toBe("Q4 LLM Optimization Snapshot");
    expect(foundOg.monthlySavingsLabel).toContain("/mo");
    expect(foundOg.currentSpendLabel).toContain("/mo");
    expect(foundOg.optimizedSpendLabel).toContain("/mo");
    expect(foundOg.savingsPercentageLabel).toContain("%");

    const fallbackOg = buildPublicReportOgModel({ status: "not_found" });
    expect(fallbackOg.found).toBe(false);
    expect(fallbackOg.title).toContain("SpendLens");
  });

  it("preserves public shareable URL access even when Gmail SMTP delivery fails, and resolves dashboard share URLs", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://spendlens.meterline.dev";
    const options = createDefaultEngineOptions("2026-12-13");

    const repo: ReportsRepository = {
      async findByIdempotencyKey() {
        return null;
      },
      async findByPublicId() {
        return null;
      },
      async createReport(input) {
        return {
          id: "rep-internal-id",
          publicId: input.publicId,
          idempotencyKey: input.idempotencyKey ?? null,
          schemaVersion: "1.0",
          title: input.title ?? null,
          workloads: input.workloads,
          optimizationSettings: input.optimizationSettings,
          calculationResults: input.calculationResults,
          createdAt: "2026-12-13T18:05:00.000Z",
        };
      },
      async createLead(input) {
        return {
          id: "lead-internal-id",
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
          createdAt: "2026-12-13T18:05:00.000Z",
        };
      },
      async updateLeadEmailStatus() {},
    };

    const saved = await saveAndEmailReport(
      {
        workloads: [SAMPLE_WORKLOAD],
        options,
        lead: { email: "user@example.com" },
      },
      {
        repository: repo,
        publicIdGenerator: () => "PublicShare_987654",
        sendEmailFn: async () => ({
          ok: false,
          status: "failed",
          code: "EMAIL_DELIVERY_FAILED",
          httpStatus: 502,
          message: "SMTP transport error.",
        }),
      }
    );

    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    expect(saved.reportSaved).toBe(true);
    expect(saved.email.status).toBe("failed");
    expect(saved.report.reportPath).toBe("/report/PublicShare_987654");
    expect(saved.report.reportUrl).toBe(
      "https://spendlens.meterline.dev/report/PublicShare_987654"
    );

    expect(
      resolveShareableReportUrl({
        reportPath: "/report/PublicShare_987654",
        reportUrl: null,
        browserOrigin: "https://preview.spendlens.dev",
      })
    ).toBe("https://preview.spendlens.dev/report/PublicShare_987654");
  });

  it("checks index-only existence and rewrites invalid or nonexistent /report/[publicId] requests with HTTP 404 before streaming", async () => {
    let existsCalls = 0;

    // 1. Invalid ID format skips DB completely and rewrites to /report-not-found with HTTP 404
    const invalidRes = await executePublicReportProxy({
      requestUrl: "https://spendlens.meterline.dev/report/bad",
      pathname: "/report/bad",
      checkExists: async () => {
        existsCalls += 1;
        return { status: "found" };
      },
    });
    expect(existsCalls).toBe(0);
    expect(invalidRes.status).toBe(404);
    expect(invalidRes.headers.get("x-middleware-rewrite")).toBe(
      "https://spendlens.meterline.dev/report-not-found"
    );

    // 2. Valid format that does not exist in Supabase rewrites to /report-not-found with HTTP 404
    const missingRes = await executePublicReportProxy({
      requestUrl: "https://spendlens.meterline.dev/report/MissingReport_1234",
      pathname: "/report/MissingReport_1234",
      checkExists: async () => ({ status: "not_found" }),
    });
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get("x-middleware-rewrite")).toBe(
      "https://spendlens.meterline.dev/report-not-found"
    );

    // 3. Valid existing ID passes through cleanly to /report/[publicId]
    const foundDecision = await decidePublicReportProxyAction(
      "/report/AbCdEf123456_xyz",
      async () => ({ status: "found" })
    );
    expect(foundDecision).toEqual({ action: "next" });

    // 4. DB failure passes through cleanly so page renders service-unavailable UI instead of false 404
    const dbErrorDecision = await decidePublicReportProxyAction(
      "/report/AbCdEf123456_xyz",
      async () => ({ status: "error" })
    );
    expect(dbErrorDecision).toEqual({ action: "next" });

    // 5. checkPublicReportExists selects only public_id
    let queriedCols = "";
    const mockSupabase = {
      from() {
        return {
          select(cols: string) {
            queriedCols = cols;
            return {
              eq() {
                return {
                  limit() {
                    return {
                      async maybeSingle() {
                        return { data: { public_id: "AbCdEf123456_xyz" }, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    } as unknown as SupabaseClient;

    const repo = new SupabaseReportsRepository(mockSupabase);
    const existsOutcome = await checkPublicReportExists("AbCdEf123456_xyz", {
      repository: repo,
    });
    expect(existsOutcome).toEqual({ status: "found" });
    expect(queriedCols).toBe("public_id");
  });
});
