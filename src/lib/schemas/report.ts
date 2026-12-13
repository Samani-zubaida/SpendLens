import { z } from "zod";
import { EngineOptionsSchema, EngineWorkloadSchema } from "./engine";
import { WORKLOAD_NUMERIC_LIMITS } from "./workload";

export const LeadCaptureSchema = z.object({
  email: z
    .string({
      error: "Email address is required to save and receive your report.",
    })
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(320, "Email address cannot exceed 320 characters."),
  company: z
    .string()
    .trim()
    .max(160, "Company name cannot exceed 160 characters.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  jobRole: z
    .string()
    .trim()
    .max(120, "Job role cannot exceed 120 characters.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  reportedMonthlyAiSpendUsd: z
    .number({
      error: "Monthly AI spend must be a valid number.",
    })
    .min(0, "Monthly AI spend cannot be negative.")
    .max(100_000_000, "Monthly AI spend exceeds supported maximum.")
    .nullable()
    .optional()
    .transform((val) => (val === null || val === undefined ? undefined : val)),
});

export type LeadCaptureInput = z.input<typeof LeadCaptureSchema>;
export type LeadCapture = z.infer<typeof LeadCaptureSchema>;

export const SaveReportRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Report title cannot be empty when provided.")
    .max(120, "Report title cannot exceed 120 characters.")
    .optional(),
  workloads: z
    .array(EngineWorkloadSchema)
    .min(1, "At least one validated workload is required.")
    .max(
      WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection,
      `You can save up to ${WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection} workloads per report.`
    ),
  options: EngineOptionsSchema,
  lead: LeadCaptureSchema,
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Invalid submission key.")
    .max(128, "Invalid submission key.")
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "Idempotency key may contain only alphanumeric characters, hyphens, and underscores."
    )
    .optional(),
  // Honeypot field: real users leave this empty
  website: z.string().max(200).optional(),
});

export type SaveReportRequestInput = z.input<typeof SaveReportRequestSchema>;
export type SaveReportRequest = z.infer<typeof SaveReportRequestSchema>;
