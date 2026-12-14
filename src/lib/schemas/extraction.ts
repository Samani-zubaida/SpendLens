import { z } from "zod";
import { getModelById } from "@/data/model-pricing";
import { ProviderIdSchema } from "./provider";
import { QualityRequirementSchema } from "./quality";
import { TaskTypeSchema } from "./task-type";
import {
  InferredFieldMetadataSchema,
  WORKLOAD_FIELD_NAMES,
  WORKLOAD_NUMERIC_LIMITS,
  WorkloadFieldNameSchema,
  WorkloadSchema,
  type Workload,
} from "./workload";

export const MAX_EXTRACTION_DESCRIPTION_LENGTH = 2000;
export const MIN_EXTRACTION_DESCRIPTION_LENGTH = 10;

export const ExtractRequestSchema = z
  .object({
    description: z
      .string({
        error: "Workload description must be a text string.",
      })
      .trim()
      .min(
        MIN_EXTRACTION_DESCRIPTION_LENGTH,
        `Please enter at least ${MIN_EXTRACTION_DESCRIPTION_LENGTH} characters describing your LLM usage.`
      )
      .max(
        MAX_EXTRACTION_DESCRIPTION_LENGTH,
        `Description must be ${MAX_EXTRACTION_DESCRIPTION_LENGTH} characters or fewer.`
      ),
  })
  .strict();

export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export const ExtractionConfidenceSchema = z.enum(["high", "medium", "low"]);
export type ExtractionConfidence = z.infer<typeof ExtractionConfidenceSchema>;

/**
 * Draft workload schema for AI natural-language extraction.
 * Allows `null` for fields omitted by the user so Gemini never invents numbers,
 * while strictly validating all non-null fields and rejecting unknown keys or
 * invalid (provider, modelId) combinations.
 *
 * This draft must be reviewed, completed, and validated against `WorkloadSchema`
 * before entering the deterministic cost engine.
 */
export const ExtractedWorkloadSchema = z
  .object({
    id: z.string().trim().min(1).max(64).optional(),
    name: z
      .string()
      .trim()
      .min(1, "Workload name cannot be empty when provided.")
      .max(120, "Workload name must be 120 characters or fewer.")
      .nullable()
      .optional(),
    provider: ProviderIdSchema.nullable(),
    modelId: z
      .string()
      .trim()
      .min(1, "Model identifier cannot be empty when provided.")
      .max(120)
      .nullable(),
    monthlyRequests: z
      .number({
        error: "Monthly request volume must be a valid number or null.",
      })
      .int("Monthly request volume must be a whole number.")
      .nonnegative("Monthly request volume cannot be negative.")
      .max(
        WORKLOAD_NUMERIC_LIMITS.maxMonthlyRequests,
        "Monthly request volume exceeds the supported limit (10B)."
      )
      .nullable(),
    avgInputTokens: z
      .number({
        error: "Average input tokens must be a valid number or null.",
      })
      .int("Average input tokens per request must be a whole number.")
      .nonnegative("Average input tokens per request cannot be negative.")
      .max(
        WORKLOAD_NUMERIC_LIMITS.maxAvgInputTokens,
        "Average input tokens per request cannot exceed 2,000,000."
      )
      .nullable(),
    avgOutputTokens: z
      .number({
        error: "Average output tokens must be a valid number or null.",
      })
      .int("Average output tokens per request must be a whole number.")
      .nonnegative("Average output tokens per request cannot be negative.")
      .max(
        WORKLOAD_NUMERIC_LIMITS.maxAvgOutputTokens,
        "Average output tokens per request cannot exceed 500,000."
      )
      .nullable(),
    taskType: TaskTypeSchema.nullable(),
    qualityRequirement: QualityRequirementSchema.nullable(),
    repeatedPrefixPercent: z
      .number({
        error: "Repeated input prefix percentage must be a valid number or null.",
      })
      .min(0, "Repeated input prefix percentage must be between 0 and 100.")
      .max(100, "Repeated input prefix percentage must be between 0 and 100.")
      .nullable()
      .default(null),
    deferrable24hPercent: z
      .number({
        error: "24-hour deferrable percentage must be a valid number or null.",
      })
      .min(
        0,
        "Percentage of requests that can wait up to 24 hours must be between 0 and 100."
      )
      .max(
        100,
        "Percentage of requests that can wait up to 24 hours must be between 0 and 100."
      )
      .nullable()
      .default(null),
    notes: z
      .string()
      .trim()
      .max(500, "Workload notes must be 500 characters or fewer.")
      .nullable()
      .optional(),
    explicitFields: z.array(WorkloadFieldNameSchema).default([]),
    inferredFields: z.array(InferredFieldMetadataSchema).default([]),
    missingFields: z.array(WorkloadFieldNameSchema).default([]),
    overallConfidence: ExtractionConfidenceSchema.default("medium"),
  })
  .strict()
  .superRefine((draft, ctx) => {
    if (draft.modelId !== null && draft.provider === null) {
      ctx.addIssue({
        code: "custom",
        path: ["provider"],
        message: "Provider is required whenever modelId is specified.",
      });
    }

    if (draft.provider !== null && draft.modelId !== null) {
      const matched = getModelById(draft.provider, draft.modelId);
      if (!matched) {
        ctx.addIssue({
          code: "custom",
          path: ["modelId"],
          message: `Model "${draft.modelId}" is not available for provider "${draft.provider}".`,
        });
      }
    }

    const explicitSet = new Set(draft.explicitFields);
    const inferredSet = new Set(draft.inferredFields.map((item) => item.field));
    const missingSet = new Set(draft.missingFields);

    for (const field of WORKLOAD_FIELD_NAMES) {
      const val = draft[field];
      if (val === null && (explicitSet.has(field) || inferredSet.has(field))) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `Field "${field}" is null and cannot be marked as explicit or inferred.`,
        });
      }
      if (val !== null && missingSet.has(field)) {
        ctx.addIssue({
          code: "custom",
          path: ["missingFields"],
          message: `Field "${field}" has a value and cannot be listed in missingFields.`,
        });
      }
    }
  });

export type ExtractedWorkloadInput = z.input<typeof ExtractedWorkloadSchema>;
export type ExtractedWorkload = z.infer<typeof ExtractedWorkloadSchema>;

export const NaturalLanguageExtractionResultSchema = z
  .object({
    workloads: z
      .array(ExtractedWorkloadSchema)
      .min(1, "Extraction must produce at least one workload entry.")
      .max(
        WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection,
        `Extraction cannot exceed ${WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection} workloads.`
      ),
    summary: z
      .string()
      .trim()
      .min(1, "Summary cannot be empty when provided.")
      .max(500, "Summary must be 500 characters or fewer.")
      .optional(),
    assumptions: z
      .array(z.string().trim().min(1).max(300))
      .max(20)
      .default([]),
    warnings: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  })
  .strict();

export type NaturalLanguageExtractionResultInput = z.input<
  typeof NaturalLanguageExtractionResultSchema
>;
export type NaturalLanguageExtractionResult = z.infer<
  typeof NaturalLanguageExtractionResultSchema
>;

/**
 * Converts a reviewed draft into a strict `Workload` ready for the cost engine.
 * Rejects incomplete drafts where required fields remain `null` or invalid.
 */
export function convertDraftToValidatedWorkload(draft: ExtractedWorkload): {
  success: true;
  data: Workload;
} | {
  success: false;
  fieldErrors: Partial<Record<string, string>>;
  formError: string;
} {
  const inferred = [...draft.inferredFields];
  if (
    draft.repeatedPrefixPercent === null &&
    !inferred.some((item) => item.field === "repeatedPrefixPercent")
  ) {
    inferred.push({
      field: "repeatedPrefixPercent",
      confidence: "low",
      reason:
        "Not specified; safely assumed 0% so unverified caching savings are excluded.",
    });
  }
  if (
    draft.deferrable24hPercent === null &&
    !inferred.some((item) => item.field === "deferrable24hPercent")
  ) {
    inferred.push({
      field: "deferrable24hPercent",
      confidence: "low",
      reason:
        "Not specified; safely assumed 0% so asynchronous batch savings are not overestimated.",
    });
  }

  const candidate = {
    id: draft.id,
    name: draft.name ?? undefined,
    provider: draft.provider ?? undefined,
    modelId: draft.modelId ?? undefined,
    monthlyRequests: draft.monthlyRequests ?? undefined,
    avgInputTokens: draft.avgInputTokens ?? undefined,
    avgOutputTokens: draft.avgOutputTokens ?? undefined,
    taskType: draft.taskType ?? undefined,
    qualityRequirement: draft.qualityRequirement ?? undefined,
    repeatedPrefixPercent: draft.repeatedPrefixPercent ?? 0,
    deferrable24hPercent: draft.deferrable24hPercent ?? 0,
    notes: draft.notes ?? undefined,
    inferredFields: inferred.length > 0 ? inferred : undefined,
  };

  const parsed = WorkloadSchema.safeParse(candidate);
  if (parsed.success) {
    return { success: true, data: parsed.data };
  }

  const fieldErrors: Partial<Record<string, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0]?.toString() || "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }

  return {
    success: false,
    fieldErrors,
    formError:
      parsed.error.issues[0]?.message ??
      "Please complete all required workload fields before adding.",
  };
}
