import { z } from "zod";

export const QUALITY_REQUIREMENTS = [
  "high",
  "balanced",
  "economical",
] as const;

export const QualityRequirementSchema = z.enum(QUALITY_REQUIREMENTS, {
  error:
    "Invalid quality requirement. Choose one of: high, balanced, economical.",
});

export type QualityRequirement = z.infer<typeof QualityRequirementSchema>;

export const ModelTierSchema = QualityRequirementSchema;
export type ModelTier = z.infer<typeof ModelTierSchema>;

export const QUALITY_TIER_LABELS: Record<ModelTier, string> = {
  high: "High Quality (Flagship)",
  balanced: "Balanced Quality (Mid-Tier)",
  economical: "Economical Quality (Small / Lite)",
};
