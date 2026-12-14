import { z } from "zod";
import { ProviderIdSchema } from "./provider";
import { ModelTierSchema } from "./quality";
import { TaskTypeEnumSchema } from "./task-type";

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const CalendarDateSchema = z
  .string()
  .refine(
    isValidCalendarDate,
    "Date must be a valid calendar date in YYYY-MM-DD format."
  );

export const FeatureAvailabilitySchema = z.enum([
  "available",
  "unavailable",
  "unknown",
]);

export type FeatureAvailability = z.infer<typeof FeatureAvailabilitySchema>;

export const ApiAvailabilitySchema = z.enum([
  "available",
  "deprecated",
  "unavailable",
]);

export type ApiAvailability = z.infer<typeof ApiAvailabilitySchema>;

export const PricingStatusSchema = z.enum(["verified", "partial", "unknown"]);

export type PricingStatus = z.infer<typeof PricingStatusSchema>;

export const ScheduledPriceChangeSchema = z.object({
  effectiveDate: CalendarDateSchema,
  inputPricePer1M: z.number().nonnegative(),
  outputPricePer1M: z.number().nonnegative(),
  cachedInputPricePer1M: z.number().nonnegative().nullable(),
  batchInputPricePer1M: z.number().nonnegative().nullable(),
  batchOutputPricePer1M: z.number().nonnegative().nullable(),
  note: z.string().trim().min(1),
});

export type ScheduledPriceChange = z.infer<typeof ScheduledPriceChangeSchema>;

export const DeprecationRoutingSchema = z.object({
  effectiveDate: CalendarDateSchema,
  targetModelId: z.string().trim().min(1),
  note: z.string().trim().min(1),
});

export type DeprecationRouting = z.infer<typeof DeprecationRoutingSchema>;

export const OffPeakPricingSchema = z.object({
  inputPricePer1M: z.number().nonnegative(),
  outputPricePer1M: z.number().nonnegative(),
  cachedInputPricePer1M: z.number().nonnegative().nullable(),
  scheduleNote: z.string().trim().min(1),
});

export type OffPeakPricing = z.infer<typeof OffPeakPricingSchema>;

export const ModelCatalogEntrySchema = z
  .object({
    id: z.string().trim().min(1, "Model identifier cannot be empty."),
    displayName: z
      .string()
      .trim()
      .min(1, "Model display name cannot be empty."),
    provider: ProviderIdSchema,
    tier: ModelTierSchema,
    apiAvailability: ApiAvailabilitySchema.default("available"),
    deprecationRouting: DeprecationRoutingSchema.optional(),
    pricingStatus: PricingStatusSchema,
    currency: z.literal("USD", {
      error: "Currency must be USD.",
    }),
    pricingUnit: z.literal("per_1m_tokens", {
      error: "Pricing unit must be per_1m_tokens.",
    }),
    inputPricePer1M: z
      .number()
      .nonnegative("Input price per 1M tokens cannot be negative.")
      .nullable(),
    outputPricePer1M: z
      .number()
      .nonnegative("Output price per 1M tokens cannot be negative.")
      .nullable(),
    cachedInputPricePer1M: z
      .number()
      .nonnegative("Cached input price per 1M tokens cannot be negative.")
      .nullable(),
    promptCaching: FeatureAvailabilitySchema,
    batchPricing: FeatureAvailabilitySchema,
    batchDiscountRate: z
      .number()
      .min(0, "Batch discount rate must be between 0 and 1.")
      .max(1, "Batch discount rate must be between 0 and 1.")
      .nullable(),
    batchInputPricePer1M: z
      .number()
      .nonnegative("Batch input price per 1M tokens cannot be negative.")
      .nullable(),
    batchOutputPricePer1M: z
      .number()
      .nonnegative("Batch output price per 1M tokens cannot be negative.")
      .nullable(),
    contextWindowTokens: z
      .number()
      .int()
      .positive("Context window must be a positive integer.")
      .nullable(),
    officialPricingUrl: z.string().url("Official pricing URL must be valid."),
    verifiedAt: CalendarDateSchema,
    pricingConditions: z
      .string()
      .trim()
      .min(1, "Pricing conditions description is required."),
    supportedTaskTypes: z.array(TaskTypeEnumSchema).min(1),
    scheduledPriceChange: ScheduledPriceChangeSchema.optional(),
    offPeakPricing: OffPeakPricingSchema.optional(),
    isOpenWeight: z.boolean().default(false),
  })
  .superRefine((entry, ctx) => {
    if (
      entry.pricingStatus === "verified" &&
      (entry.inputPricePer1M === null || entry.outputPricePer1M === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["pricingStatus"],
        message:
          "Verified pricing status requires non-null inputPricePer1M and outputPricePer1M.",
      });
    }

    if (
      entry.pricingStatus === "unknown" &&
      (entry.inputPricePer1M !== null ||
        entry.outputPricePer1M !== null ||
        entry.cachedInputPricePer1M !== null ||
        entry.batchInputPricePer1M !== null ||
        entry.batchOutputPricePer1M !== null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["pricingStatus"],
        message:
          "Unknown pricing status must represent unknown prices as null, never zero or numeric estimates.",
      });
    }

    if (
      (entry.promptCaching === "unknown" ||
        entry.promptCaching === "unavailable") &&
      entry.cachedInputPricePer1M !== null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["cachedInputPricePer1M"],
        message:
          "cachedInputPricePer1M must be null when promptCaching is unknown or unavailable.",
      });
    }

    if (
      entry.promptCaching === "available" &&
      entry.cachedInputPricePer1M !== null &&
      entry.inputPricePer1M !== null &&
      entry.cachedInputPricePer1M > entry.inputPricePer1M
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["cachedInputPricePer1M"],
        message:
          "cachedInputPricePer1M cannot exceed standard inputPricePer1M.",
      });
    }

    if (
      (entry.batchPricing === "unknown" ||
        entry.batchPricing === "unavailable") &&
      (entry.batchDiscountRate !== null ||
        entry.batchInputPricePer1M !== null ||
        entry.batchOutputPricePer1M !== null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["batchPricing"],
        message:
          "Batch discount rate and batch prices must be null when batchPricing is unknown or unavailable.",
      });
    }

    if (
      entry.batchPricing === "available" &&
      entry.batchDiscountRate !== null &&
      entry.inputPricePer1M !== null &&
      entry.batchInputPricePer1M !== null
    ) {
      const expected = entry.inputPricePer1M * (1 - entry.batchDiscountRate);
      if (Math.abs(entry.batchInputPricePer1M - expected) > 1e-6) {
        ctx.addIssue({
          code: "custom",
          path: ["batchInputPricePer1M"],
          message:
            "batchInputPricePer1M is inconsistent with inputPricePer1M and batchDiscountRate.",
        });
      }
    }

    if (
      entry.batchPricing === "available" &&
      entry.batchDiscountRate !== null &&
      entry.outputPricePer1M !== null &&
      entry.batchOutputPricePer1M !== null
    ) {
      const expected = entry.outputPricePer1M * (1 - entry.batchDiscountRate);
      if (Math.abs(entry.batchOutputPricePer1M - expected) > 1e-6) {
        ctx.addIssue({
          code: "custom",
          path: ["batchOutputPricePer1M"],
          message:
            "batchOutputPricePer1M is inconsistent with outputPricePer1M and batchDiscountRate.",
        });
      }
    }

    if (
      entry.scheduledPriceChange &&
      entry.scheduledPriceChange.effectiveDate <= entry.verifiedAt
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduledPriceChange", "effectiveDate"],
        message:
          "scheduledPriceChange.effectiveDate must be later than verifiedAt.",
      });
    }

    if (
      entry.deprecationRouting &&
      entry.deprecationRouting.effectiveDate <= entry.verifiedAt
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deprecationRouting", "effectiveDate"],
        message:
          "deprecationRouting.effectiveDate must be later than verifiedAt.",
      });
    }
  });

export type ModelCatalogEntry = z.infer<typeof ModelCatalogEntrySchema>;
