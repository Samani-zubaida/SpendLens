import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/extract/route";
import {
  classifySdkError,
  extractWorkloadsFromDescription,
  setGeminiGeneratorForTesting,
} from "@/lib/ai";
import {
  checkExtractRateLimit,
  getDailySpendStatus,
  recordGeminiSpendUsd,
  resetDailySpendForTesting,
  resetRateLimiterForTesting,
} from "@/lib/limits";

const originalEnv = { ...process.env };

afterEach(async () => {
  setGeminiGeneratorForTesting(null);
  await resetDailySpendForTesting();
  await resetRateLimiterForTesting();
  process.env = { ...originalEnv };
});

const validGeminiJson = JSON.stringify({
  summary: "Single OpenAI workload.",
  assumptions: [],
  warnings: [],
  workloads: [
    {
      name: "API Support",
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
          reason: "Described as support workload.",
        },
        {
          field: "qualityRequirement",
          confidence: "medium",
          reason: "Standard balanced quality implied.",
        },
      ],
      missingFields: ["repeatedPrefixPercent", "deferrable24hPercent"],
      overallConfidence: "high",
    },
  ],
});

describe("Rate limiting, $5/day spend limit, and POST /api/ai/extract", () => {
  it("enforces sliding-window rate limits per client", async () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 3; i += 1) {
      const check = await checkExtractRateLimit("1.2.3.4", {
        maxRequests: 3,
        windowMs: 60_000,
        nowMs: t0 + i * 1000,
      });
      expect(check.allowed).toBe(true);
    }

    const blocked = await checkExtractRateLimit("1.2.3.4", {
      maxRequests: 3,
      windowMs: 60_000,
      nowMs: t0 + 4000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Different IP stays independent
    const otherIp = await checkExtractRateLimit("5.6.7.8", {
      maxRequests: 3,
      windowMs: 60_000,
      nowMs: t0 + 4000,
    });
    expect(otherIp.allowed).toBe(true);
  });

  it("stops making Gemini calls once the daily $5 spending limit is reached", async () => {
    const fixedDate = new Date("2026-12-13T12:00:00Z");
    let callCount = 0;

    const generator = {
      generateJson: async () => {
        callCount += 1;
        return {
          text: validGeminiJson,
          model: "gemini-3.5-flash-lite",
          inputTokens: 1_000,
          outputTokens: 500,
        };
      },
    };

    // Seed $4.999 of spend today (cap is $5.00; preflight reserved cost > $0.001)
    await recordGeminiSpendUsd(4.999, fixedDate, 5.0);
    const statusBefore = await getDailySpendStatus(fixedDate, 5.0);
    expect(statusBefore.remainingUsd).toBe(0.001);

    const blockedResult = await extractWorkloadsFromDescription(
      { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
      { generator, bypassConfigCheck: true, now: fixedDate }
    );

    expect(blockedResult.ok).toBe(false);
    if (!blockedResult.ok) {
      expect(blockedResult.code).toBe("DAILY_SPEND_LIMIT_REACHED");
      expect(blockedResult.status).toBe(429);
    }
    expect(callCount).toBe(0);
  });

  it("returns 200 for valid POST /api/ai/extract and 429 when route rate limit is exceeded", async () => {
    process.env.AI_EXTRACT_RATE_LIMIT_MAX = "2";
    process.env.AI_EXTRACT_RATE_LIMIT_WINDOW_MS = "60000";
    process.env.GEMINI_API_KEY = "test-placeholder-only";

    setGeminiGeneratorForTesting({
      generateJson: async () => ({
        text: validGeminiJson,
        model: "gemini-3.5-flash-lite",
        inputTokens: 500,
        outputTokens: 200,
      }),
    });

    const buildRequest = (body: unknown) =>
      new NextRequest("http://localhost:3000/api/ai/extract", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.9",
        },
        body: JSON.stringify(body),
      });

    const res1 = await POST(
      buildRequest({
        description: "We run 50,000 support requests monthly on GPT-6.2 Sol.",
      })
    );
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.data.workloads[0].modelId).toBe("gpt-6.2-sol");

    // Second request: validation failure (too short) still consumes rate limit
    const res2 = await POST(buildRequest({ description: "short" }));
    expect(res2.status).toBe(400);

    // Third request within window: blocked with 429
    const res3 = await POST(
      buildRequest({
        description: "We run 50,000 support requests monthly on GPT-6.2 Sol.",
      })
    );
    expect(res3.status).toBe(429);
    expect(res3.headers.get("Retry-After")).not.toBeNull();
    expect(res3.headers.get("X-Request-Id")).not.toBeNull();
  });

  it("propagates requestId and distinct upstream error status via POST /api/ai/extract", async () => {
    process.env.GEMINI_API_KEY = "test-placeholder-only";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      setGeminiGeneratorForTesting({
        generateJson: async () => {
          throw classifySdkError({
            status: 503,
            message: JSON.stringify({
              error: {
                code: 503,
                status: "UNAVAILABLE",
                message: "Service temporarily overloaded",
              },
            }),
          });
        },
      });

      const res = await POST(
        new NextRequest("http://localhost:3000/api/ai/extract", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.10",
          },
          body: JSON.stringify({
            description: "We run 50,000 support requests monthly on GPT-6.2 Sol.",
          }),
        })
      );

      expect(res.status).toBe(503);
      const headerReqId = res.headers.get("X-Request-Id");
      expect(headerReqId).toBeTruthy();

      const json = (await res.json()) as {
        ok: boolean;
        code: string;
        message: string;
        requestId: string;
      };
      expect(json.ok).toBe(false);
      expect(json.code).toBe("UPSTREAM_UNAVAILABLE");
      expect(json.requestId).toBe(headerReqId);
      expect(json.message).not.toContain("test-placeholder-only");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
