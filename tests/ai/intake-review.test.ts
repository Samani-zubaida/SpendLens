import { describe, expect, it } from "vitest";
import {
  applyExtractionFailure,
  applyExtractionSuccess,
  approveReviewDraft,
  createInitialIntakeState,
  updateReviewDraftField,
} from "@/components/calculator/intake-state";
import { NaturalLanguageExtractionResultSchema } from "@/lib/schemas";

describe("Client-side review workflow and manual fallback", () => {
  it("stages extracted drafts for explicit review without adding to workloads or running cost calculations", () => {
    const initial = createInitialIntakeState();
    const extraction = NaturalLanguageExtractionResultSchema.parse({
      summary: "Support workload missing output token count.",
      assumptions: [],
      warnings: ["Average output tokens was not specified."],
      workloads: [
        {
          name: "Support Queue",
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: 100_000,
          avgInputTokens: 2_000,
          avgOutputTokens: null,
          taskType: "chat",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: null,
          deferrable24hPercent: 30,
          explicitFields: [
            "provider",
            "modelId",
            "monthlyRequests",
            "avgInputTokens",
            "deferrable24hPercent",
          ],
          inferredFields: [
            {
              field: "taskType",
              confidence: "high",
              reason: "Support queue description.",
            },
            {
              field: "qualityRequirement",
              confidence: "medium",
              reason: "Balanced default inferred from support context.",
            },
          ],
          missingFields: ["avgOutputTokens", "repeatedPrefixPercent"],
          overallConfidence: "medium",
        },
      ],
    });

    const afterExtract = applyExtractionSuccess(initial, extraction);

    // Workloads list remains untouched until user reviews and explicitly approves
    expect(afterExtract.workloads).toHaveLength(0);
    expect(afterExtract.reviewDrafts).toHaveLength(1);

    // Attempting to approve while required avgOutputTokens is null must fail validation
    const firstApprove = approveReviewDraft(afterExtract, "draft-1");
    expect(firstApprove.approved).toBe(false);
    expect(firstApprove.fieldErrors?.avgOutputTokens).toBeDefined();
    expect(firstApprove.nextState.workloads).toHaveLength(0);

    // User edits missing field and adjusts repeatedPrefixPercent
    let editedItem = updateReviewDraftField(
      firstApprove.nextState.reviewDrafts[0]!,
      "avgOutputTokens",
      500
    );
    editedItem = updateReviewDraftField(editedItem, "repeatedPrefixPercent", 20);

    const editedState = {
      ...firstApprove.nextState,
      reviewDrafts: [editedItem],
    };

    const secondApprove = approveReviewDraft(editedState, "draft-1");
    expect(secondApprove.approved).toBe(true);
    expect(secondApprove.nextState.reviewDrafts).toHaveLength(0);
    expect(secondApprove.nextState.workloads).toHaveLength(1);
    expect(secondApprove.nextState.workloads[0]?.avgOutputTokens).toBe(500);
    expect(secondApprove.nextState.workloads[0]?.repeatedPrefixPercent).toBe(20);
  });

  it("preserves user description and existing workloads when Gemini fails or budget is reached (manual fallback)", () => {
    const stateWithExistingWorkload = {
      ...createInitialIntakeState(),
      description:
        "We run 200,000 summarization calls/month on Gemini 3.8 Flash.",
      workloads: [
        {
          id: "wl-1",
          provider: "anthropic" as const,
          modelId: "claude-sonnet-5-5",
          monthlyRequests: 50_000,
          avgInputTokens: 1_500,
          avgOutputTokens: 300,
          taskType: "code_generation" as const,
          qualityRequirement: "good_enough_is_fine" as const,
          repeatedPrefixPercent: 0,
          deferrable24hPercent: 0,
        },
      ],
    };

    const failedState = applyExtractionFailure(
      stateWithExistingWorkload,
      "Daily AI extraction budget ($5.00/day) has been reached. Please enter your workload manually."
    );

    expect(failedState.isExtracting).toBe(false);
    expect(failedState.extractionError).toContain("$5.00/day");
    expect(failedState.description).toBe(
      "We run 200,000 summarization calls/month on Gemini 3.8 Flash."
    );
    expect(failedState.workloads).toHaveLength(1);
    expect(failedState.workloads[0]?.modelId).toBe("claude-sonnet-5-5");
  });
});
