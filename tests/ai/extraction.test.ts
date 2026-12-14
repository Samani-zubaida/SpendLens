import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GeminiClientError,
  classifySdkError,
  extractWorkloadsFromDescription,
  sanitizeDiagnosticMessage,
  type GeminiContentGenerator,
} from "@/lib/ai";
import {
  getDailySpendStatus,
  resetDailySpendForTesting,
  resetRateLimiterForTesting,
} from "@/lib/limits";
import {
  ExtractedWorkloadSchema,
  NaturalLanguageExtractionResultSchema,
} from "@/lib/schemas";

afterEach(async () => {
  await resetDailySpendForTesting();
  await resetRateLimiterForTesting();
});

function createMockGenerator(
  impl: GeminiContentGenerator["generateJson"]
): GeminiContentGenerator {
  return { generateJson: impl };
}

describe("Gemini natural-language workload extraction", () => {
  it("extracts and validates a valid natural-language description with explicit and inferred fields", async () => {
    const validPayload = {
      summary: "Customer support workload on GPT-6.2 Sol with 30% batchable traffic.",
      assumptions: ["Mapped 'GPT-6 Sol' to catalog ID 'gpt-6.2-sol'."],
      warnings: [],
      workloads: [
        {
          name: "Customer Support",
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 100_000,
          avgInputTokens: 2_000,
          avgOutputTokens: 500,
          taskType: "chat",
          qualityRequirement: "cheapest_that_works",
          repeatedPrefixPercent: null,
          deferrable24hPercent: 30,
          notes: null,
          explicitFields: [
            "monthlyRequests",
            "avgInputTokens",
            "avgOutputTokens",
            "deferrable24hPercent",
          ],
          inferredFields: [
            {
              field: "provider",
              confidence: "high",
              reason: "GPT-6 Sol is an OpenAI model.",
            },
            {
              field: "modelId",
              confidence: "high",
              reason: "Mapped 'GPT-6 Sol' to 'gpt-6.2-sol'.",
            },
            {
              field: "taskType",
              confidence: "high",
              reason: "User specified customer support requests.",
            },
            {
              field: "qualityRequirement",
              confidence: "medium",
              reason: "User described requests as simple support questions.",
            },
          ],
          missingFields: ["repeatedPrefixPercent"],
          overallConfidence: "high",
        },
      ],
    };

    const generator = createMockGenerator(async () => ({
      text: JSON.stringify(validPayload),
      model: "gemini-3.5-flash-lite",
      inputTokens: 600,
      outputTokens: 300,
    }));

    const result = await extractWorkloadsFromDescription(
      {
        description:
          "We use GPT-6 Sol for approximately 100,000 customer support requests per month. Each request uses around 2,000 input tokens and generates 500 output tokens. Most requests are simple support questions, and about 30% can wait until the next day.",
      },
      { generator, bypassConfigCheck: true, now: new Date("2026-12-13T10:00:00Z") }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.workloads).toHaveLength(1);
      const wl = result.data.workloads[0]!;
      expect(wl.provider).toBe("openai");
      expect(wl.modelId).toBe("gpt-6.2-sol");
      expect(wl.repeatedPrefixPercent).toBeNull();
      expect(wl.missingFields).toEqual(["repeatedPrefixPercent"]);
      expect(wl.inferredFields).toHaveLength(4);
      expect(result.meta.dailySpentUsd).toBeGreaterThan(0);
    }
  });

  it("supports missing numeric fields as null without inventing numbers", () => {
    const parsed = ExtractedWorkloadSchema.safeParse({
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
      monthlyRequests: null,
      avgInputTokens: null,
      avgOutputTokens: null,
      taskType: "code_generation",
      qualityRequirement: null,
      repeatedPrefixPercent: null,
      deferrable24hPercent: null,
      explicitFields: ["provider", "modelId", "taskType"],
      inferredFields: [],
      missingFields: [
        "monthlyRequests",
        "avgInputTokens",
        "avgOutputTokens",
        "qualityRequirement",
        "repeatedPrefixPercent",
        "deferrable24hPercent",
      ],
      overallConfidence: "low",
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects invalid provider/model combinations, invalid percentages, negative tokens, and extra fields", () => {
    const invalidCombo = ExtractedWorkloadSchema.safeParse({
      provider: "openai",
      modelId: "claude-opus-5-5",
      monthlyRequests: 1000,
      avgInputTokens: 500,
      avgOutputTokens: 100,
      taskType: "code_generation",
      qualityRequirement: "must_stay_frontier",
    });
    expect(invalidCombo.success).toBe(false);

    const invalidPercent = ExtractedWorkloadSchema.safeParse({
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 1000,
      avgInputTokens: 500,
      avgOutputTokens: 100,
      taskType: "code_generation",
      qualityRequirement: "good_enough_is_fine",
      deferrable24hPercent: 125,
    });
    expect(invalidPercent.success).toBe(false);

    const negativeTokens = ExtractedWorkloadSchema.safeParse({
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 1000,
      avgInputTokens: -200,
      avgOutputTokens: 100,
      taskType: "code_generation",
      qualityRequirement: "good_enough_is_fine",
    });
    expect(negativeTokens.success).toBe(false);

    const extraCostField = NaturalLanguageExtractionResultSchema.safeParse({
      estimatedMonthlyCostUsd: 999,
      workloads: [
        {
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 1000,
          avgInputTokens: 500,
          avgOutputTokens: 100,
          taskType: "coding",
          qualityRequirement: "balanced",
        },
      ],
    });
    expect(extraCostField.success).toBe(false);
  });

  it("handles malformed JSON from Gemini cleanly without crashing", async () => {
    const generator = createMockGenerator(async () => ({
      text: "{ this is not valid json",
      model: "gemini-3.5-flash-lite",
      inputTokens: 400,
      outputTokens: 100,
    }));

    const result = await extractWorkloadsFromDescription(
      { description: "We use GPT-6 Sol for 50k requests a month." },
      { generator, bypassConfigCheck: true }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("INVALID_AI_OUTPUT");
      expect(result.status).toBe(502);
    }
  });

  it("handles Gemini API timeouts, rate limits, and upstream failures safely without leaking secrets", async () => {
    const timeoutGen = createMockGenerator(async () => {
      throw new GeminiClientError("TIMEOUT", "Request timed out.");
    });
    const timeoutRes = await extractWorkloadsFromDescription(
      { description: "We use GPT-6 Sol for 50k requests a month." },
      { generator: timeoutGen, bypassConfigCheck: true }
    );
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.code).toBe("TIMEOUT");
      expect(timeoutRes.status).toBe(504);
    }

    const rateLimitGen = createMockGenerator(async () => {
      throw new GeminiClientError("UPSTREAM_RATE_LIMIT", "Upstream quota hit.");
    });
    const rateRes = await extractWorkloadsFromDescription(
      { description: "We use GPT-6 Sol for 50k requests a month." },
      { generator: rateLimitGen, bypassConfigCheck: true }
    );
    expect(rateRes.ok).toBe(false);
    if (!rateRes.ok) {
      expect(rateRes.code).toBe("UPSTREAM_RATE_LIMIT");
      expect(rateRes.status).toBe(503);
    }

    const unexpectedGen = createMockGenerator(async () => {
      throw new Error("internal secret stack trace");
    });
    const errRes = await extractWorkloadsFromDescription(
      { description: "We use GPT-6 Sol for 50k requests a month." },
      { generator: unexpectedGen, bypassConfigCheck: true }
    );
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.code).toBe("UPSTREAM_ERROR");
      expect(errRes.message).not.toContain("secret");
      expect(errRes.message).not.toContain("stack");
    }
  });

  it("classifies Gemini auth, model, bad-request, unavailable, and timeout errors without hiding behind a generic 502", async () => {
    const authErr = classifySdkError({
      status: 403,
      message: JSON.stringify({
        error: {
          code: 403,
          status: "PERMISSION_DENIED",
          message: "API key not valid for key=AIzaSyDummySecretValue123456",
        },
      }),
    });
    expect(authErr.code).toBe("AI_AUTH_ERROR");
    expect(authErr.diagnostics.category).toBe("gemini_auth_error");
    expect(authErr.diagnostics.providerStatus).toBe(403);
    expect(authErr.diagnostics.sanitizedDetail).not.toContain("AIzaSyDummySecretValue123456");

    const modelErr = classifySdkError({
      status: 404,
      message: JSON.stringify({
        error: {
          code: 404,
          status: "NOT_FOUND",
          message: "models/unknown-model is not found for API version v1beta",
        },
      }),
    });
    expect(modelErr.code).toBe("UNSUPPORTED_MODEL");
    expect(modelErr.diagnostics.category).toBe("gemini_unsupported_model");
    expect(modelErr.diagnostics.providerStatus).toBe(404);

    const badReqErr = classifySdkError({
      status: 400,
      message: JSON.stringify({
        error: {
          code: 400,
          status: "INVALID_ARGUMENT",
          message: "Invalid JSON schema constraint",
        },
      }),
    });
    expect(badReqErr.code).toBe("UPSTREAM_BAD_REQUEST");
    expect(badReqErr.diagnostics.category).toBe("gemini_bad_request");

    const unavailableErr = classifySdkError({
      status: 503,
      message: JSON.stringify({
        error: {
          code: 503,
          status: "UNAVAILABLE",
          message: "This model is currently experiencing high demand.",
        },
      }),
    });
    expect(unavailableErr.code).toBe("UPSTREAM_UNAVAILABLE");
    expect(unavailableErr.diagnostics.category).toBe("gemini_upstream_unavailable");
    expect(unavailableErr.diagnostics.providerStatus).toBe(503);

    const timeoutErr = classifySdkError(new DOMException("Timed out", "TimeoutError"));
    expect(timeoutErr.code).toBe("TIMEOUT");
    expect(timeoutErr.diagnostics.category).toBe("gemini_timeout");

    expect(
      sanitizeDiagnosticMessage("GET https://example.com?key=AIzaFake1234567890&x=1")
    ).not.toContain("AIzaFake1234567890");
  });

  it("logs structured diagnostics with errorCategory, providerStatus, and requestId and maps 503 unavailable cleanly", async () => {
    const fixedDate = new Date("2026-12-14T21:04:31Z");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const unavailableGen = createMockGenerator(async () => {
        throw classifySdkError({
          status: 503,
          message: JSON.stringify({
            error: {
              code: 503,
              status: "UNAVAILABLE",
              message: "The model is overloaded. Please try again later.",
            },
          }),
        });
      });

      const res = await extractWorkloadsFromDescription(
        { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
        {
          requestId: "req-diag-503",
          generator: unavailableGen,
          bypassConfigCheck: true,
          now: fixedDate,
        }
      );

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("UPSTREAM_UNAVAILABLE");
        expect(res.status).toBe(503);
        expect(res.requestId).toBe("req-diag-503");
        expect(res.message).toContain("temporarily busy or unavailable");
      }

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const loggedJson = JSON.parse(String(errorSpy.mock.calls[0]?.[1])) as Record<
        string,
        unknown
      >;
      expect(loggedJson.requestId).toBe("req-diag-503");
      expect(loggedJson.errorCategory).toBe("gemini_upstream_unavailable");
      expect(loggedJson.providerStatus).toBe(503);
      expect(loggedJson.providerCode).toBe("UNAVAILABLE");

      // Auth failure releases pre-flight budget rather than consuming the $5 daily cap
      await resetDailySpendForTesting();
      const authGen = createMockGenerator(async () => {
        throw classifySdkError({
          status: 401,
          message: "API key not valid",
        });
      });
      const authRes = await extractWorkloadsFromDescription(
        { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
        {
          requestId: "req-diag-401",
          generator: authGen,
          bypassConfigCheck: true,
          now: fixedDate,
        }
      );
      expect(authRes.ok).toBe(false);
      if (!authRes.ok) {
        expect(authRes.code).toBe("AI_AUTH_ERROR");
        expect(authRes.status).toBe(503);
      }
      const statusAfterAuth = await getDailySpendStatus(fixedDate, 5.0);
      expect(statusAfterAuth.spentUsd).toBe(0);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("handles empty or safety-blocked Gemini responses with diagnostic metadata", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const blockedGen = createMockGenerator(async () => ({
        text: "",
        model: "gemini-3.5-flash-lite",
        inputTokens: 150,
        outputTokens: 0,
        usageMetadataPresent: true,
        responseId: "resp-blocked-1",
        blockReason: "SAFETY",
      }));

      const res = await extractWorkloadsFromDescription(
        { description: "We run 50,000 support requests monthly on GPT-6.2 Sol." },
        { requestId: "req-blocked-1", generator: blockedGen, bypassConfigCheck: true }
      );

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("INVALID_AI_OUTPUT");
        expect(res.status).toBe(502);
        expect(res.message).toContain("filtering");
      }

      const loggedJson = JSON.parse(String(errorSpy.mock.calls[0]?.[1])) as Record<
        string,
        unknown
      >;
      expect(loggedJson.errorCategory).toBe("gemini_blocked_response");
      expect(loggedJson.responseId).toBe("resp-blocked-1");
      expect(loggedJson.blockReason).toBe("SAFETY");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
