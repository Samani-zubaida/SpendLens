import { getModelsByProvider } from "@/data/model-pricing";
import {
  convertDraftToValidatedWorkload,
  type ExtractedWorkload,
  type NaturalLanguageExtractionResult,
  type ProviderId,
  type Workload,
  type WorkloadFieldName,
} from "@/lib/schemas";

export interface ReviewDraftItem {
  draftId: string;
  draft: ExtractedWorkload;
  fieldErrors: Partial<Record<string, string>>;
  formError: string | null;
}

export interface IntakeState {
  activeTab: "ai" | "manual";
  description: string;
  isExtracting: boolean;
  extractionError: string | null;
  extractionSummary: string | null;
  extractionAssumptions: string[];
  extractionWarnings: string[];
  reviewDrafts: ReviewDraftItem[];
  workloads: Workload[];
}

export function createInitialIntakeState(): IntakeState {
  return {
    activeTab: "ai",
    description: "",
    isExtracting: false,
    extractionError: null,
    extractionSummary: null,
    extractionAssumptions: [],
    extractionWarnings: [],
    reviewDrafts: [],
    workloads: [],
  };
}

/**
 * Populates reviewable drafts from Gemini extraction WITHOUT touching the active
 * `workloads` list or running any cost calculation.
 */
export function applyExtractionSuccess(
  state: IntakeState,
  result: NaturalLanguageExtractionResult
): IntakeState {
  const reviewDrafts: ReviewDraftItem[] = result.workloads.map((draft, idx) => ({
    draftId: draft.id ?? `draft-${idx + 1}`,
    draft: {
      ...draft,
      inferredFields: [...draft.inferredFields],
      explicitFields: [...draft.explicitFields],
      missingFields: [...draft.missingFields],
    },
    fieldErrors: {},
    formError: null,
  }));

  return {
    ...state,
    isExtracting: false,
    extractionError: null,
    extractionSummary: result.summary ?? null,
    extractionAssumptions: [...result.assumptions],
    extractionWarnings: [...result.warnings],
    reviewDrafts,
  };
}

/**
 * Handles extraction failures (network error, rate limit, $5/day budget cap,
 * malformed JSON) while preserving the user's description and existing workloads.
 */
export function applyExtractionFailure(
  state: IntakeState,
  errorMessage: string
): IntakeState {
  return {
    ...state,
    isExtracting: false,
    extractionError: errorMessage,
  };
}

export function updateReviewDraftField<K extends keyof ExtractedWorkload>(
  draftItem: ReviewDraftItem,
  field: K,
  value: ExtractedWorkload[K]
): ReviewDraftItem {
  const nextDraft: ExtractedWorkload = {
    ...draftItem.draft,
    [field]: value,
  };

  if (field === "provider") {
    const nextProvider = value as ProviderId | null;
    if (nextProvider) {
      const models = getModelsByProvider(nextProvider);
      const stillValid = models.some((m) => m.id === nextDraft.modelId);
      if (!stillValid) {
        nextDraft.modelId = models[0]?.id ?? null;
      }
    } else {
      nextDraft.modelId = null;
    }
  }

  // Update missingFields list cleanly when user fills or clears a core field
  const keyName = field as WorkloadFieldName;
  const isTrackedField = (
    [
      "provider",
      "modelId",
      "monthlyRequests",
      "avgInputTokens",
      "avgOutputTokens",
      "taskType",
      "qualityRequirement",
      "repeatedPrefixPercent",
      "deferrable24hPercent",
    ] as const
  ).includes(keyName);

  if (isTrackedField) {
    if (value === null) {
      if (!nextDraft.missingFields.includes(keyName)) {
        nextDraft.missingFields = [...nextDraft.missingFields, keyName];
      }
    } else {
      nextDraft.missingFields = nextDraft.missingFields.filter(
        (f) => f !== keyName
      );
    }
  }

  const nextErrors = { ...draftItem.fieldErrors };
  delete nextErrors[String(field)];

  return {
    ...draftItem,
    draft: nextDraft,
    fieldErrors: nextErrors,
    formError: null,
  };
}

/**
 * Explicitly validates and approves a reviewed draft into the user's workload list.
 */
export function approveReviewDraft(
  state: IntakeState,
  draftId: string
): {
  nextState: IntakeState;
  approved: boolean;
  fieldErrors?: Partial<Record<string, string>>;
} {
  const target = state.reviewDrafts.find((item) => item.draftId === draftId);
  if (!target) {
    return { nextState: state, approved: false };
  }

  const validation = convertDraftToValidatedWorkload(target.draft);
  if (!validation.success) {
    return {
      approved: false,
      fieldErrors: validation.fieldErrors,
      nextState: {
        ...state,
        reviewDrafts: state.reviewDrafts.map((item) =>
          item.draftId === draftId
            ? {
                ...item,
                fieldErrors: validation.fieldErrors,
                formError: validation.formError,
              }
            : item
        ),
      },
    };
  }

  const approvedWorkload: Workload = {
    ...validation.data,
    id: validation.data.id ?? `wl-${state.workloads.length + 1}`,
  };

  return {
    approved: true,
    nextState: {
      ...state,
      workloads: [...state.workloads, approvedWorkload],
      reviewDrafts: state.reviewDrafts.filter(
        (item) => item.draftId !== draftId
      ),
    },
  };
}
