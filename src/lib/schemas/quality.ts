import { z } from "zod";

/**
 * Catalog model capability tiers classified in MODEL_TIERS.md.
 */
export const MODEL_TIERS = ["high", "balanced", "economical"] as const;

export const ModelTierSchema = z.enum(MODEL_TIERS, {
  error: "Invalid model tier. Choose one of: high, balanced, economical.",
});

export type ModelTier = z.infer<typeof ModelTierSchema>;

export const MODEL_TIER_LABELS: Record<ModelTier, string> = {
  high: "Frontier / Flagship",
  balanced: "Balanced / Mid-Tier",
  economical: "Small / Economical",
};

/**
 * Workload quality requirements specified by the SpendLens assignment.
 */
export const QUALITY_REQUIREMENTS = [
  "must_stay_frontier",
  "good_enough_is_fine",
  "cheapest_that_works",
] as const;

export const QualityRequirementEnumSchema = z.enum(QUALITY_REQUIREMENTS, {
  error:
    "Invalid quality requirement. Choose one of: must_stay_frontier, good_enough_is_fine, cheapest_that_works.",
});

export type QualityRequirement = z.infer<typeof QualityRequirementEnumSchema>;

const LEGACY_QUALITY_MAP: Record<string, QualityRequirement> = {
  high: "must_stay_frontier",
  balanced: "good_enough_is_fine",
  economical: "cheapest_that_works",
  must_stay_frontier: "must_stay_frontier",
  good_enough_is_fine: "good_enough_is_fine",
  cheapest_that_works: "cheapest_that_works",
  "must stay frontier": "must_stay_frontier",
  "good enough is fine": "good_enough_is_fine",
  "cheapest that works": "cheapest_that_works",
};

export function normalizeQualityRequirementInput(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  return LEGACY_QUALITY_MAP[key] ?? value;
}

export const QualityRequirementSchema = z.preprocess(
  normalizeQualityRequirementInput,
  QualityRequirementEnumSchema
);

export const QUALITY_TIER_LABELS: Record<QualityRequirement, string> = {
  must_stay_frontier: "Must stay frontier",
  good_enough_is_fine: "Good enough is fine",
  cheapest_that_works: "Cheapest that works",
};

export const QUALITY_REQUIREMENT_DESCRIPTIONS: Record<
  QualityRequirement,
  string
> = {
  must_stay_frontier:
    "Restrict model recommendations strictly to frontier/flagship tier models.",
  good_enough_is_fine:
    "Allow balanced mid-tier or frontier models; excludes small economical models.",
  cheapest_that_works:
    "Choose the lowest-cost verified model capable of handling this task and context.",
};

export const QUALITY_REQUIREMENT_MIN_TIER: Record<
  QualityRequirement,
  ModelTier
> = {
  must_stay_frontier: "high",
  good_enough_is_fine: "balanced",
  cheapest_that_works: "economical",
};
