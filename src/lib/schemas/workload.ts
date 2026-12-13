import { z } from "zod";
import { getModelById } from "@/data/model-pricing";
import { ProviderIdSchema } from "./provider";
import { QualityRequirementSchema } from "./quality";
import { TaskTypeSchema } from "./task-type";

export const WORKLOAD_NUMERIC_LIMITS = {
  minMonthlyRequests: 1,
  maxMonthlyRequests: 10_000_000_000,
  minAvgInputTokens: 1,
  maxAvgInputTokens: 2_000_000,
  minAvgOutputTokens: 0,
  maxAvgOutputTokens: 500_000,
  minPercent: 0,
  maxPercent: 100,
  maxWorkloadsPerCollection: 25,
} as const;

export const WORKLOAD_FIELD_NAMES = [
  "provider",
  "modelId",
  "monthlyRequests",
  "avgInputTokens",
  "avgOutputTokens",
  "taskType",
  "qualityRequirement",
  "repeatedPrefixPercent",
  "deferrable24hPercent",
] as const;

export const WorkloadFieldNameSchema = z.enum(WORKLOAD_FIELD_NAMES);
export type WorkloadFieldName = z.infer<typeof WorkloadFieldNameSchema>;

export const InferredFieldConfidenceSchema = z.enum(["high", "medium", "low"]);
export type InferredFieldConfidence = z.infer<
  typeof InferredFieldConfidenceSchema
>;

export const InferredFieldMetadataSchema = z.object({
  field: WorkloadFieldNameSchema,
  confidence: InferredFieldConfidenceSchema,
  reason: z
    .string()
    .trim()
    .min(1, "Inference reason is required when marking a field as inferred.")
    .max(300, "Inference reason must be 300 characters or fewer."),
});

export type InferredFieldMetadata = z.infer<typeof InferredFieldMetadataSchema>;

export const WorkloadBaseSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  name: z
    .string()
    .trim()
    .min(1, "Workload name cannot be empty when provided.")
    .max(120, "Workload name must be 120 characters or fewer.")
    .optional(),
  provider: ProviderIdSchema,
  modelId: z.string().trim().min(1, "Model identifier is required."),
  monthlyRequests: z
    .number({
      error: "Monthly request volume must be a valid number.",
    })
    .int("Monthly request volume must be a whole number.")
    .min(
      WORKLOAD_NUMERIC_LIMITS.minMonthlyRequests,
      "Monthly request volume must be at least 1."
    )
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxMonthlyRequests,
      "Monthly request volume exceeds the supported limit (10B)."
    ),
  avgInputTokens: z
    .number({
      error: "Average input tokens must be a valid number.",
    })
    .int("Average input tokens per request must be a whole number.")
    .min(
      WORKLOAD_NUMERIC_LIMITS.minAvgInputTokens,
      "Average input tokens per request must be at least 1."
    )
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxAvgInputTokens,
      "Average input tokens per request cannot exceed 2,000,000."
    ),
  avgOutputTokens: z
    .number({
      error: "Average output tokens must be a valid number.",
    })
    .int("Average output tokens per request must be a whole number.")
    .min(
      WORKLOAD_NUMERIC_LIMITS.minAvgOutputTokens,
      "Average output tokens per request cannot be negative."
    )
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxAvgOutputTokens,
      "Average output tokens per request cannot exceed 500,000."
    ),
  taskType: TaskTypeSchema,
  qualityRequirement: QualityRequirementSchema,
  repeatedPrefixPercent: z
    .number({
      error: "Repeated input prefix percentage must be a valid number.",
    })
    .min(
      WORKLOAD_NUMERIC_LIMITS.minPercent,
      "Repeated input prefix percentage must be between 0 and 100."
    )
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxPercent,
      "Repeated input prefix percentage must be between 0 and 100."
    )
    .default(0),
  deferrable24hPercent: z
    .number({
      error: "24-hour deferrable percentage must be a valid number.",
    })
    .min(
      WORKLOAD_NUMERIC_LIMITS.minPercent,
      "Percentage of requests that can wait up to 24 hours must be between 0 and 100."
    )
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxPercent,
      "Percentage of requests that can wait up to 24 hours must be between 0 and 100."
    )
    .default(0),
  notes: z
    .string()
    .trim()
    .max(500, "Workload notes must be 500 characters or fewer.")
    .optional(),
  inferredFields: z.array(InferredFieldMetadataSchema).optional(),
});

export const WorkloadSchema = WorkloadBaseSchema.superRefine(
  (workload, ctx) => {
    const matchedModel = getModelById(workload.provider, workload.modelId);
    if (!matchedModel) {
      ctx.addIssue({
        code: "custom",
        path: ["modelId"],
        message: `Model "${workload.modelId}" is not available for provider "${workload.provider}".`,
      });
    }
  }
);

export type WorkloadInput = z.input<typeof WorkloadSchema>;
export type Workload = z.infer<typeof WorkloadSchema>;

export const WorkloadCollectionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Analysis title cannot be empty when provided.")
    .max(120, "Analysis title must be 120 characters or fewer.")
    .optional(),
  currency: z.literal("USD").default("USD"),
  workloads: z
    .array(WorkloadSchema)
    .min(1, "At least one workload is required.")
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection,
      `You can analyze up to ${WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection} workloads at once.`
    ),
});

export type WorkloadCollectionInput = z.input<typeof WorkloadCollectionSchema>;
export type WorkloadCollection = z.infer<typeof WorkloadCollectionSchema>;
