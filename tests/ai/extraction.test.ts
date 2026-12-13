import { afterEach, describe, expect, it } from "vitest";
import {
  GeminiClientError,
  extractWorkloadsFromDescription,
  type GeminiContentGenerator,
} from "@/lib/ai";
import {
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
          taskType: "chat_support",
          qualityRequirement: "economical",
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
      taskType: "coding",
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
      taskType: "coding",
      qualityRequirement: "high",
    });
    expect(invalidCombo.success).toBe(false);

    const invalidPercent = ExtractedWorkloadSchema.safeParse({
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 1000,
      avgInputTokens: 500,
      avgOutputTokens: 100,
      taskType: "coding",
      qualityRequirement: "balanced",
      deferrable24hPercent: 125,
    });
    expect(invalidPercent.success).toBe(false);

    const negativeTokens = ExtractedWorkloadSchema.safeParse({
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 1000,
      avgInputTokens: -200,
      avgOutputTokens: 100,
      taskType: "coding",
      qualityRequirement: "balanced",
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
});
