# SpendLens – Deterministic Cost Engine Methodology

**Module:** `src/lib/engine/`  
**Types:** `src/types/engine.ts`  
**Schemas:** `src/lib/schemas/engine.ts`  
**Catalog Source:** `src/data/model-pricing.ts`

---

## 1. Core Principles

1. **100% Deterministic & Pure:** Every engine function is pure TypeScript with zero LLM calls, zero network I/O, zero browser/localStorage dependencies, and an explicit `calculationDate` (`YYYY-MM-DD`) rather than system clock lookups.
2. **Exact Fixed-Point Decimal Arithmetic (`money.ts`):** All USD amounts are computed using `BigInt` integer scaling at **$10^{-12}$ USD (picodollars)** before rounding half-up to **6 decimal places** at module outputs (`roundUsd`), avoiding IEEE-754 binary floating-point drift on sub-cent per-million token calculations. Percentages are rounded to **2 decimal places** (`roundPercent`).
3. **Zero Fabricated Pricing or Silent Defaults:** Missing pricing, unconfigured cache-write shares, and unconfigured cache-storage durations are **never** silently defaulted to `5%` or `$0`. Missing inputs mark the affected calculation `incomplete` or `unavailable` with explicit warnings.

---

## 2. Baseline Monthly & Annual Calculation (`calculate-base-cost.ts`)

For each workload:

$$\text{Monthly Input Tokens} = \text{monthlyRequests} \times \text{avgInputTokens}$$

$$\text{Monthly Output Tokens} = \text{monthlyRequests} \times \text{avgOutputTokens}$$

$$\text{Monthly Input Cost} = \frac{\text{Monthly Input Tokens}}{1{,}000{,}000} \times \text{effectiveInputPricePer1M}$$

$$\text{Monthly Output Cost} = \frac{\text{Monthly Output Tokens}}{1{,}000{,}000} \times \text{effectiveOutputPricePer1M}$$

$$\text{Total Monthly Cost} = \text{Monthly Input Cost} + \text{Monthly Output Cost}$$

$$\text{Total Annual Cost} = \text{Total Monthly Cost} \times 12$$

### Provider Pricing Conditions Handled (`resolve-model-pricing.ts`)
- **Scheduled Price Changes:** If `calculationDate >= scheduledPriceChange.effectiveDate`, the engine uses the scheduled input, output, cached, batch, and cache-storage rates (e.g., `gemini-3.8-flash` transitions from `$0.75 / $3.75` and `$0.50/1M/hr` storage to `$1.50 / $7.50` and `$1.00/1M/hr` storage on `2027-01-01`).
- **Deprecation Routing:** If a deprecated model (`gemini-4-argon`) has `calculationDate >= deprecationRouting.effectiveDate` (`2026-12-15`), pricing automatically resolves to `gemini-4-carbon` with an explicit warning.
- **Peak / Off-Peak Blending (DeepSeek):** Primary rates reflect Peak UTC hours. Using configurable `offPeakTrafficPercent` (`0–100`, default `0%`), effective rates blend linearly between Peak and `offPeakPricing` (`50%` lower).
- **Prompt-Length Tiering (`claude-haiku-5-5`):** When `avgInputTokens > 100,000`, the engine applies Anthropic's `>100K` tier (`$0.50/1M` input, `$2.50/1M` output, `$0.05/1M` cached, `$0.25/$1.25` batch).
- **Context Window Warnings:** Warns whenever `avgInputTokens + avgOutputTokens > contextWindowTokens`.

---

## 3. Prompt Caching Methodology (`calculate-caching-savings.ts`)

### Caching Fees Included by Provider
- **No Cache-Write or Storage Fees:**
  - **OpenAI (`gpt-6.2-astra`, `gpt-6.2-sol`):** Automatic prompt caching; only `cachedInputPricePer1M` applies.
  - **Google Gemini (`gemini-4-argon`, `gemini-4-carbon`):** Implicit caching only (`>= 4,096` shared prefix tokens per request; `$0` persistent storage fee).
  - **DeepSeek (`deepseek-v4-pro`, `deepseek-flash`):** Automatic context caching; only `cachedInputPricePer1M` applies.
  - **Together AI (`Qwen/Qwen4-Max`, `deepseek-ai/DeepSeek-V4.1-Flash`):** Automatic serverless caching; only `cachedInputPricePer1M` applies.
- **Cache-Write Fee Charged (No Storage Fee):**
  - **Anthropic (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`):** 5-minute TTL cache writes cost `1.25×` base input price (`$5.00`, `$2.50`, `$0.125` per 1M).
  - **OpenAI (`gpt-6-luna`):** Cache writes cost `$0.125/1M` (`1.25×` base input).
- **Cache-Storage Fee Charged:**
  - **Google Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite`):** Explicit context caching incurs hourly storage (`$0.50/1M/hr` in 2026 → `$1.00/1M/hr` in 2027 for `gemini-3.8-flash`; `$1.00/1M/hr` for `gemini-3.5-flash-lite`).

### Handling Missing Caching Information
- If a model has `cachedInputPricePer1M === null` or `promptCaching !== "available"`, caching returns `status: "unavailable"`, `isReliable: false`, `monthlySavings: 0`, and a warning.
- If a model charges a **cache-write fee** and `options.caching.cacheWriteShareOfRepeatedPrefix` is omitted (`undefined`), caching returns `status: "incomplete"`, `isReliable: false`, `monthlySavings: 0`, and an explicit warning instead of assuming a default write rate.
- If a model charges a **cache-storage fee** and `options.caching.cacheStorageHoursPerMonth` is omitted (`undefined`), caching returns `status: "incomplete"`, `isReliable: false`, `monthlySavings: 0`, and an explicit warning instead of assuming free storage.
- If repeated prefix tokens per request are below `4,096` on `gemini-4-argon`/`gemini-4-carbon`, implicit caching does not trigger (`status: "unavailable"`, `$0` savings).
- When all required inputs are present, `optimizedInputCost = uncachedInputCost + cacheReadCost + cacheWriteCost + cacheStorageCost`, and net savings are capped at `>= 0`.

---

## 4. Batch Processing, Downgrade, Routing & Meterline Discount

### Batch Processing (`calculate-batch-savings.ts`)
- Applies `batchInputPricePer1M` and `batchOutputPricePer1M` to `deferrable24hPercent` of requests only when `batchPricing === "available"` and batch rates are lower than standard rates.
- Never assumes a flat `50%` discount: Together AI's `0%` serverless batch discount yields `$0` savings and is not recommended; DeepSeek and `gemini-4-argon` (`unavailable`) and `gpt-6-luna` / `gemini-4-carbon` (`unknown`) yield `$0` savings with warnings where unknown.

### Model Downgrade (`calculate-model-downgrade.ts`)
- Evaluates all catalog entries and ranks up to `3` cheaper alternatives by ascending `monthlyEstimatedCost`.
- Excludes models that are deprecated/unavailable (`gemini-4-argon`), have `pricingStatus === "unknown"`, fall below `workload.qualityRequirement`, omit `workload.taskType`, or have a smaller `contextWindowTokens` than `avgInputTokens + avgOutputTokens`.

### Model Routing (`calculate-model-routing.ts`)
- Never invents a routing percentage (`defaultSplitPercent = 0%`).
- When an explicit split percentage is configured (`options.routing`), secondary model selection enforces **all** gates: `apiAvailability === "available"`, `pricingStatus === "verified"`, `tierRank >= secondaryMinQuality` (defaulting to `workload.qualityRequirement`), `supportedTaskTypes`, `contextWindowTokens`, and lower cost than the primary model.
- If an explicitly supplied `options.routing.secondaryModel` fails any check, routing is rejected with a specific explanation.

### Meterline Committed Capacity (`calculate-committed-capacity.ts`)
- Configurable via `options.committedCapacity` (`enabled: true`, `discountRate: 0.20`, optional `eligibleProviders`). Applied **once** to post-Stage-2 eligible spend.

---

## 5. Caching & Batch Compatibility Rules (Double-Counting Prevention)

| Provider | Stacking Compatibility | Official Documentation Evidence | Engine Behavior |
| :--- | :--- | :--- | :--- |
| **Anthropic** | **`supported`** | `claude.com` pricing docs explicitly state Message Batch API (`50%` off) stacks with Prompt Caching. | Applies caching to `100%` of traffic and applies `50%` Batch discount to cached/uncached input and output on the `deferrable24hPercent` slice. |
| **OpenAI** | **`unsupported`** | `openai.com` Batch API docs state batch requests are stateless and Prompt Caching discounts do not apply on Batch API requests. | Uses mutually exclusive buckets (`deferrable24hPercent` at Batch rates vs. remainder at real-time + caching, or `100%` caching if cheaper). |
| **DeepSeek** | **`unsupported`** | `api-docs.deepseek.com` provides no native Batch API. | Caching only (`$0` batch). |
| **Google Gemini** | **`unknown`** *(or `unsupported` on `gemini-4-argon`)* | `ai.google.dev` docs allow `cached_content` on batch at standard context caching rates without confirming stacked `50%`-off cached pricing across models. | Uses mutually exclusive buckets rather than guessing stacked rates. |
| **Mistral** | **`unknown`** | `docs.mistral.ai` documents Prompt Caching (`prompt_cache_key`) and Batch API (`50%` off) separately without confirmed stacked rate rules. | Uses mutually exclusive buckets rather than guessing stacked rates. |
| **Together AI** | **`unknown`** | `docs.together.ai/docs/batch-inference` notes serverless batch caching is best-effort and batch bills standard real-time rates (`0%` discount). | Uses mutually exclusive buckets (`0%` batch discount anyway). |

### Sequential Pipeline Order
1. **Stage 1 — Model Selection (Mutually Exclusive):** Configured Routing **or** Eligible Downgrade **or** Original Model.
2. **Stage 2 — Token Optimizations (On Active Model Rates):** Either stacked (Anthropic only when both complete) or mutually exclusive buckets.
3. **Stage 3 — Meterline Committed Capacity:** Applied once to remaining eligible spend.

---

## 6. Configurable Options & Incomplete Calculation Conditions

- **Configurable in `EngineOptions`:** `calculationDate`, `offPeakTrafficPercent`, `applyModelDowngrade`, `applyPromptCaching`, `applyBatchProcessing`, `applyModelRouting`, `maxAlternativesPerWorkload`, `routing` (`defaultSplitPercent`, `perWorkloadSplitPercent`, `splitPercentByTask`, `secondaryMinQuality`, `secondaryModel`), `caching` (`cacheWriteShareOfRepeatedPrefix`, `cacheStorageHoursPerMonth`), and `committedCapacity` (`enabled`, `discountRate`, `eligibleProviders`).
- **Calculations flagged incomplete:**
  1. `hasIncompletePricing: true` when any workload's base model has `pricingStatus: "unknown"`.
  2. `hasIncompleteCachingCalculations: true` when a workload has `repeatedPrefixPercent > 0` on a model that charges cache-write or cache-storage fees without the corresponding explicit `options.caching` parameter.
  3. Individual warnings emitted whenever base pricing, cached pricing, or batch pricing is `unknown`.
