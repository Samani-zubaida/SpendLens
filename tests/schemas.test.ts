import { describe, expect, it } from "vitest";
import {
  NaturalLanguageExtractionResultSchema,
  WorkloadCollectionSchema,
  WorkloadSchema,
} from "@/lib/schemas";

describe("WorkloadSchema and WorkloadCollectionSchema", () => {
  const validWorkload = {
    provider: "openai" as const,
    modelId: "gpt-6.2-sol",
    monthlyRequests: 100_000,
    avgInputTokens: 1_200,
    avgOutputTokens: 350,
    taskType: "chat_support" as const,
    qualityRequirement: "balanced" as const,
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
      taskType: "coding",
      qualityRequirement: "balanced",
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
          taskType: "reasoning",
          qualityRequirement: "high",
        },
        {
          provider: "deepseek",
          modelId: "deepseek-flash",
          monthlyRequests: 500_000,
          avgInputTokens: 400,
          avgOutputTokens: 100,
          taskType: "classification",
          qualityRequirement: "economical",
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
          taskType: "classification",
          qualityRequirement: "economical",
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
          taskType: "extraction",
          qualityRequirement: "balanced",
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
});
