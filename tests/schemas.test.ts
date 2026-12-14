import { describe, expect, it } from "vitest";
import {
  NaturalLanguageExtractionResultSchema,
  PROVIDER_IDS,
  QUALITY_REQUIREMENTS,
  QUALITY_TIER_LABELS,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  WorkloadCollectionSchema,
  WorkloadSchema,
  convertDraftToValidatedWorkload,
} from "@/lib/schemas";

describe("WorkloadSchema and WorkloadCollectionSchema", () => {
  const validWorkload = {
    provider: "openai" as const,
    modelId: "gpt-6.2-sol",
    monthlyRequests: 100_000,
    avgInputTokens: 1_200,
    avgOutputTokens: 350,
    taskType: "chat" as const,
    qualityRequirement: "good_enough_is_fine" as const,
    repeatedPrefixPercent: 40,
    deferrable24hPercent: 25,
  };

  it("accepts a valid workload and applies defaults when optional fields are omitted", () => {
    const parsed = WorkloadSchema.parse({
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
      monthlyRequests: 50_000,
      avgInputTokens: 800,
      avgOutputTokens: 200,
      taskType: "code_generation",
      qualityRequirement: "good_enough_is_fine",
    });

    expect(parsed.repeatedPrefixPercent).toBe(0);
    expect(parsed.deferrable24hPercent).toBe(0);
    expect(parsed.name).toBeUndefined();
    expect(parsed.notes).toBeUndefined();
    expect(parsed.inferredFields).toBeUndefined();
  });

  it("accepts multiple workloads across different providers in a collection", () => {
    const parsed = WorkloadCollectionSchema.parse({
      workloads: [
        validWorkload,
        {
          provider: "together",
          modelId: "Qwen/Qwen4-Max",
          monthlyRequests: 25_000,
          avgInputTokens: 2_500,
          avgOutputTokens: 600,
          taskType: "agentic_multistep",
          qualityRequirement: "must_stay_frontier",
        },
        {
          provider: "deepseek",
          modelId: "deepseek-flash",
          monthlyRequests: 500_000,
          avgInputTokens: 400,
          avgOutputTokens: 100,
          taskType: "classification_extraction",
          qualityRequirement: "cheapest_that_works",
        },
      ],
    });

    expect(parsed.currency).toBe("USD");
    expect(parsed.workloads).toHaveLength(3);
  });

  it("rejects empty workload collections", () => {
    const result = WorkloadCollectionSchema.safeParse({ workloads: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain(
        "At least one workload is required"
      );
    }
  });

  it("rejects negative token counts and zero/negative request volumes", () => {
    const negInput = WorkloadSchema.safeParse({
      ...validWorkload,
      avgInputTokens: -10,
    });
    expect(negInput.success).toBe(false);

    const negOutput = WorkloadSchema.safeParse({
      ...validWorkload,
      avgOutputTokens: -1,
    });
    expect(negOutput.success).toBe(false);

    const zeroRequests = WorkloadSchema.safeParse({
      ...validWorkload,
      monthlyRequests: 0,
    });
    expect(zeroRequests.success).toBe(false);
  });

  it("validates percentage boundaries strictly between 0 and 100", () => {
    expect(
      WorkloadSchema.safeParse({
        ...validWorkload,
        repeatedPrefixPercent: 0,
        deferrable24hPercent: 100,
      }).success
    ).toBe(true);

    expect(
      WorkloadSchema.safeParse({
        ...validWorkload,
        repeatedPrefixPercent: -0.1,
      }).success
    ).toBe(false);

    expect(
      WorkloadSchema.safeParse({
        ...validWorkload,
        repeatedPrefixPercent: 100.1,
      }).success
    ).toBe(false);

    expect(
      WorkloadSchema.safeParse({
        ...validWorkload,
        deferrable24hPercent: -5,
      }).success
    ).toBe(false);

    expect(
      WorkloadSchema.safeParse({
        ...validWorkload,
        deferrable24hPercent: 101,
      }).success
    ).toBe(false);
  });

  it("rejects invalid provider and model combinations with a clear message", () => {
    const mismatched = WorkloadSchema.safeParse({
      ...validWorkload,
      provider: "openai",
      modelId: "claude-opus-5-5",
    });

    expect(mismatched.success).toBe(false);
    if (!mismatched.success) {
      expect(mismatched.error.issues[0]?.message).toContain(
        'Model "claude-opus-5-5" is not available for provider "openai"'
      );
    }

    const unknownModel = WorkloadSchema.safeParse({
      ...validWorkload,
      provider: "google",
      modelId: "non-existent-gemini-model",
    });
    expect(unknownModel.success).toBe(false);
  });
});

describe("NaturalLanguageExtractionResultSchema", () => {
  it("validates extracted workloads with inferred-value metadata and defaults", () => {
    const parsed = NaturalLanguageExtractionResultSchema.parse({
      workloads: [
        {
          name: "Support Ticket Triage",
          provider: "google",
          modelId: "gemini-3.8-flash",
          monthlyRequests: 250_000,
          avgInputTokens: 600,
          avgOutputTokens: 120,
          taskType: "classification_extraction",
          qualityRequirement: "cheapest_that_works",
          inferredFields: [
            {
              field: "avgOutputTokens",
              confidence: "medium",
              reason: "Estimated short JSON label output from ticket triage description.",
            },
          ],
        },
      ],
    });

    expect(parsed.workloads[0]?.inferredFields).toHaveLength(1);
    expect(parsed.assumptions).toEqual([]);
    expect(parsed.warnings).toEqual([]);
  });

  it("rejects inferred field metadata with an empty reason", () => {
    const result = NaturalLanguageExtractionResultSchema.safeParse({
      workloads: [
        {
          provider: "mistral",
          modelId: "mistral-small-2603",
          monthlyRequests: 10_000,
          avgInputTokens: 500,
          avgOutputTokens: 150,
          taskType: "classification_extraction",
          qualityRequirement: "good_enough_is_fine",
          inferredFields: [
            {
              field: "monthlyRequests",
              confidence: "low",
              reason: "   ",
            },
          ],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("supports all 6 canonical task types, 3 quality requirements, 6 providers, legacy normalization, and safe 0% inference logging", () => {
    expect(TASK_TYPES).toEqual([
      "chat",
      "classification_extraction",
      "summarization",
      "code_generation",
      "rag_qa",
      "agentic_multistep",
    ]);
    expect(TASK_TYPE_LABELS.rag_qa).toBe("RAG / Q&A");
    expect(TASK_TYPE_LABELS.agentic_multistep).toBe("Agentic / Multi-step");

    expect(QUALITY_REQUIREMENTS).toEqual([
      "must_stay_frontier",
      "good_enough_is_fine",
      "cheapest_that_works",
    ]);
    expect(QUALITY_TIER_LABELS).toEqual({
      must_stay_frontier: "Must stay frontier",
      good_enough_is_fine: "Good enough is fine",
      cheapest_that_works: "Cheapest that works",
    });
    expect(PROVIDER_IDS).toContain("together");

    // Backwards-compatible legacy enum normalization
    const legacy = WorkloadSchema.parse({
      provider: "together",
      modelId: "Qwen/Qwen4-Max",
      monthlyRequests: 10_000,
      avgInputTokens: 500,
      avgOutputTokens: 100,
      taskType: "chat_support",
      qualityRequirement: "balanced",
    });
    expect(legacy.taskType).toBe("chat");
    expect(legacy.qualityRequirement).toBe("good_enough_is_fine");

    // Draft promotion transparently records safe 0% default in inferredFields when percentages omitted
    const draft = NaturalLanguageExtractionResultSchema.parse({
      workloads: [
        {
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 25_000,
          avgInputTokens: 1_000,
          avgOutputTokens: 200,
          taskType: "rag_qa",
          qualityRequirement: "cheapest_that_works",
          repeatedPrefixPercent: null,
          deferrable24hPercent: null,
          explicitFields: [
            "provider",
            "modelId",
            "monthlyRequests",
            "avgInputTokens",
            "avgOutputTokens",
            "taskType",
            "qualityRequirement",
          ],
          inferredFields: [],
          missingFields: ["repeatedPrefixPercent", "deferrable24hPercent"],
        },
      ],
    }).workloads[0]!;

    const promoted = convertDraftToValidatedWorkload(draft);
    expect(promoted.success).toBe(true);
    if (promoted.success) {
      expect(promoted.data.repeatedPrefixPercent).toBe(0);
      expect(promoted.data.deferrable24hPercent).toBe(0);
      expect(
        promoted.data.inferredFields?.some(
          (i) => i.field === "repeatedPrefixPercent" && i.reason.includes("0%")
        )
      ).toBe(true);
      expect(
        promoted.data.inferredFields?.some(
          (i) => i.field === "deferrable24hPercent" && i.reason.includes("0%")
        )
      ).toBe(true);
    }
  });
});
