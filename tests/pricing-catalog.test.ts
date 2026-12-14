import { describe, expect, it } from "vitest";
import {
  MODEL_PRICING_CATALOG,
  getModelById,
  getModelsByProvider,
  isValidProviderModel,
  validatePricingCatalog,
} from "@/data/model-pricing";
import { ModelCatalogEntrySchema, PROVIDER_IDS } from "@/lib/schemas";

describe("MODEL_PRICING_CATALOG source-level audit", () => {
  it("gives every model a valid provider, unique API ID, USD/1M unit, non-negative prices, and valid official source URL", () => {
    const keys = new Set<string>();

    for (const entry of MODEL_PRICING_CATALOG) {
      expect(PROVIDER_IDS).toContain(entry.provider);
      expect(entry.id.trim().length).toBeGreaterThan(0);
      expect(entry.currency).toBe("USD");
      expect(entry.pricingUnit).toBe("per_1m_tokens");
      expect(entry.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(() => new URL(entry.officialPricingUrl)).not.toThrow();

      const key = `${entry.provider}:${entry.id}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);

      if (entry.inputPricePer1M !== null) {
        expect(entry.inputPricePer1M).toBeGreaterThanOrEqual(0);
      }
      if (entry.outputPricePer1M !== null) {
        expect(entry.outputPricePer1M).toBeGreaterThanOrEqual(0);
      }
      if (entry.cachedInputPricePer1M !== null) {
        expect(entry.cachedInputPricePer1M).toBeGreaterThanOrEqual(0);
      }
      if (entry.batchInputPricePer1M !== null) {
        expect(entry.batchInputPricePer1M).toBeGreaterThanOrEqual(0);
      }
      if (entry.batchOutputPricePer1M !== null) {
        expect(entry.batchOutputPricePer1M).toBeGreaterThanOrEqual(0);
      }
    }

    for (const provider of PROVIDER_IDS) {
      expect(getModelsByProvider(provider).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("verifies Google Gemini models, December 15 deprecation routing, and January 1 scheduled pricing", () => {
    expect(isValidProviderModel("google", "gemini-4-carbon")).toBe(true);
    expect(isValidProviderModel("google", "gemini-4-argon")).toBe(true);

    const carbon = getModelById("google", "gemini-4-carbon");
    expect(carbon?.apiAvailability).toBe("available");
    expect(carbon?.contextWindowTokens).toBe(1_048_576);
    expect(carbon?.batchPricing).toBe("unknown");
    expect(carbon?.batchInputPricePer1M).toBeNull();

    const argon = getModelById("google", "gemini-4-argon");
    expect(argon?.apiAvailability).toBe("deprecated");
    expect(argon?.deprecationRouting?.effectiveDate).toBe("2026-12-15");
    expect(argon?.deprecationRouting?.targetModelId).toBe("gemini-4-carbon");
    expect(argon?.batchPricing).toBe("unavailable");
    expect(argon?.batchInputPricePer1M).toBeNull();
    expect(argon?.batchOutputPricePer1M).toBeNull();

    const flash = getModelById("google", "gemini-3.8-flash");
    expect(flash?.contextWindowTokens).toBe(1_048_576);
    expect(flash?.inputPricePer1M).toBe(0.75);
    expect(flash?.outputPricePer1M).toBe(3.75);
    expect(flash?.batchInputPricePer1M).toBe(0.375);
    expect(flash?.batchOutputPricePer1M).toBe(1.875);
    expect(flash?.scheduledPriceChange?.effectiveDate).toBe("2027-01-01");
    expect(flash?.scheduledPriceChange?.inputPricePer1M).toBe(1.5);
    expect(flash?.scheduledPriceChange?.outputPricePer1M).toBe(7.5);
    expect(flash?.scheduledPriceChange?.batchInputPricePer1M).toBe(0.75);
    expect(flash?.scheduledPriceChange?.batchOutputPricePer1M).toBe(3.75);
  });

  it("verifies OpenAI, Anthropic, Mistral, DeepSeek, and Together AI audited pricing details", () => {
    const luna = getModelById("openai", "gpt-6-luna");
    expect(luna?.contextWindowTokens).toBe(1_050_000);
    expect(luna?.batchPricing).toBe("unknown");
    expect(luna?.batchInputPricePer1M).toBeNull();

    const haiku = getModelById("anthropic", "claude-haiku-5-5");
    expect(haiku?.cachedInputPricePer1M).toBe(0.01);
    expect(haiku?.batchInputPricePer1M).toBe(0.05);
    expect(haiku?.batchOutputPricePer1M).toBe(0.25);

    const mistralMedium = getModelById("mistral", "mistral-medium-3-5");
    expect(mistralMedium?.inputPricePer1M).toBe(1.5);
    expect(mistralMedium?.outputPricePer1M).toBe(7.5);
    expect(mistralMedium?.batchInputPricePer1M).toBe(0.75);
    expect(mistralMedium?.batchOutputPricePer1M).toBe(3.75);
    expect(mistralMedium?.cachedInputPricePer1M).toBeNull();

    const deepseekPro = getModelById("deepseek", "deepseek-v4-pro");
    expect(deepseekPro?.offPeakPricing?.inputPricePer1M).toBe(0.66);
    expect(deepseekPro?.batchPricing).toBe("unavailable");
    expect(deepseekPro?.batchInputPricePer1M).toBeNull();

    const togetherMax = getModelById("together", "Qwen/Qwen4-Max");
    expect(togetherMax?.batchPricing).toBe("available");
    expect(togetherMax?.batchDiscountRate).toBe(0);
    expect(togetherMax?.batchInputPricePer1M).toBe(togetherMax?.inputPricePer1M);

    const togetherFlash = getModelById(
      "together",
      "deepseek-ai/DeepSeek-V4.1-Flash"
    );
    expect(togetherFlash?.contextWindowTokens).toBe(1_000_000);
  });

  it("does not assume batch or cached pricing when unsupported or unknown", () => {
    for (const entry of MODEL_PRICING_CATALOG) {
      if (
        entry.batchPricing === "unavailable" ||
        entry.batchPricing === "unknown"
      ) {
        expect(entry.batchDiscountRate).toBeNull();
        expect(entry.batchInputPricePer1M).toBeNull();
        expect(entry.batchOutputPricePer1M).toBeNull();
      }

      if (
        entry.promptCaching === "unavailable" ||
        entry.promptCaching === "unknown"
      ) {
        expect(entry.cachedInputPricePer1M).toBeNull();
      }

      if (entry.scheduledPriceChange) {
        expect(entry.scheduledPriceChange.effectiveDate > entry.verifiedAt).toBe(
          true
        );
      }

      if (entry.deprecationRouting) {
        expect(entry.deprecationRouting.effectiveDate > entry.verifiedAt).toBe(
          true
        );
      }
    }
  });
});

describe("ModelCatalogEntrySchema and validatePricingCatalog negative checks", () => {
  const validEntry = {
    id: "test-model",
    displayName: "Test Model",
    provider: "openai" as const,
    tier: "balanced" as const,
    apiAvailability: "available" as const,
    pricingStatus: "verified" as const,
    currency: "USD" as const,
    pricingUnit: "per_1m_tokens" as const,
    inputPricePer1M: 2.0,
    outputPricePer1M: 10.0,
    cachedInputPricePer1M: 0.2,
    promptCaching: "available" as const,
    batchPricing: "available" as const,
    batchDiscountRate: 0.5,
    batchInputPricePer1M: 1.0,
    batchOutputPricePer1M: 5.0,
    contextWindowTokens: 128_000,
    officialPricingUrl: "https://openai.com/api/pricing/",
    verifiedAt: "2026-12-11",
    pricingConditions: "Test pricing condition.",
    supportedTaskTypes: ["classification_extraction" as const],
    isOpenWeight: false,
  };

  it("detects duplicate model IDs within the same provider", () => {
    expect(() =>
      validatePricingCatalog([validEntry, { ...validEntry }])
    ).toThrow(/Duplicate model ID "test-model" found for provider "openai"/);
  });

  it("rejects missing or invalid official source URLs", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        officialPricingUrl: "",
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        officialPricingUrl: "not-a-valid-url",
      }).success
    ).toBe(false);
  });

  it("rejects invalid pricing units and negative prices", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        pricingUnit: "per_1k_tokens",
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        inputPricePer1M: -0.01,
      }).success
    ).toBe(false);
  });

  it("rejects missing or invalid verification dates", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        verifiedAt: "",
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        verifiedAt: "2026-02-30",
      }).success
    ).toBe(false);
  });

  it("rejects incorrect scheduled pricing and deprecation routing dates", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        scheduledPriceChange: {
          effectiveDate: "2026-12-11",
          inputPricePer1M: 3.0,
          outputPricePer1M: 12.0,
          cachedInputPricePer1M: 0.3,
          batchInputPricePer1M: 1.5,
          batchOutputPricePer1M: 6.0,
          note: "Must be after verifiedAt.",
        },
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        scheduledPriceChange: {
          effectiveDate: "2027-02-29",
          inputPricePer1M: 3.0,
          outputPricePer1M: 12.0,
          cachedInputPricePer1M: 0.3,
          batchInputPricePer1M: 1.5,
          batchOutputPricePer1M: 6.0,
          note: "2027 is not a leap year.",
        },
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        deprecationRouting: {
          effectiveDate: "2026-12-01",
          targetModelId: "replacement-model",
          note: "Cannot precede verifiedAt.",
        },
      }).success
    ).toBe(false);
  });

  it("rejects unknown pricing being represented as zero", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        pricingStatus: "unknown",
        inputPricePer1M: 0,
        outputPricePer1M: 0,
        cachedInputPricePer1M: null,
        batchPricing: "unknown",
        batchDiscountRate: null,
        batchInputPricePer1M: null,
        batchOutputPricePer1M: null,
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        promptCaching: "unknown",
        cachedInputPricePer1M: 0,
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        batchPricing: "unknown",
        batchDiscountRate: 0,
        batchInputPricePer1M: 0,
        batchOutputPricePer1M: 0,
      }).success
    ).toBe(false);
  });

  it("rejects inconsistent batch and caching information", () => {
    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        batchPricing: "unavailable",
        batchDiscountRate: 0.5,
        batchInputPricePer1M: 1.0,
        batchOutputPricePer1M: 5.0,
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        batchPricing: "available",
        batchDiscountRate: 0.5,
        batchInputPricePer1M: 1.5,
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        promptCaching: "unavailable",
        cachedInputPricePer1M: 0.2,
      }).success
    ).toBe(false);

    expect(
      ModelCatalogEntrySchema.safeParse({
        ...validEntry,
        promptCaching: "available",
        cachedInputPricePer1M: 3.0,
      }).success
    ).toBe(false);
  });
});
