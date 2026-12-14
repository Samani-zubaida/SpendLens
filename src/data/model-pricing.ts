import {
  ModelCatalogEntrySchema,
  type ModelCatalogEntry,
} from "@/lib/schemas/model";
import type { ProviderId } from "@/lib/schemas/provider";

export function validatePricingCatalog(
  entries: readonly unknown[]
): ModelCatalogEntry[] {
  const parsed = ModelCatalogEntrySchema.array().parse(entries);
  const seen = new Set<string>();

  for (const entry of parsed) {
    const key = `${entry.provider}:${entry.id}`;
    if (seen.has(key)) {
      throw new Error(
        `Duplicate model ID "${entry.id}" found for provider "${entry.provider}".`
      );
    }
    seen.add(key);
  }

  return parsed;
}

/**
 * Source-audited model pricing catalog for SpendLens.
 *
 * All pricing values are in USD per 1,000,000 (1M) tokens.
 * Unverified values or unsupported features are explicitly marked `null`,
 * `"unknown"`, or `"unavailable"` rather than guessed or represented as `0`.
 * Calculation logic lives separately in `src/lib/engine/`.
 */
export const MODEL_PRICING_CATALOG: readonly ModelCatalogEntry[] =
  validatePricingCatalog([
    // -------------------------------------------------------------------------
    // OpenAI
    // -------------------------------------------------------------------------
    {
      id: "gpt-6.2-astra",
      displayName: "GPT-6.2 Astra",
      provider: "openai",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 8.0,
      outputPricePer1M: 40.0,
      cachedInputPricePer1M: 0.4,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 4.0,
      batchOutputPricePer1M: 20.0,
      contextWindowTokens: 1_050_000,
      officialPricingUrl: "https://openai.com/api/pricing/",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "~1.05M context window (922K max input, 128K max output). Batch API offers 50% off standard rates ($4.00 in / $20.00 out / $0.20 cached). Fast/Ultrafast tiers scale 3x-6x; regional data residency adds ~10%.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "gpt-6.2-sol",
      displayName: "GPT-6.2 Sol",
      provider: "openai",
      tier: "balanced",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 2.0,
      outputPricePer1M: 10.0,
      cachedInputPricePer1M: 0.1,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 1.0,
      batchOutputPricePer1M: 5.0,
      contextWindowTokens: 1_050_000,
      officialPricingUrl: "https://openai.com/api/pricing/",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "~1.05M context window (128K max output). Batch API offers 50% off standard rates ($1.00 in / $5.00 out / $0.05 cached). Speed tiers and regional residency carry multipliers.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "gpt-6-luna",
      displayName: "GPT-6 Luna",
      provider: "openai",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.1,
      outputPricePer1M: 0.5,
      cachedInputPricePer1M: 0.01,
      promptCaching: "available",
      batchPricing: "unknown",
      batchDiscountRate: null,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      contextWindowTokens: 1_050_000,
      officialPricingUrl: "https://openai.com/api/pricing/",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1,050,000 context window (128K max output). Prompt cache writes cost $0.125/1M. Official openai.com batch table snippet did not print gpt-6-luna batch rates (marked unknown rather than relying on third-party aggregators).",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "rag_qa",
      ],
      isOpenWeight: false,
    },

    // -------------------------------------------------------------------------
    // Anthropic
    // -------------------------------------------------------------------------
    {
      id: "claude-opus-5-5",
      displayName: "Claude Opus 5.5",
      provider: "anthropic",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 4.0,
      outputPricePer1M: 20.0,
      cachedInputPricePer1M: 0.2,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 2.0,
      batchOutputPricePer1M: 10.0,
      contextWindowTokens: 1_000_000,
      officialPricingUrl:
        "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1M context / 128K max output. Cache writes cost $5.00/1M (5-min TTL) or $8.00/1M (1-hr TTL). Thinking tokens billed at output rate. Message Batch API offers 50% off and stacks with caching. US-only inference adds 1.1x multiplier.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "claude-sonnet-5-5",
      displayName: "Claude Sonnet 5.5",
      provider: "anthropic",
      tier: "balanced",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 2.0,
      outputPricePer1M: 10.0,
      cachedInputPricePer1M: 0.1,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 1.0,
      batchOutputPricePer1M: 5.0,
      contextWindowTokens: 1_000_000,
      officialPricingUrl:
        "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1M context / 128K max output. 5-min cache write is $2.50/1M. Thinking tokens billed at output rate. Message Batch API offers 50% off and stacks with caching. US-only inference adds 1.1x multiplier.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "claude-haiku-5-5",
      displayName: "Claude Haiku 5.5",
      provider: "anthropic",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.1,
      outputPricePer1M: 0.5,
      cachedInputPricePer1M: 0.01,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.05,
      batchOutputPricePer1M: 0.25,
      contextWindowTokens: 1_000_000,
      officialPricingUrl:
        "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1M context / 128K max output. Base rates apply to prompts <= 100K tokens (cache read $0.01/1M; 5-min cache write $0.125/1M). Prompts > 100K tokens move to $0.50 input / $2.50 output / $0.05 cache read. Message Batch API offers 50% off.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
      ],
      isOpenWeight: false,
    },

    // -------------------------------------------------------------------------
    // Google Gemini
    // -------------------------------------------------------------------------
    {
      id: "gemini-4-carbon",
      displayName: "Gemini 4 Carbon",
      provider: "google",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 4.0,
      outputPricePer1M: 20.0,
      cachedInputPricePer1M: 0.2,
      promptCaching: "available",
      batchPricing: "unknown",
      batchDiscountRate: null,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      contextWindowTokens: 1_048_576,
      officialPricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Active flagship destination model (also receives routed gemini-4-argon traffic starting 2026-12-15). Unified 1,048,576 token context window; paid tier only. Implicit context caching ($0.20/1M). Thinking tokens billed as output. Official Batch API pricing not confirmed for this model (marked unknown).",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "gemini-4-argon",
      displayName: "Gemini 4 Argon (Deprecated)",
      provider: "google",
      tier: "high",
      apiAvailability: "deprecated",
      deprecationRouting: {
        effectiveDate: "2026-12-15",
        targetModelId: "gemini-4-carbon",
        note: "Deprecated model; effective 2026-12-15 all requests automatically route to gemini-4-carbon at Gemini 4 Carbon rates ($4.00 in / $20.00 out).",
      },
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 4.0,
      outputPricePer1M: 20.0,
      cachedInputPricePer1M: 0.2,
      promptCaching: "available",
      batchPricing: "unavailable",
      batchDiscountRate: null,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      contextWindowTokens: null,
      officialPricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Deprecated model scheduled to route automatically to gemini-4-carbon starting 2026-12-15. Paid tier only (was $2.00/$10.00 through 2026-11-30). Implicit caching only ($0.20/1M for prefixes >= 4,096 tokens; no storage fees). Batch API is unsupported.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "gemini-3.8-flash",
      displayName: "Gemini 3.8 Flash",
      provider: "google",
      tier: "balanced",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.75,
      outputPricePer1M: 3.75,
      cachedInputPricePer1M: 0.075,
      scheduledPriceChange: {
        effectiveDate: "2027-01-01",
        inputPricePer1M: 1.5,
        outputPricePer1M: 7.5,
        cachedInputPricePer1M: 0.15,
        batchInputPricePer1M: 0.75,
        batchOutputPricePer1M: 3.75,
        note: "Introductory pricing applies through 2026-12-31; standard rates begin 2027-01-01.",
      },
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.375,
      batchOutputPricePer1M: 1.875,
      contextWindowTokens: 1_048_576,
      officialPricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1,048,576 context / 65,536 max output. Introductory paid rates ($0.75 in / $3.75 out; Batch $0.375 in / $1.875 out) run through 2026-12-31 before moving to $1.50 in / $7.50 out (Batch $0.75 / $3.75) on 2027-01-01. Cache storage is $0.50/1M/hr ($1.00 starting 2027-01-01). Thinking tokens billed at output rate.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "gemini-3.5-flash-lite",
      displayName: "Gemini 3.5 Flash-Lite",
      provider: "google",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.3,
      outputPricePer1M: 2.5,
      cachedInputPricePer1M: null,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.15,
      batchOutputPricePer1M: 1.25,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "1M input context / 64K max output. Paid tier rates shown (rate-limited free tier also exists). Batch API offers 50% off ($0.15 in / $1.25 out). Cache storage is $1.00/1M/hr; exact cache-read token price marked unknown. Thinking tokens billed at output rate.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "rag_qa",
      ],
      isOpenWeight: false,
    },

    // -------------------------------------------------------------------------
    // Mistral
    // -------------------------------------------------------------------------
    {
      id: "mistral-large-4",
      displayName: "Mistral Large 4",
      provider: "mistral",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.7,
      outputPricePer1M: 2.1,
      cachedInputPricePer1M: 0.07,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.35,
      batchOutputPricePer1M: 1.05,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://mistral.ai/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Sparse MoE flagship (1M context). Global standard endpoint pricing in USD (EUR also offered). Batch API provides 50% off across La Plateforme models ($0.35 in / $1.05 out). Regional EU endpoints add +10%; priority tier ~1.75x.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: true,
    },
    {
      id: "mistral-medium-3-5",
      displayName: "Mistral Medium 3.5",
      provider: "mistral",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 1.5,
      outputPricePer1M: 7.5,
      cachedInputPricePer1M: null,
      promptCaching: "unknown",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.75,
      batchOutputPricePer1M: 3.75,
      contextWindowTokens: 256_000,
      officialPricingUrl: "https://mistral.ai/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Frontier-class dense multimodal model (256K context; priced above sparse MoE Mistral Large 4). Batch API provides 50% off across La Plateforme models ($0.75 in / $3.75 out). Cached input pricing was dash-marked (unavailable/unlisted -> marked unknown). Regional EU endpoints add +10%.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "mistral-small-2603",
      displayName: "Mistral Small 4",
      provider: "mistral",
      tier: "balanced",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.15,
      outputPricePer1M: 0.6,
      cachedInputPricePer1M: null,
      promptCaching: "unknown",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.075,
      batchOutputPricePer1M: 0.3,
      contextWindowTokens: 256_000,
      officialPricingUrl: "https://mistral.ai/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Hybrid instruct-and-reasoning MoE model (256K context). Global standard pricing. Batch API provides 50% off ($0.075 in / $0.30 out). Cached input cell was dash-marked in official mistral.ai table (marked unknown).",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "ministral-3b-2512",
      displayName: "Ministral 3 (3B)",
      provider: "mistral",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.1,
      outputPricePer1M: 0.1,
      cachedInputPricePer1M: null,
      promptCaching: "unknown",
      batchPricing: "available",
      batchDiscountRate: 0.5,
      batchInputPricePer1M: 0.05,
      batchOutputPricePer1M: 0.05,
      contextWindowTokens: 256_000,
      officialPricingUrl: "https://mistral.ai/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Compact edge/API model (256K context). Batch API provides 50% off across La Plateforme models ($0.05 in / $0.05 out). Cached input cell was dash-marked in official mistral.ai table (marked unknown).",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "rag_qa",
      ],
      isOpenWeight: false,
    },

    // -------------------------------------------------------------------------
    // DeepSeek (Official API publishes 2 active models)
    // -------------------------------------------------------------------------
    {
      id: "deepseek-v4-pro",
      displayName: "DeepSeek V4 Pro",
      provider: "deepseek",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 1.32,
      outputPricePer1M: 3.96,
      cachedInputPricePer1M: 0.044,
      offPeakPricing: {
        inputPricePer1M: 0.66,
        outputPricePer1M: 1.98,
        cachedInputPricePer1M: 0.022,
        scheduleNote:
          "Off-peak (50% off) applies outside 01:00-04:00 and 06:00-10:00 UTC Mon-Fri, and all day on weekends and Chinese public holidays.",
      },
      promptCaching: "available",
      batchPricing: "unavailable",
      batchDiscountRate: null,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://api-docs.deepseek.com/quick_start/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "API ID deepseek-v4-pro is served by internal backend DeepSeek-V4-Pro-0813 (1M context, 384K max output). Primary rates reflect Peak UTC hours; Off-Peak is 50% lower ($0.66 in / $1.98 out / $0.022 cached). Automatic caching enabled. No native Batch API.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },
    {
      id: "deepseek-flash",
      displayName: "DeepSeek Flash (V4.1-Flash)",
      provider: "deepseek",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.3,
      outputPricePer1M: 1.2,
      cachedInputPricePer1M: 0.006,
      offPeakPricing: {
        inputPricePer1M: 0.15,
        outputPricePer1M: 0.6,
        cachedInputPricePer1M: 0.003,
        scheduleNote:
          "Off-peak (50% off) applies outside 01:00-04:00 and 06:00-10:00 UTC Mon-Fri, and all day on weekends and Chinese public holidays.",
      },
      promptCaching: "available",
      batchPricing: "unavailable",
      batchDiscountRate: null,
      batchInputPricePer1M: null,
      batchOutputPricePer1M: null,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://api-docs.deepseek.com/quick_start/pricing",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "API ID deepseek-flash is served by internal backend DeepSeek-V4.1-Flash-1017 (1M context, 384K max output). Primary rates reflect Peak UTC hours; Off-Peak is 50% lower ($0.15 in / $0.60 out / $0.003 cached). DeepSeek publishes two active API models (no separate mid-tier model). No native Batch API.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: false,
    },

    // -------------------------------------------------------------------------
    // Together AI (Hosted Open-Weight Models)
    // -------------------------------------------------------------------------
    {
      id: "Qwen/Qwen4-Max",
      displayName: "Qwen4 Max (Together Serverless)",
      provider: "together",
      tier: "high",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 1.425,
      outputPricePer1M: 4.275,
      cachedInputPricePer1M: 0.07125,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0,
      batchInputPricePer1M: 1.425,
      batchOutputPricePer1M: 4.275,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://docs.together.ai/docs/serverless-models",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Global serverless rate (1M context). Together AI Batch API bills standard serverless models at real-time per-token rates (0% batch discount; 50% discount applies only to designated audio models). US-only geo-pinned endpoint adds +25%.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: true,
    },
    {
      id: "deepseek-ai/DeepSeek-V4.1-Flash",
      displayName: "DeepSeek V4.1 Flash (Together Serverless)",
      provider: "together",
      tier: "balanced",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.3,
      outputPricePer1M: 1.2,
      cachedInputPricePer1M: 0.006,
      promptCaching: "available",
      batchPricing: "available",
      batchDiscountRate: 0,
      batchInputPricePer1M: 0.3,
      batchOutputPricePer1M: 1.2,
      contextWindowTokens: 1_000_000,
      officialPricingUrl: "https://docs.together.ai/docs/serverless-models",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Global serverless FP8 rate (1M context; Spot variant listed separately at $0.20 in / $0.80 out). Together AI Batch API bills standard serverless models at real-time rates (0% batch discount). US-only geo-pinned endpoint adds +25%.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
        "agentic_multistep",
      ],
      isOpenWeight: true,
    },
    {
      id: "Qwen/Qwen3.5-9B",
      displayName: "Qwen 3.5 9B (Together Serverless)",
      provider: "together",
      tier: "economical",
      apiAvailability: "available",
      pricingStatus: "verified",
      currency: "USD",
      pricingUnit: "per_1m_tokens",
      inputPricePer1M: 0.17,
      outputPricePer1M: 0.25,
      cachedInputPricePer1M: null,
      promptCaching: "unknown",
      batchPricing: "available",
      batchDiscountRate: 0,
      batchInputPricePer1M: 0.17,
      batchOutputPricePer1M: 0.25,
      contextWindowTokens: 262_144,
      officialPricingUrl: "https://docs.together.ai/docs/serverless-models",
      verifiedAt: "2026-12-11",
      pricingConditions:
        "Global serverless rate; 262,144 token context window. Together AI Batch API bills standard serverless models at real-time rates (0% batch discount). Prompt caching availability not confirmed for this model ID. US-only geo-pinned endpoint adds +25%.",
      supportedTaskTypes: [
        "chat",
        "classification_extraction",
        "summarization",
        "code_generation",
        "rag_qa",
      ],
      isOpenWeight: true,
    },
  ]);

export function getModelById(
  provider: ProviderId,
  modelId: string
): ModelCatalogEntry | undefined {
  return MODEL_PRICING_CATALOG.find(
    (model) => model.provider === provider && model.id === modelId
  );
}

export function getModelsByProvider(
  provider: ProviderId
): ModelCatalogEntry[] {
  return MODEL_PRICING_CATALOG.filter((model) => model.provider === provider);
}

export function isValidProviderModel(
  provider: ProviderId,
  modelId: string
): boolean {
  return getModelById(provider, modelId) !== undefined;
}
