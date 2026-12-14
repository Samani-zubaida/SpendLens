import { z } from "zod";
import { getModelById } from "@/data/model-pricing";
import { CalendarDateSchema } from "./model";
import { ProviderIdSchema } from "./provider";
import {
  QualityRequirementSchema,
} from "./quality";
import { normalizeTaskTypeInput, TaskTypeEnumSchema } from "./task-type";
import { WORKLOAD_NUMERIC_LIMITS, WorkloadBaseSchema } from "./workload";

/**
 * Engine workload schema permits 0 monthly requests and 0 average input tokens
 * so pure engine calculations can gracefully evaluate zero-volume workloads
 * while still rejecting negative numbers, invalid percentages, and invalid
 * provider/model pairs.
 */
export const EngineWorkloadSchema = WorkloadBaseSchema.extend({
  monthlyRequests: z
    .number({
      error: "Monthly request volume must be a valid number.",
    })
    .int("Monthly request volume must be a whole number.")
    .min(0, "Monthly request volume cannot be negative.")
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxMonthlyRequests,
      "Monthly request volume exceeds the supported limit (10B)."
    ),
  avgInputTokens: z
    .number({
      error: "Average input tokens must be a valid number.",
    })
    .int("Average input tokens per request must be a whole number.")
    .min(0, "Average input tokens per request cannot be negative.")
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxAvgInputTokens,
      "Average input tokens per request cannot exceed 2,000,000."
    ),
}).superRefine((workload, ctx) => {
  const matchedModel = getModelById(workload.provider, workload.modelId);
  if (!matchedModel) {
    ctx.addIssue({
      code: "custom",
      path: ["modelId"],
      message: `Model "${workload.modelId}" is not available for provider "${workload.provider}".`,
    });
  }
});

export type EngineWorkloadInput = z.input<typeof EngineWorkloadSchema>;
export type EngineWorkload = z.infer<typeof EngineWorkloadSchema>;

export const EngineRoutingOptionsSchema = z.object({
  defaultSplitPercent: z
    .number()
    .min(0, "Routing split percentage must be between 0 and 100.")
    .max(100, "Routing split percentage must be between 0 and 100.")
    .default(0),
  perWorkloadSplitPercent: z
    .record(z.string(), z.number().min(0).max(100))
    .default({}),
  splitPercentByTask: z
    .preprocess((raw) => {
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
        return raw;
      }
      const normalized: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(raw)) {
        const mappedKey = normalizeTaskTypeInput(key);
        if (typeof mappedKey === "string") {
          normalized[mappedKey] = value;
        }
      }
      return normalized;
    }, z.partialRecord(TaskTypeEnumSchema, z.number().min(0).max(100)))
    .default({}),
  secondaryMinQuality: QualityRequirementSchema.optional(),
  secondaryModel: z
    .object({
      provider: ProviderIdSchema,
      modelId: z.string().trim().min(1),
    })
    .optional(),
});

export const EngineCachingOptionsSchema = z.object({
  cacheWriteShareOfRepeatedPrefix: z
    .number()
    .min(0, "Cache write share must be between 0 and 1.")
    .max(1, "Cache write share must be between 0 and 1.")
    .optional(),
  cacheStorageHoursPerMonth: z
    .number()
    .min(0, "Cache storage hours cannot be negative.")
    .max(744, "Cache storage hours per month cannot exceed 744.")
    .optional(),
});

export const EngineCommittedCapacityOptionsSchema = z.object({
  enabled: z.boolean().default(true),
  discountRate: z
    .number()
    .min(0, "Committed-capacity discount rate must be between 0 and 1.")
    .max(1, "Committed-capacity discount rate must be between 0 and 1.")
    .default(0.2),
  eligibleProviders: z.array(ProviderIdSchema).optional(),
});

export const EngineOptionsSchema = z.object({
  calculationDate: CalendarDateSchema,
  offPeakTrafficPercent: z
    .number()
    .min(0, "Off-peak traffic percentage must be between 0 and 100.")
    .max(100, "Off-peak traffic percentage must be between 0 and 100.")
    .default(0),
  applyModelDowngrade: z.boolean().default(true),
  applyPromptCaching: z.boolean().default(true),
  applyBatchProcessing: z.boolean().default(true),
  applyModelRouting: z.boolean().default(true),
  maxAlternativesPerWorkload: z.number().int().min(1).max(3).default(3),
  routing: EngineRoutingOptionsSchema.default({
    defaultSplitPercent: 0,
    perWorkloadSplitPercent: {},
    splitPercentByTask: {},
  }),
  caching: EngineCachingOptionsSchema.default({}),
  committedCapacity: EngineCommittedCapacityOptionsSchema.default({
    enabled: true,
    discountRate: 0.2,
  }),
});

export type EngineOptionsInput = z.input<typeof EngineOptionsSchema>;
export type EngineOptions = z.infer<typeof EngineOptionsSchema>;

export const EngineAnalysisInputSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  workloads: z
    .array(EngineWorkloadSchema)
    .min(1, "At least one workload is required.")
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection,
      `You can analyze up to ${WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection} workloads at once.`
    ),
  options: EngineOptionsSchema,
});

export type EngineAnalysisInput = z.input<typeof EngineAnalysisInputSchema>;
export type EngineAnalysisParsedInput = z.infer<typeof EngineAnalysisInputSchema>;

// Keep QualityRequirementSchema referenced for consistency
export { QualityRequirementSchema };
