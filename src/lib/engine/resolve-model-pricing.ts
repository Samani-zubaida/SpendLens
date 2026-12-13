import { getModelById } from "@/data/model-pricing";
import type {
  EngineOptions,
  ModelCatalogEntry,
  ProviderId,
} from "@/lib/schemas";
import type { ResolvedModelPricing } from "@/types/engine";
import { roundUsd } from "./money";

function blendRate(
  peakRate: number,
  offPeakRate: number,
  offPeakTrafficPercent: number
): number {
  if (offPeakTrafficPercent <= 0) {
    return peakRate;
  }
  if (offPeakTrafficPercent >= 100) {
    return offPeakRate;
  }
  const offPeakRatio = offPeakTrafficPercent / 100;
  const peakRatio = 1 - offPeakRatio;
  return roundUsd(peakRate * peakRatio + offPeakRate * offPeakRatio, 6);
}

function getCachingModifiers(
  entry: ModelCatalogEntry,
  effectiveInputRate: number | null,
  calculationDate: string
): {
  cacheWriteMultiplier: number | null;
  cacheWritePricePer1M: number | null;
  cacheStoragePricePer1MPerHour: number | null;
  implicitCachingMinPrefixTokens: number | null;
  cachingBatchCompatibility: "supported" | "unsupported" | "unknown";
  cachingBatchCompatibilityReason: string;
} {
  // Provider-verified prompt caching and Batch API compatibility documented in ENGINE_METHODOLOGY.md
  if (entry.provider === "anthropic") {
    const writeRate =
      effectiveInputRate !== null ? roundUsd(effectiveInputRate * 1.25, 6) : null;
    return {
      cacheWriteMultiplier: 1.25,
      cacheWritePricePer1M: writeRate,
      cacheStoragePricePer1MPerHour: null,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "supported",
      cachingBatchCompatibilityReason:
        "Anthropic docs confirm Message Batch API (50% off) stacks with Prompt Caching.",
    };
  }

  if (entry.provider === "openai") {
    return {
      cacheWriteMultiplier: entry.id === "gpt-6-luna" ? 1.25 : null,
      cacheWritePricePer1M: entry.id === "gpt-6-luna" ? 0.125 : null,
      cacheStoragePricePer1MPerHour: null,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unsupported",
      cachingBatchCompatibilityReason:
        "OpenAI docs confirm Batch API requests are stateless and do not stack with Prompt Caching.",
    };
  }

  if (entry.id === "gemini-4-argon" || entry.id === "gemini-4-carbon") {
    return {
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: 0,
      implicitCachingMinPrefixTokens: 4096,
      cachingBatchCompatibility:
        entry.id === "gemini-4-argon" ? "unsupported" : "unknown",
      cachingBatchCompatibilityReason:
        entry.id === "gemini-4-argon"
          ? "Batch API is unsupported for gemini-4-argon."
          : "Batch pricing is unknown for gemini-4-carbon; mutually exclusive fallback applies.",
    };
  }

  if (entry.id === "gemini-3.8-flash") {
    const afterTransition =
      entry.scheduledPriceChange !== undefined &&
      calculationDate >= entry.scheduledPriceChange.effectiveDate;
    return {
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: afterTransition ? 1.0 : 0.5,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unknown",
      cachingBatchCompatibilityReason:
        "Gemini docs allow cached_content in Batch API at standard context caching rates without confirming stacked 50%-off cached rates; mutually exclusive buckets prevent overstating savings.",
    };
  }

  if (entry.id === "gemini-3.5-flash-lite") {
    return {
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: 1.0,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unknown",
      cachingBatchCompatibilityReason:
        "Cached input rate is unknown and Gemini batch+cache stacking discounts are unverified; mutually exclusive buckets apply.",
    };
  }

  if (entry.provider === "deepseek") {
    return {
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: null,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unsupported",
      cachingBatchCompatibilityReason:
        "DeepSeek does not provide a native Batch API.",
    };
  }

  if (entry.provider === "mistral") {
    return {
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: null,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unknown",
      cachingBatchCompatibilityReason:
        "Mistral docs document Prompt Caching and Batch API separately without confirmed stacked discount rates; mutually exclusive buckets apply.",
    };
  }

  return {
    cacheWriteMultiplier: null,
    cacheWritePricePer1M: null,
    cacheStoragePricePer1MPerHour: null,
    implicitCachingMinPrefixTokens: null,
    cachingBatchCompatibility: "unknown",
    cachingBatchCompatibilityReason:
      "Together AI serverless batch caching is best-effort and batch discount is 0%; mutually exclusive buckets apply.",
  };
}

/**
 * Resolves effective pricing for a provider/model at an explicit calculationDate,
 * handling scheduled price transitions, deprecation routing, DeepSeek peak/off-peak
 * blending, and Anthropic Claude Haiku 5.5 >100K prompt-length tiers.
 */
export function resolveEffectiveModelPricing(params: {
  provider: ProviderId;
  modelId: string;
  avgInputTokens: number;
  avgOutputTokens: number;
  options: EngineOptions;
}): ResolvedModelPricing {
  const { provider, modelId, avgInputTokens, avgOutputTokens, options } = params;
  const { calculationDate, offPeakTrafficPercent } = options;

  const requestedEntry = getModelById(provider, modelId);
  if (!requestedEntry) {
    throw new Error(
      `Model "${modelId}" for provider "${provider}" was not found in MODEL_PRICING_CATALOG.`
    );
  }

  const warnings: string[] = [];
  const assumptions: string[] = [];

  let activeEntry: ModelCatalogEntry = requestedEntry;
  let wasDeprecationRouted = false;

  if (requestedEntry.apiAvailability === "deprecated") {
    if (
      requestedEntry.deprecationRouting &&
      calculationDate >= requestedEntry.deprecationRouting.effectiveDate
    ) {
      const target = getModelById(
        provider,
        requestedEntry.deprecationRouting.targetModelId
      );
      if (target) {
        activeEntry = target;
        wasDeprecationRouted = true;
        warnings.push(
          `${requestedEntry.id} is deprecated and automatically routes to ${target.id} effective ${requestedEntry.deprecationRouting.effectiveDate}; billed at ${target.displayName} rates.`
        );
      } else {
        warnings.push(
          `${requestedEntry.id} is deprecated (${requestedEntry.deprecationRouting.note}), and routing target ${requestedEntry.deprecationRouting.targetModelId} is not in the catalog.`
        );
      }
    } else if (requestedEntry.deprecationRouting) {
      warnings.push(
        `${requestedEntry.id} is deprecated and will automatically route to ${requestedEntry.deprecationRouting.targetModelId} on ${requestedEntry.deprecationRouting.effectiveDate}.`
      );
    } else {
      warnings.push(`${requestedEntry.id} is marked deprecated.`);
    }
  } else if (requestedEntry.apiAvailability === "unavailable") {
    warnings.push(`${requestedEntry.id} is currently unavailable via the provider API.`);
  }

  // Context window check
  const totalRequestTokens = avgInputTokens + avgOutputTokens;
  if (
    activeEntry.contextWindowTokens !== null &&
    totalRequestTokens > activeEntry.contextWindowTokens
  ) {
    warnings.push(
      `Average request size (${totalRequestTokens.toLocaleString()} tokens) exceeds ${activeEntry.displayName}'s documented context window (${activeEntry.contextWindowTokens.toLocaleString()} tokens).`
    );
  }

  // Unknown pricing check
  if (
    activeEntry.pricingStatus === "unknown" ||
    activeEntry.inputPricePer1M === null ||
    activeEntry.outputPricePer1M === null
  ) {
    warnings.push(
      `Pricing for ${activeEntry.displayName} (${activeEntry.id}) is marked unknown; costs cannot be calculated reliably without inventing prices.`
    );
    return {
      requestedModelId: requestedEntry.id,
      effectiveModelId: activeEntry.id,
      effectiveDisplayName: activeEntry.displayName,
      provider: activeEntry.provider,
      tier: activeEntry.tier,
      pricingResolved: false,
      wasDeprecationRouted,
      scheduledPriceApplied: false,
      offPeakApplied: false,
      inputPricePer1M: null,
      outputPricePer1M: null,
      cachedInputPricePer1M: null,
      cacheWriteMultiplier: null,
      cacheWritePricePer1M: null,
      cacheStoragePricePer1MPerHour: null,
      implicitCachingMinPrefixTokens: null,
      cachingBatchCompatibility: "unknown",
      cachingBatchCompatibilityReason:
        "Model pricing is unknown; caching and batch compatibility cannot be evaluated.",
      batchPricingAvailable: false,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      batchDiscountRate: null,
      contextWindowTokens: activeEntry.contextWindowTokens,
      warnings,
      assumptions,
    };
  }

  let inputPricePer1M = activeEntry.inputPricePer1M;
  let outputPricePer1M = activeEntry.outputPricePer1M;
  let cachedInputPricePer1M = activeEntry.cachedInputPricePer1M;
  let batchInputPricePer1M = activeEntry.batchInputPricePer1M;
  let batchOutputPricePer1M = activeEntry.batchOutputPricePer1M;
  let scheduledPriceApplied = false;

  // Scheduled price transition (e.g., Gemini 3.8 Flash on 2027-01-01)
  if (
    activeEntry.scheduledPriceChange &&
    calculationDate >= activeEntry.scheduledPriceChange.effectiveDate
  ) {
    inputPricePer1M = activeEntry.scheduledPriceChange.inputPricePer1M;
    outputPricePer1M = activeEntry.scheduledPriceChange.outputPricePer1M;
    cachedInputPricePer1M = activeEntry.scheduledPriceChange.cachedInputPricePer1M;
    batchInputPricePer1M = activeEntry.scheduledPriceChange.batchInputPricePer1M;
    batchOutputPricePer1M = activeEntry.scheduledPriceChange.batchOutputPricePer1M;
    scheduledPriceApplied = true;
    assumptions.push(
      `Applied scheduled pricing effective ${activeEntry.scheduledPriceChange.effectiveDate} for ${activeEntry.displayName} ($${inputPricePer1M}/1M in, $${outputPricePer1M}/1M out).`
    );
  } else if (activeEntry.scheduledPriceChange) {
    assumptions.push(
      `Used introductory pricing for ${activeEntry.displayName} on ${calculationDate}; rates increase on ${activeEntry.scheduledPriceChange.effectiveDate}.`
    );
  }

  // Claude Haiku 5.5 prompt-length tier (> 100K input tokens)
  if (activeEntry.id === "claude-haiku-5-5" && avgInputTokens > 100_000) {
    inputPricePer1M = 0.5;
    outputPricePer1M = 2.5;
    cachedInputPricePer1M = 0.05;
    batchInputPricePer1M = 0.25;
    batchOutputPricePer1M = 1.25;
    assumptions.push(
      "Applied Claude Haiku 5.5 >100K prompt-length pricing tier ($0.50/1M input, $2.50/1M output, $0.05/1M cache read)."
    );
  }

  // DeepSeek Peak / Off-Peak blending
  let offPeakApplied = false;
  if (activeEntry.offPeakPricing) {
    if (offPeakTrafficPercent > 0) {
      inputPricePer1M = blendRate(
        inputPricePer1M,
        activeEntry.offPeakPricing.inputPricePer1M,
        offPeakTrafficPercent
      );
      outputPricePer1M = blendRate(
        outputPricePer1M,
        activeEntry.offPeakPricing.outputPricePer1M,
        offPeakTrafficPercent
      );
      if (
        cachedInputPricePer1M !== null &&
        activeEntry.offPeakPricing.cachedInputPricePer1M !== null
      ) {
        cachedInputPricePer1M = blendRate(
          cachedInputPricePer1M,
          activeEntry.offPeakPricing.cachedInputPricePer1M,
          offPeakTrafficPercent
        );
      }
      offPeakApplied = true;
      assumptions.push(
        `Applied ${offPeakTrafficPercent}% DeepSeek Off-Peak UTC discount (50% lower than Peak UTC rates).`
      );
    } else {
      assumptions.push(
        `Used DeepSeek Peak UTC pricing for ${activeEntry.displayName} (offPeakTrafficPercent = 0%).`
      );
    }
  }

  const batchPricingAvailable =
    activeEntry.batchPricing === "available" &&
    batchInputPricePer1M !== null &&
    batchOutputPricePer1M !== null;

  if (activeEntry.batchPricing === "unknown") {
    warnings.push(
      `Batch pricing for ${activeEntry.displayName} is unknown; batch optimization is excluded.`
    );
  }

  if (
    activeEntry.promptCaching === "unknown" ||
    (activeEntry.promptCaching === "available" && cachedInputPricePer1M === null)
  ) {
    warnings.push(
      `Cached input pricing for ${activeEntry.displayName} is unknown; prompt caching savings cannot be estimated.`
    );
  }

  const cachingModifiers = getCachingModifiers(
    activeEntry,
    inputPricePer1M,
    calculationDate
  );

  return {
    requestedModelId: requestedEntry.id,
    effectiveModelId: activeEntry.id,
    effectiveDisplayName: activeEntry.displayName,
    provider: activeEntry.provider,
    tier: activeEntry.tier,
    pricingResolved: true,
    wasDeprecationRouted,
    scheduledPriceApplied,
    offPeakApplied,
    inputPricePer1M,
    outputPricePer1M,
    cachedInputPricePer1M:
      activeEntry.promptCaching === "available" ? cachedInputPricePer1M : null,
    ...cachingModifiers,
    batchPricingAvailable,
    batchInputPricePer1M: batchPricingAvailable ? batchInputPricePer1M : null,
    batchOutputPricePer1M: batchPricingAvailable ? batchOutputPricePer1M : null,
    batchDiscountRate: batchPricingAvailable ? activeEntry.batchDiscountRate : null,
    contextWindowTokens: activeEntry.contextWindowTokens,
    warnings,
    assumptions,
  };
}
