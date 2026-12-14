import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST as saveReportRoute } from "@/app/api/reports/route";
import { GeminiClientError, extractWorkloadsFromDescription } from "@/lib/ai";
import {
  InMemoryDailySpendStore,
  RateLimitBackendError,
  SupabaseDailySpendStore,
  SupabaseRateLimitStore,
  checkExtractRateLimit,
  estimateGeminiCallCostUsd,
  getDailySpendStatus,
  reserveGeminiBudget,
  resetDailySpendForTesting,
  resetRateLimiterForTesting,
  setDailySpendStore,
  setRateLimitStore,
} from "@/lib/limits";

const VALID_GEMINI_JSON = JSON.stringify({
  summary: "Support workload",
  assumptions: [],
  warnings: [],
  workloads: [
    {
      name: "Support Bot",
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 50_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 250,
      taskType: "chat",
      qualityRequirement: "good_enough_is_fine",
      repeatedPrefixPercent: null,
      deferrable24hPercent: null,
      notes: null,
      explicitFields: [
        "provider",
        "modelId",
        "monthlyRequests",
        "avgInputTokens",
        "avgOutputTokens",
      ],
      inferredFields: [
        {
          field: "taskType",
          confidence: "high",
          reason: "Support workload.",
        },
        {
          field: "qualityRequirement",
          confidence: "medium",
          reason: "Balanced default.",
        },
      ],
      missingFields: ["repeatedPrefixPercent", "deferrable24hPercent"],
      overallConfidence: "high",
    },
  ],
});

afterEach(async () => {
  setRateLimitStore(null);
  setDailySpendStore(null);
  await resetRateLimiterForTesting();
  await resetDailySpendForTesting();
});

describe("Phase 6 persistent rate limiter & concurrency-safe Gemini budget guard", () => {
  it("executes SupabaseRateLimitStore RPC atomically and enforces HTTP 429 threshold across concurrent callers", async () => {
    // Simulated PostgreSQL consume_rate_limit row lock
    const dbBuckets = new Map<
      string,
      { count: number; expiresAtMs: number }
    >();

    const mockSupabase = {
      rpc: async (fnName: string, params: Record<string, unknown>) => {
        expect(fnName).toBe("consume_rate_limit");
        const key = String(params.p_key);
        const maxReq = Number(params.p_max_requests);
        const windowMs = Number(params.p_window_ms);
        const nowMs = Date.parse(String(params.p_now));

        const existing = dbBuckets.get(key);
        if (!existing || existing.expiresAtMs <= nowMs) {
          const resetAtMs = nowMs + windowMs;
          dbBuckets.set(key, { count: 1, expiresAtMs: resetAtMs });
          return {
            data: [
              {
                allowed: true,
                request_count: 1,
                remaining: maxReq - 1,
                reset_at: new Date(resetAtMs).toISOString(),
                retry_after_seconds: 0,
              },
            ],
            error: null,
          };
        }

        if (existing.count >= maxReq) {
          return {
            data: [
              {
                allowed: false,
                request_count: existing.count,
                remaining: 0,
                reset_at: new Date(existing.expiresAtMs).toISOString(),
                retry_after_seconds: 60,
              },
            ],
            error: null,
          };
        }

        existing.count += 1;
        return {
          data: [
            {
              allowed: true,
              request_count: existing.count,
              remaining: maxReq - existing.count,
              reset_at: new Date(existing.expiresAtMs).toISOString(),
              retry_after_seconds: 0,
            },
          ],
          error: null,
        };
      },
    } as unknown as SupabaseClient;

    setRateLimitStore(new SupabaseRateLimitStore(mockSupabase));

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        checkExtractRateLimit("client-A", {
          maxRequests: 3,
          windowMs: 60_000,
          nowMs: 1_750_000_000_000,
        })
      )
    );

    const allowedCount = results.filter((r) => r.allowed).length;
    const blockedCount = results.filter((r) => !r.allowed).length;
    expect(allowedCount).toBe(3);
    expect(blockedCount).toBe(3);
  });

  it("never exceeds daily cap under concurrent pre-call Gemini budget reservations", async () => {
    const store = new InMemoryDailySpendStore();
    setDailySpendStore(store);

    const day = new Date("2026-12-13T12:00:00Z");
    const capUsd = 0.05;
    const perCallReservation = 0.015;

    // 10 simultaneous reservations requesting $0.015 each against a $0.05 cap
    // Only 3 ($0.045) may succeed; 4th ($0.060) would exceed cap.
    const outcomes = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        reserveGeminiBudget({
          requestId: `req-${idx}`,
          modelId: "gemini-3.5-flash-lite",
          reservedCostUsd: perCallReservation,
          now: day,
          capOverrideUsd: capUsd,
        })
      )
    );

    const allowed = outcomes.filter((o) => o.allowed);
    const rejected = outcomes.filter((o) => !o.allowed);
    expect(allowed).toHaveLength(3);
    expect(rejected).toHaveLength(7);

    const status = await getDailySpendStatus(day, capUsd);
    expect(status.spentUsd).toBe(0.045);
    expect(status.spentUsd).toBeLessThanOrEqual(capUsd);
  });

  it("handles daily UTC rollover independently across dates", async () => {
    const store = new InMemoryDailySpendStore();
    setDailySpendStore(store);

    const day1 = new Date("2026-12-13T23:59:50Z");
    const day2 = new Date("2026-12-14T00:00:05Z");

    const r1 = await reserveGeminiBudget({
      modelId: "gemini-3.5-flash-lite",
      reservedCostUsd: 5.0,
      now: day1,
      capOverrideUsd: 5.0,
    });
    expect(r1.allowed).toBe(true);

    const blockedDay1 = await reserveGeminiBudget({
      modelId: "gemini-3.5-flash-lite",
      reservedCostUsd: 0.01,
      now: day1,
      capOverrideUsd: 5.0,
    });
    expect(blockedDay1.allowed).toBe(false);

    const allowedDay2 = await reserveGeminiBudget({
      modelId: "gemini-3.5-flash-lite",
      reservedCostUsd: 0.25,
      now: day2,
      capOverrideUsd: 5.0,
    });
    expect(allowedDay2.allowed).toBe(true);
    expect(allowedDay2.status.dateUtc).toBe("2026-12-14");
    expect(allowedDay2.status.spentUsd).toBe(0.25);
  });

  it("never records missing Gemini usageMetadata as zero cost and reconciles verified usage accurately", async () => {
    const store = new InMemoryDailySpendStore();
    setDailySpendStore(store);
    const fixedDate = new Date("2026-12-13T15:00:00Z");

    // 1. Missing usageMetadata (inputTokens=0, outputTokens=0, usageMetadataPresent=false)
    const missingUsageResult = await extractWorkloadsFromDescription(
      { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
      {
        bypassConfigCheck: true,
        now: fixedDate,
        generator: {
          generateJson: async () => ({
            text: VALID_GEMINI_JSON,
            model: "gemini-3.5-flash-lite",
            inputTokens: 0,
            outputTokens: 0,
            usageMetadataPresent: false,
          }),
        },
      }
    );

    expect(missingUsageResult.ok).toBe(true);
    if (missingUsageResult.ok) {
      expect(missingUsageResult.meta.estimatedCallCostUsd).toBeGreaterThan(0);
      expect(missingUsageResult.meta.dailySpentUsd).toBeGreaterThan(0);
    }

    // 2. Verified usageMetadata reconciles exact catalog cost (overriding higher reservation)
    await resetDailySpendForTesting();
    const verifiedCost = estimateGeminiCallCostUsd({
      modelId: "gemini-3.5-flash-lite",
      inputTokens: 400,
      outputTokens: 150,
    });

    const verifiedResult = await extractWorkloadsFromDescription(
      { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
      {
        bypassConfigCheck: true,
        now: fixedDate,
        generator: {
          generateJson: async () => ({
            text: VALID_GEMINI_JSON,
            model: "gemini-3.5-flash-lite",
            inputTokens: 400,
            outputTokens: 150,
            usageMetadataPresent: true,
          }),
        },
      }
    );

    expect(verifiedResult.ok).toBe(true);
    if (verifiedResult.ok) {
      expect(verifiedResult.meta.estimatedCallCostUsd).toBe(verifiedCost);
      expect(verifiedResult.meta.dailySpentUsd).toBe(verifiedCost);
    }
  });

  it("releases budget on upstream 429 rate-limit failure but holds conservative cost on timeout", async () => {
    const store = new InMemoryDailySpendStore();
    setDailySpendStore(store);
    const fixedDate = new Date("2026-12-13T16:00:00Z");

    const rateLimitErr = await extractWorkloadsFromDescription(
      { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
      {
        bypassConfigCheck: true,
        now: fixedDate,
        generator: {
          generateJson: async () => {
            throw new GeminiClientError(
              "UPSTREAM_RATE_LIMIT",
              "Rate limited by Gemini"
            );
          },
        },
      }
    );
    expect(rateLimitErr.ok).toBe(false);
    const afterRelease = await getDailySpendStatus(fixedDate, 5.0);
    expect(afterRelease.spentUsd).toBe(0);

    const timeoutErr = await extractWorkloadsFromDescription(
      { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
      {
        bypassConfigCheck: true,
        now: fixedDate,
        generator: {
          generateJson: async () => {
            throw new GeminiClientError("TIMEOUT", "Request timed out");
          },
        },
      }
    );
    expect(timeoutErr.ok).toBe(false);
    const afterTimeout = await getDailySpendStatus(fixedDate, 5.0);
    expect(afterTimeout.spentUsd).toBeGreaterThan(0);
  });

  it("wires SupabaseDailySpendStore reserve and reconcile RPC payloads accurately", async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const mockSupabase = {
      rpc: async (fnName: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn: fnName, params });
        if (fnName === "reserve_gemini_budget") {
          return {
            data: [
              {
                allowed: true,
                committed_usd: params.p_reserved_usd,
                cap_usd: params.p_daily_cap_usd,
                remaining_usd: 4.99,
              },
            ],
            error: null,
          };
        }
        return {
          data: [
            {
              committed_usd: params.p_actual_cost_usd,
              cap_usd: params.p_daily_cap_usd,
              remaining_usd: 4.999,
            },
          ],
          error: null,
        };
      },
    } as unknown as SupabaseClient;

    const store = new SupabaseDailySpendStore(mockSupabase);
    const reserved = await store.reserveBudget({
      requestId: "req-sb-1",
      dateUtc: "2026-12-13",
      modelId: "gemini-3.5-flash-lite",
      reservedUsd: 0.002,
      capUsd: 5.0,
    });
    expect(reserved.allowed).toBe(true);

    const reconciled = await store.reconcileBudget({
      requestId: "req-sb-1",
      status: "reconciled",
      actualCostUsd: 0.0005,
      inputTokens: 500,
      outputTokens: 200,
      capUsd: 5.0,
    });
    expect(reconciled.committedUsd).toBe(0.0005);
    expect(rpcCalls.map((c) => c.fn)).toEqual([
      "reserve_gemini_budget",
      "reconcile_gemini_budget",
    ]);
  });

  it("fails closed with RateLimitBackendError and HTTP 503 when Supabase rate limiter errors", async () => {
    const failingSupabase = {
      rpc: async () => ({
        data: null,
        error: { message: "connection terminated", code: "08006" },
      }),
    } as unknown as SupabaseClient;

    setRateLimitStore(new SupabaseRateLimitStore(failingSupabase));

    await expect(
      checkExtractRateLimit("client-fail-closed")
    ).rejects.toBeInstanceOf(RateLimitBackendError);

    const req = new NextRequest("http://localhost:3000/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await saveReportRoute(req);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("RATE_LIMIT_BACKEND_UNAVAILABLE");
  });
});
