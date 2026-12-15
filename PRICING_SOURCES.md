# SpendLens — Official Model Pricing Sources & Evidence Audit

- **Catalog Source of Truth:** [`src/data/model-pricing.ts`](src/data/model-pricing.ts)
- **Catalog Verification Date (`verifiedAt`):** `2026-12-11` (recorded on all 19 catalog entries)
- **Primary-Source Evidence Audit Date:** `2026-12-15`
- **Currency & Pricing Unit:** **USD per 1,000,000 (1M) tokens** (`currency: "USD"`, `pricingUnit: "per_1m_tokens"`)
- **Coverage:** **6 providers**, **19 model catalog entries**

---

## 1. Evidence Categories Used in This Audit

SpendLens separates pricing facts strictly into three categories:

1. **Officially verified:** The exact API model identifier and the catalog's listed rates/rules match an official first-party provider documentation or pricing page inspected directly during the `2026-12-15` audit.
2. **Catalog configured, not independently verified:** A numeric value, fee omission, or engine rule exists in SpendLens (`src/data/model-pricing.ts` or `resolve-model-pricing.ts`) that differs from, is omitted by, or cannot be confirmed from official first-party provider documentation.
3. **Unknown / unavailable:** A price or feature is explicitly stored in SpendLens as `null` (`"unknown"`) or `"unavailable"` (either because the provider does not offer it, official per-model numbers were omitted when recorded, or SpendLens intentionally preserves `"unknown"` rather than assuming a rate).

---

## 2. Complete Catalog Pricing Reference (19 Models / 6 Providers)

All prices below reflect the actual values stored in [`src/data/model-pricing.ts`](src/data/model-pricing.ts) (`verifiedAt: "2026-12-11"`) paired with the direct first-party source evidence checked on `2026-12-15`. Cache storage fees are in **USD per 1,000,000 cached tokens per hour**.

| Provider | API Model ID | Display Name | Input ($/1M) | Output ($/1M) | Cache Read ($/1M) | Cache Write / Storage Rule | Batch Pricing ($ In / $ Out, Discount) | Schedule / Tier / Lifecycle | Official Primary Source URL(s) | Evidence Category (`2026-12-15`) |
|---|---|---|---|---|---|---|---|---|---|---|
| **OpenAI** | `gpt-6.2-astra` | GPT-6.2 Astra | `$8.00` | `$40.00` | `$0.40` | Engine: `null` write fee (`$0/hr`) vs. OpenAI docs `$10.00` (30m) / `$20.00` (12h) | `$4.00` / `$20.00` (`50%` off) | Available | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) | **Officially verified** (ID, std, cache read, batch); cache-write omission & stateless-batch stacking rule: **Catalog configured, not independently verified** |
| **OpenAI** | `gpt-6.2-sol` | GPT-6.2 Sol | `$2.00` | `$10.00` | `$0.10` | Engine: `null` write fee (`$0/hr`) vs. OpenAI docs `$2.50` (30m) / `$5.00` (12h) | `$1.00` / `$5.00` (`50%` off) | Available | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) | **Officially verified** (ID, std, cache read, batch); cache-write omission & stateless-batch stacking rule: **Catalog configured, not independently verified** |
| **OpenAI** | `gpt-6-luna` | GPT-6 Luna | `$0.10` | `$0.50` | `$0.01` | **`$0.125/1M`** 30m write (`1.25x`); `$0/hr` | `unknown` (`null` in catalog; official dev docs list `$0.05/$0.25`) | Available | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) | **Officially verified** (ID, std, cache read, 30m write); catalog Batch: **Unknown / unavailable** |
| **Anthropic** | `claude-opus-5-5` | Claude Opus 5.5 | `$4.00` | `$20.00` | `$0.20` | **`$5.00/1M`** 5-min write (`1.25x`; `$8.00` 1-hr TTL) | `$2.00` / `$10.00` (`50%` off) | Available | [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [models](https://platform.claude.com/docs/en/models/overview), [batch](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | **Officially verified** (ID, std, cache read/write, batch, stacking) |
| **Anthropic** | `claude-sonnet-5-5` | Claude Sonnet 5.5 | `$2.00` | `$10.00` | `$0.10` | **`$2.50/1M`** 5-min write (`1.25x`; `$4.00` 1-hr TTL) | `$1.00` / `$5.00` (`50%` off) | Available | [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [models](https://platform.claude.com/docs/en/models/overview), [batch](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | **Officially verified** (ID, std, cache read/write, batch, stacking) |
| **Anthropic** | `claude-haiku-5-5` | Claude Haiku 5.5 | `$0.10` (`<=100K`) | `$0.50` (`<=100K`) | `$0.01` (`<=100K`) | **`$0.125/1M`** (`<=100K`) / **`$0.625/1M`** (`>100K`) 5-min write | `$0.05` / `$0.25` (`50%` off `<=100K`) | **`>100K` tier:** `$0.50/$2.50/$0.05` read, `$0.25/$1.25` batch | [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [models](https://platform.claude.com/docs/en/models/overview), [batch](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | **Officially verified** (ID, both context tiers, cache read/write, batch, stacking) |
| **Google Gemini** | `gemini-4-carbon` | Gemini 4 Carbon | `$4.00` | `$20.00` | `$0.20` | Implicit cache only; engine min prefix `4,096` tokens, `$0/hr` | `unknown` (`null` in catalog; official page lists `$2.00/$10.00`) | Available (Paid tier) | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) | **Officially verified** (ID, std, `$0.20` implicit cache); `4,096` min-prefix rule: **Catalog configured, not independently verified**; catalog Batch: **Unknown / unavailable** |
| **Google Gemini** | `gemini-4-argon` | Gemini 4 Argon (Deprecated) | `$4.00` | `$20.00` | `$0.20` | Implicit cache only; engine min prefix `4,096` tokens, `$0/hr` | `unavailable` (`null` in catalog; official page lists `$2.00/$10.00`) | **Deprecated;** routes to `gemini-4-carbon` on `2026-12-15` | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) | **Officially verified** (ID, deprecation, `2026-12-15` routing, std, `$0.20` implicit cache); `4,096` min-prefix rule: **Catalog configured, not independently verified**; catalog Batch: **Unknown / unavailable** |
| **Google Gemini** | `gemini-3.8-flash` | Gemini 3.8 Flash | `$0.75` (2026) | `$3.75` (2026) | `$0.075` (2026) | `$0` write; **`$0.50/1M/hr`** storage (2026) | `$0.375` / `$1.875` (`50%` off, 2026) | **Scheduled `2027-01-01`:** `$1.50/$7.50/$0.15`, batch `$0.75/$3.75`, `$1.00/hr` | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) | **Officially verified** (ID, 2026 intro rates, `2027-01-01` schedule, storage, batch) |
| **Google Gemini** | `gemini-3.5-flash-lite` | Gemini 3.5 Flash-Lite | `$0.30` | `$2.50` | `unknown` (`null` in catalog; official page lists `$0.03`) | `$0` write; **`$1.00/1M/hr`** storage | `$0.15` / `$1.25` (`50%` off) | Available (`promptCaching: "available"`) | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) | **Officially verified** (ID, std, storage, batch); catalog Cache Read: **Unknown / unavailable** |
| **Mistral** | `mistral-large-4` | Mistral Large 4 | `$0.70` | `$2.10` | `$0.07` | No write fee; `$0/hr` | `$0.35` / `$1.05` (`50%` off) | Available (open-weight) | [mistral-large-4-0](https://docs.mistral.ai/models/mistral-large-4-0), [batch](https://docs.mistral.ai/inference/batch-processing), [pricing](https://mistral.ai/pricing/) | **Officially verified** (ID, std, cached input, 50% batch discount) |
| **Mistral** | `mistral-medium-3-5` | Mistral Medium 3.5 | `$1.50` | `$7.50` | `unknown` (`null`; unlisted on card) | Unlisted cached rate blocks caching calc | `$0.75` / `$3.75` (`50%` off) | Available (`256K` ctx) | [mistral-medium-3-5-26-04](https://docs.mistral.ai/models/mistral-medium-3-5-26-04), [batch](https://docs.mistral.ai/inference/batch-processing), [pricing](https://mistral.ai/pricing/) | **Officially verified** (ID, std `$1.50/$7.50`, 50% batch discount); Cache Read: **Unknown / unavailable** |
| **Mistral** | `mistral-small-2603` | Mistral Small 4 | `$0.15` | `$0.60` | `unknown` (`null`; unlisted on card) | Unlisted cached rate blocks caching calc | `$0.075` / `$0.30` (`50%` off) | Available (`256K` ctx) | [mistral-small-4-0-26-03](https://docs.mistral.ai/models/mistral-small-4-0-26-03), [batch](https://docs.mistral.ai/inference/batch-processing), [pricing](https://mistral.ai/pricing/) | **Officially verified** (ID, std `$0.15/$0.60`, 50% batch discount); Cache Read: **Unknown / unavailable** |
| **Mistral** | `ministral-3b-2512` | Ministral 3 (3B) | `$0.10` | `$0.10` | `unknown` (`null`; unlisted on card) | Unlisted cached rate blocks caching calc | `$0.05` / `$0.05` (`50%` off) | Available (`256K` ctx) | [ministral-3-3b-25-12](https://docs.mistral.ai/models/ministral-3-3b-25-12), [batch](https://docs.mistral.ai/inference/batch-processing), [pricing](https://mistral.ai/pricing/) | **Officially verified** (ID, std `$0.10/$0.10`, 50% batch discount); Cache Read: **Unknown / unavailable** |
| **DeepSeek** | `deepseek-v4-pro` | DeepSeek V4 Pro | `$1.32` (Peak) | `$3.96` (Peak) | `$0.044` (Peak) | Automatic prefix cache (`$0` write/storage) | `unavailable` (`null`) | **Off-Peak UTC (50%):** `$0.66/$1.98/$0.022` | [api-docs.deepseek.com/.../pricing/](https://api-docs.deepseek.com/quick_start/pricing/) | **Officially verified** (ID, peak/off-peak rates, UTC windows & holidays); Batch: **Unknown / unavailable** |
| **DeepSeek** | `deepseek-flash` | DeepSeek Flash (V4.1-Flash) | `$0.30` (Peak) | `$1.20` (Peak) | `$0.006` (Peak) | Automatic prefix cache (`$0` write/storage) | `unavailable` (`null`) | **Off-Peak UTC (50%):** `$0.15/$0.60/$0.003` | [api-docs.deepseek.com/.../pricing/](https://api-docs.deepseek.com/quick_start/pricing/) | **Officially verified** (ID, peak/off-peak rates, UTC windows & holidays); Batch: **Unknown / unavailable** |
| **Together AI** | `Qwen/Qwen4-Max` | Qwen4 Max (Together Serverless) | `$1.425` | `$4.275` | `$0.07125` | No write fee; `$0/hr` | `$1.425` / `$4.275` (`0%` discount) | Available (open-weight, Serverless) | [serverless/models](https://docs.together.ai/docs/serverless/models), [batch/overview](https://docs.together.ai/docs/inference/batch/overview) | **Officially verified** (ID & `0%` batch rule); Token prices (`$1.425/$4.275/$0.07125` vs. official `$1.50/$4.50/$0.075`): **Catalog configured, not independently verified** |
| **Together AI** | `deepseek-ai/DeepSeek-V4.1-Flash` | DeepSeek V4.1 Flash (Together Serverless) | `$0.30` | `$1.20` | `$0.006` | No write fee; `$0/hr` | `$0.30` / `$1.20` (`0%` discount) | Available (open-weight, Serverless) | [serverless/models](https://docs.together.ai/docs/serverless/models), [batch/overview](https://docs.together.ai/docs/inference/batch/overview) | **Officially verified** (ID, std, cache read, `0%` batch rule) |
| **Together AI** | `Qwen/Qwen3.5-9B` | Qwen 3.5 9B (Together Serverless) | `$0.17` | `$0.25` | `unknown` (`null`; `-` in Together table) | Unlisted cached rate blocks caching calc | `$0.17` / `$0.25` (`0%` discount) | Available (open-weight, Serverless) | [serverless/models](https://docs.together.ai/docs/serverless/models), [batch/overview](https://docs.together.ai/docs/inference/batch/overview) | **Officially verified** (ID, std, `0%` batch rule); Cache Read: **Unknown / unavailable** |

> [!NOTE]
> The catalog field `officialPricingUrl` in `src/data/model-pricing.ts` stores canonical provider entry URLs (for example `https://openai.com/api/pricing/`, `https://ai.google.dev/gemini-api/docs/pricing`, `https://docs.together.ai/docs/serverless-models`). Several providers redirect or split developer tables across companion documentation URLs (`developers.openai.com/api/docs/pricing`, `aistudio.google.com/docs/pricing`, `docs.mistral.ai/models/...`, `docs.together.ai/docs/serverless/models`), which are linked directly in the table above alongside exact evidence scope.

---

## 3. Explicit Discrepancy Investigations (`2026-12-15` Audit)

1. **OpenAI `gpt-6-luna` Batch Pricing (`unknown` in catalog vs. published in OpenAI developer docs) and `gpt-6.2-*` Cache-Write Fees:**
   - **Why `batchPricing` is `"unknown"` in SpendLens:** Line 124 of [`src/data/model-pricing.ts`](src/data/model-pricing.ts#L123-L124) records that the marketing snippet originally inspected at `https://openai.com/api/pricing/` did not print `gpt-6-luna` batch rows, so the catalog marked Batch `"unknown"` (`null`) rather than importing third-party aggregator numbers.
   - **What direct primary docs show:** [`https://developers.openai.com/api/docs/pricing`](https://developers.openai.com/api/docs/pricing) publishes `gpt-6-luna` under the **Batch/Flex** pane at **`$0.05` input / `$0.25` output / `$0.005` cached input / `$0.0625` 30m write** (matching the 50% Batch discount seen on `gpt-6.2-astra` and `gpt-6.2-sol`). SpendLens intentionally preserves `batchPricing: "unknown"` until a catalog update is approved.
   - **Additional OpenAI discrepancy (`30m write` fees on `gpt-6.2-astra` and `gpt-6.2-sol`):** `developers.openai.com/api/docs/pricing` lists 30-minute and 12-hour prompt-cache write prices for **all three** OpenAI models (`gpt-6.2-astra`: `$10.00` / `$20.00`; `gpt-6.2-sol`: `$2.50` / `$5.00`; `gpt-6-luna`: `$0.125` / `$0.25`). In SpendLens, [`getCachingModifiers`](src/lib/engine/resolve-model-pricing.ts#L53-L63) currently models the `1.25x` write fee only on `gpt-6-luna` and leaves `cacheWriteMultiplier: null` for `gpt-6.2-astra` and `gpt-6.2-sol` (**Catalog configured, not independently verified**). SpendLens also treats OpenAI Batch and Prompt Caching as mutually exclusive (`cachingBatchCompatibility: "unsupported"`), whereas `developers.openai.com/api/docs/pricing` includes a `Cached input` column under `Batch/Flex`.
2. **Google Gemini `gemini-4-carbon` and `gemini-4-argon` Implicit Caching & Batch Pricing:**
   - **Implicit Caching:** [`https://aistudio.google.com/docs/pricing`](https://aistudio.google.com/docs/pricing) (redirect target of `ai.google.dev/gemini-api/docs/pricing`) confirms Paid Tier `$4.00/1M` input, `$20.00/1M` output, and `$0.20/1M` Context caching with *"Implicit caching only (explicit caching is not supported)"* for both `gemini-4-carbon` and `gemini-4-argon`, plus `gemini-4-argon` deprecation effective **`2026-12-15`** routing automatically to `gemini-4-carbon`. SpendLens's `4,096`-token minimum prefix threshold in `getCachingModifiers` is a **Catalog configured, not independently verified** rule not stated verbatim on that pricing block.
   - **Batch Discrepancy:** Google's `https://aistudio.google.com/docs/pricing` page publishes a **Batch** tab for both `gemini-4-carbon` and `gemini-4-argon` at **`$2.00/1M` input, `$10.00/1M` output, and `$0.10/1M` implicit caching**. SpendLens preserves `batchPricing: "unknown"` (`null`) on `gemini-4-carbon` and `batchPricing: "unavailable"` (`null`) on `gemini-4-argon`, classifying both catalog Batch slots as **Unknown / unavailable**.
   - **`gemini-3.5-flash-lite` Caching Discrepancy:** Google's `https://aistudio.google.com/docs/pricing` page lists `$0.03/1M` context caching (`$0.015/1M` Batch caching) and `$1.00/1M/hr` storage alongside `$0.30/$2.50` standard and `$0.15/$1.25` Batch rates. SpendLens confirms standard, storage, and Batch rates, while preserving `cachedInputPricePer1M: null` (**Unknown / unavailable**).
3. **Mistral `mistral-medium-3-5`, `mistral-small-2603`, `ministral-3b-2512`, and `mistral-large-4` Official Sources:**
   - Direct inspection of Mistral's official documentation confirms all four API model IDs and their standard input/output prices in first-party model card payloads (not merely third-party directories):
     - `mistral-large-4` at [`https://docs.mistral.ai/models/mistral-large-4-0`](https://docs.mistral.ai/models/mistral-large-4-0): `$0.70` input / `$0.07` cached input / `$2.10` output.
     - `mistral-medium-3-5` at [`https://docs.mistral.ai/models/mistral-medium-3-5-26-04`](https://docs.mistral.ai/models/mistral-medium-3-5-26-04): `$1.50` input / `$7.50` output (no `inputCached` rate published).
     - `mistral-small-2603` at [`https://docs.mistral.ai/models/mistral-small-4-0-26-03`](https://docs.mistral.ai/models/mistral-small-4-0-26-03): `$0.15` input / `$0.60` output (no `inputCached` rate published).
     - `ministral-3b-2512` at [`https://docs.mistral.ai/models/ministral-3-3b-25-12`](https://docs.mistral.ai/models/ministral-3-3b-25-12): `$0.10` input / `$0.10` output (no `inputCached` rate published).
   - [`https://docs.mistral.ai/inference/batch-processing`](https://docs.mistral.ai/inference/batch-processing) and [`https://mistral.ai/pricing/`](https://mistral.ai/pricing/) confirm a **50% discount** for asynchronous Batch processing, supporting the Batch prices across all four Mistral models. Cache-read pricing for `mistral-medium-3-5`, `mistral-small-2603`, and `ministral-3b-2512` stays `null` (**Unknown / unavailable**) because their official cards omit `inputCached` rates.
4. **Together AI `Qwen/Qwen4-Max` Catalog Rates vs. Official Together AI Serverless Table:**
   - [`https://docs.together.ai/docs/serverless/models`](https://docs.together.ai/docs/serverless/models) confirms exact model ID `Qwen/Qwen4-Max` (`1000000` context), but lists **`$1.50` input / `$0.075` cached input / `$4.50` output**.
   - SpendLens configures **`$1.425` input / `$0.07125` cached input / `$4.275` output** (matching third-party router-adjusted pricing, 5% below Together AI's published rate). These three `Qwen/Qwen4-Max` numeric rates are therefore **Catalog configured, not independently verified** against Together AI's official list, and are intentionally preserved as stored in `src/data/model-pricing.ts`.
   - By contrast, `deepseek-ai/DeepSeek-V4.1-Flash` (`$0.30` / `$0.006` cached / `$1.20`) and `Qwen/Qwen3.5-9B` (`$0.17` / `-` cached / `$0.25`) match Together AI's official serverless table verbatim.
5. **Together AI `0%` Batch Discount Rule:**
   - [`https://docs.together.ai/docs/inference/batch/overview`](https://docs.together.ai/docs/inference/batch/overview) (redirect target of `docs.together.ai/docs/batch-inference`) explicitly lists only two audio models for 50% batch discounts (`openai/whisper-large-v3` and `nvidia/parakeet-tdt-0.6b-v3`) and states: *"Models not listed run at standard rates."*
   - Therefore, SpendLens's `batchDiscountRate: 0` on `Qwen/Qwen4-Max`, `deepseek-ai/DeepSeek-V4.1-Flash`, and `Qwen/Qwen3.5-9B` reflects an **Officially verified** Together AI provider rule, not merely an arbitrary conservative assumption (noting that `Qwen/Qwen4-Max`'s underlying `$1.425/$4.275` per-token base itself remains **Catalog configured, not independently verified**).
6. **Google Gemini `2027-01-01` Scheduled Pricing Transition:**
   - Explicitly confirmed verbatim on [`https://aistudio.google.com/docs/pricing`](https://aistudio.google.com/docs/pricing) under `## Gemini 3.8 Flash` (`Standard`, `Batch`, `Flex`, and `Priority` tabs): standard input rises from `$0.75` (`through December 31, 2026`) to `$1.50` (`starting January 1, 2027`), output from `$3.75` to `$7.50`, cache read from `$0.075` to `$0.15`, storage from `$0.50/1M/hr` to `$1.00/1M/hr`, and Batch from `$0.375/$1.875` to `$0.75/$3.75`.
7. **DeepSeek UTC Peak / Off-Peak Schedule, Chinese Public Holidays & 50% Discount:**
   - Explicitly confirmed verbatim on [`https://api-docs.deepseek.com/quick_start/pricing/`](https://api-docs.deepseek.com/quick_start/pricing/): Footnote (2) states *"Off-peak rates are half of the peak rates. Peak hours are 01:00 - 04:00 and 06:00 - 10:00 UTC, Monday through Friday, excluding Chinese public holidays. All other hours are off-peak, including weekends and Chinese public holidays in full."* Peak and off-peak prices match verbatim for `deepseek-v4-pro` and `deepseek-flash` (served by `DeepSeek-V4.1-Flash-1214`).

---

## 4. Pricing Methodology & Deterministic Engine Integration

The deterministic cost engine ([`src/lib/engine/`](src/lib/engine)) consumes `MODEL_PRICING_CATALOG` through [`resolveEffectiveModelPricing`](src/lib/engine/resolve-model-pricing.ts) and never uses an LLM for arithmetic. See [`ENGINE_METHODOLOGY.md`](ENGINE_METHODOLOGY.md) for optimization-lever stacking details.

### A. Input & Output Token Cost Formula

In [`calculateBaseCost`](src/lib/engine/calculate-base-cost.ts):

$$\text{Monthly Input Tokens} = \text{monthlyRequests} \times \text{avgInputTokens}$$
$$\text{Monthly Output Tokens} = \text{monthlyRequests} \times \text{avgOutputTokens}$$
$$\text{Token Cost (USD)} = \frac{\text{Tokens} \times \text{Price per 1M Tokens}}{1{,}000{,}000}$$

Using explicit `options.calculationDate` (`YYYY-MM-DD` ISO date string), `resolveEffectiveModelPricing` applies, in order:
1. **Deprecation routing:** If `deprecationRouting.effectiveDate <= calculationDate`, resolves rates from `targetModelId` (`gemini-4-argon` → `gemini-4-carbon`).
2. **Scheduled price changes:** If `scheduledPriceChange.effectiveDate <= calculationDate`, substitutes scheduled input, output, cached, and batch rates (`gemini-3.8-flash` on `2027-01-01`).
3. **Provider context tiers:** For `claude-haiku-5-5` with `avgInputTokens > 100_000`, switches to the long-context tier (`$0.50` / `$2.50` / `$0.05`).
4. **Peak / Off-Peak UTC blending (DeepSeek):** Interpolates linearly using `options.offPeakTrafficPercent` (`0%` = 100% Peak, `100%` = 100% Off-Peak):
   $$\text{Effective Rate} = \text{Peak} + (\text{OffPeak} - \text{Peak}) \times \frac{\text{offPeakTrafficPercent}}{100}$$

### B. Prompt Caching (Reads, Writes, and Storage)

[`calculateCachingSavings`](src/lib/engine/calculate-caching-savings.ts) paired with `getCachingModifiers` avoids unstated optimistic assumptions:

- **Cache Read:** Applies `cachedInputPricePer1M` to `eligibleCachedInputTokens` derived from `workload.repeatedPrefixPercent`. Google `gemini-4-*` entries enforce a catalog-configured `implicitCachingMinPrefixTokens: 4,096`.
- **Cache Write Overhead (`cacheWriteMultiplier`):** Where SpendLens configures a write fee (**OpenAI `gpt-6-luna`** at `1.25x` / `$0.125` per 1M and **Anthropic Claude 5.5** at `1.25x` for 5-minute TTL), `calculateCachingSavings` requires an explicit `options.caching.cacheWriteSharePercent`. Missing or `null` write configuration returns `status: "incomplete"`, `isReliable: false`, `monthlySavings: 0`, and a warning rather than assuming `0%` or `5%` write overhead.
- **Cache Storage Fees (`cacheStoragePricePer1MPerHour`):** Explicit-cache models (**Google `gemini-3.8-flash`** at `$0.50/1M/hr` in 2026 or `$1.00/1M/hr` from `2027-01-01`, and **`gemini-3.5-flash-lite`** at `$1.00/1M/hr`) require explicit `options.caching.cacheStorageHoursPerMonth` and `options.caching.cachedPrefixCount` (`> 0`). Missing storage inputs return `status: "incomplete"`, `isReliable: false`, `monthlySavings: 0`, and a warning rather than assuming free storage.
- **Batch + Cache Stacking:** In `resolveEffectiveModelPricing`, only **Anthropic** models are marked `cachingBatchCompatibility: "supported"`. **OpenAI** (conservative catalog setting treating Batch as stateless even though `developers.openai.com` includes batch cached columns), **DeepSeek**, and `gemini-4-argon` are marked `"unsupported"`, while **Google Gemini** (`gemini-4-carbon`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`), **Mistral**, and **Together AI** are `"unknown"`; all `"unsupported"` and `"unknown"` entries use mutually exclusive buckets.

### C. Batch Processing

[`calculateBatchSavings`](src/lib/engine/calculate-batch-savings.ts) evaluates `workload.deferrable24hPercent` using each model's explicit `batchInputPricePer1M` and `batchOutputPricePer1M` (never assuming a flat 50% discount across providers). If `batchPricingAvailable` is `false` (`"unavailable"` or `"unknown"`), batch savings return `applicable: false` (`$0` discount) with an explanatory reason.

### D. `BigInt` Fixed-Point Picodollar Arithmetic

Monetary math in [`src/lib/engine/money.ts`](src/lib/engine/money.ts) prevents IEEE-754 floating-point drift on sub-cent token rates:

- **Internal Scale:** `1 USD = 10^12` picodollars (`MONEY_SCALE_DIGITS = 12`).
- **Fractional Token Precision:** Token counts scale by `10^4` (`tokenScale = 10_000`) during percentage splits before multiplication, then divide cleanly with half-up rounding (`divideAndRoundHalfUp`).
- **Output Rounding:** Final UI/API USD totals round from picodollars to `OUTPUT_DECIMALS = 6` decimal places (`$0.000001`).

### E. Unknown Pricing Semantics (`null` / `"unknown"` / `pricingResolved: false`)

Unresolved prices must **never** be stored or evaluated as `$0`:

1. **Schema-Level Enforcement:** [`ModelCatalogEntrySchema`](src/lib/schemas/model.ts) rejects entries where `pricingStatus === "unknown"` sets `inputPricePer1M`, `outputPricePer1M`, `cachedInputPricePer1M`, `batchInputPricePer1M`, or `batchOutputPricePer1M` to `0`; missing/unavailable prices must be `null`.
2. **Engine Fail-Closed Behavior:** When `inputPricePer1M === null` or `outputPricePer1M === null`, `resolveEffectiveModelPricing` returns `pricingResolved: false`, and `calculateBaseCost` outputs `monthlyInputCost: null`, `monthlyOutputCost: null`, `totalMonthlyCost: null`, and `totalAnnualCost: null`.
3. **Exclusion from Recommendations:** Models with `pricingResolved === false` are excluded from downgrade and routing recommendations so missing prices cannot rank as `$0` cost alternatives.
4. **Why `$0` Distorts Spend Analysis:** Treating an unknown token price as `$0.00` silently understates baseline spend, inflates savings claims, or directs traffic toward unpriced models. Keeping `null` / `pricingResolved: false` forces explicit uncertainty reporting.

---

## 5. Source Maintenance Policy

1. **Why Periodic Review Is Necessary:** Providers revise token pricing, update context-window thresholds (`>100K` on Anthropic, `>272K` on OpenAI), expire introductory rates (`2027-01-01` on `gemini-3.8-flash`), deprecate endpoints (`2026-12-15` on `gemini-4-argon`), and change TTL or batch eligibility frequently.
2. **Interpreting Verification Dates:** Each catalog row's `verifiedAt` (`2026-12-11`) indicates when the catalog snapshot in `src/data/model-pricing.ts` was recorded, whereas the `2026-12-15` primary-source audit reflects direct inspection of official provider pages (including discrepancies uncovered after `2026-12-11`). At runtime, `options.calculationDate` selects active date-dependent rules, and saved Supabase reports store immutable snapshots.
3. **Catalog Update Workflow:** Before changing [`src/data/model-pricing.ts`](src/data/model-pricing.ts):
   - Check official first-party API documentation pages directly (never rely solely on third-party routers or price aggregators).
   - Inspect all five rate dimensions separately: standard input, standard output, cache read, cache write/storage, and batch input/output.
   - Review known discrepancies documented in Section 3 (`Qwen/Qwen4-Max` `$1.425` vs. `$1.50`, `gpt-6-luna` / `gemini-4-carbon` `"unknown"` batch flags, `gpt-6.2-*` 30m cache-write omissions, and `gemini-3.5-flash-lite` `$0.03` cache read) before approving any catalog edit.
   - Preserve unavailable/unconfirmed rates as `null` (`"unknown"`), update `verifiedAt`, update `PRICING_SOURCES.md`, and run `npm test` (including `tests/pricing-catalog.test.ts`).
4. **Why Estimates Differ from Provider Invoices:**
   - **Cache Behavior & Prefix Length:** Real hit rates, 5m/12h TTL expirations, and write-to-read mixes fluctuate across production traffic.
   - **Schedule, Tier & Geography Modifiers:** Real DeepSeek off-peak UTC traffic varies continuously; OpenAI `>272K` long-context, Anthropic US-only (`1.1x`), Together AI US geo-pinned (`+25%`), and Mistral EU regional (`+10%`) multipliers apply selectively when enabled.
   - **Token Accounting & Non-Token Fees:** Providers bill thinking/reasoning tokens, tool declarations, grounding queries (e.g., Search/Maps grounding), retries, and file parsing separately from nominal prompt/completion averages.
