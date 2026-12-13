# SpendLens – Official Model Pricing Sources (Final Audit)

**Verification Date:** `2026-12-11`  
**Currency & Unit:** All prices are in **USD per 1,000,000 (1M) tokens** (`per_1m_tokens`).  
**Catalog File:** `src/data/model-pricing.ts`

---

## Audited Catalog Summary Table

| Provider | API model ID | Input price | Output price | Cached input | Batch pricing | Availability | Official source |
|---|---|---:|---:|---:|---:|---|---|
| OpenAI | `gpt-6.2-astra` | $8.00 | $40.00 | $0.40 | $4.00 / $20.00 (50% off) | Available | https://openai.com/api/pricing/ |
| OpenAI | `gpt-6.2-sol` | $2.00 | $10.00 | $0.10 | $1.00 / $5.00 (50% off) | Available | https://openai.com/api/pricing/ |
| OpenAI | `gpt-6-luna` | $0.10 | $0.50 | $0.01 | `unknown` | Available | https://openai.com/api/pricing/ |
| Anthropic | `claude-opus-5-5` | $4.00 | $20.00 | $0.20 | $2.00 / $10.00 (50% off) | Available | https://platform.claude.com/docs/en/about-claude/pricing |
| Anthropic | `claude-sonnet-5-5` | $2.00 | $10.00 | $0.10 | $1.00 / $5.00 (50% off) | Available | https://platform.claude.com/docs/en/about-claude/pricing |
| Anthropic | `claude-haiku-5-5` | $0.10 | $0.50 | $0.01 | $0.05 / $0.25 (50% off) | Available | https://platform.claude.com/docs/en/about-claude/pricing |
| Google Gemini | `gemini-4-carbon` | $4.00 | $20.00 | $0.20 | `unknown` | Available | https://ai.google.dev/gemini-api/docs/pricing |
| Google Gemini | `gemini-4-argon` | $4.00 | $20.00 | $0.20 | `unavailable` | Deprecated (routes `2026-12-15`) | https://ai.google.dev/gemini-api/docs/pricing |
| Google Gemini | `gemini-3.8-flash` | $0.75 | $3.75 | $0.075 | $0.375 / $1.875 (50% off) | Available | https://ai.google.dev/gemini-api/docs/pricing |
| Google Gemini | `gemini-3.5-flash-lite` | $0.30 | $2.50 | `unknown` | $0.15 / $1.25 (50% off) | Available | https://ai.google.dev/gemini-api/docs/pricing |
| Mistral | `mistral-large-4` | $0.70 | $2.10 | $0.07 | $0.35 / $1.05 (50% off) | Available | https://mistral.ai/pricing |
| Mistral | `mistral-medium-3-5` | $1.50 | $7.50 | `unknown` | $0.75 / $3.75 (50% off) | Available | https://mistral.ai/pricing |
| Mistral | `mistral-small-2603` | $0.15 | $0.60 | `unknown` | $0.075 / $0.30 (50% off) | Available | https://mistral.ai/pricing |
| Mistral | `ministral-3b-2512` | $0.10 | $0.10 | `unknown` | $0.05 / $0.05 (50% off) | Available | https://mistral.ai/pricing |
| DeepSeek | `deepseek-v4-pro` | $1.32 | $3.96 | $0.044 | `unavailable` | Available (Peak/Off-Peak) | https://api-docs.deepseek.com/quick_start/pricing |
| DeepSeek | `deepseek-flash` | $0.30 | $1.20 | $0.006 | `unavailable` | Available (Peak/Off-Peak) | https://api-docs.deepseek.com/quick_start/pricing |
| Together AI | `Qwen/Qwen4-Max` | $1.425 | $4.275 | $0.07125 | $1.425 / $4.275 (0% discount) | Available (Serverless) | https://docs.together.ai/docs/serverless-models |
| Together AI | `deepseek-ai/DeepSeek-V4.1-Flash` | $0.30 | $1.20 | $0.006 | $0.30 / $1.20 (0% discount) | Available (Serverless) | https://docs.together.ai/docs/serverless-models |
| Together AI | `Qwen/Qwen3.5-9B` | $0.17 | $0.25 | `unknown` | $0.17 / $0.25 (0% discount) | Available (Serverless) | https://docs.together.ai/docs/serverless-models |

---

## Scheduled Changes & Lifecycle Transitions

1. **`gemini-4-argon` → `gemini-4-carbon` Routing (`2026-12-15`):**
   - Google Gemini API documentation confirms `gemini-4-argon` is deprecated and all API requests to `gemini-4-argon` automatically route to `gemini-4-carbon` starting **December 15, 2026**, billed at Gemini 4 Carbon rates (`$4.00` input / `$20.00` output / `$0.20` implicit cached input).
   - Both `gemini-4-argon` (`apiAvailability: "deprecated"`) and `gemini-4-carbon` (`apiAvailability: "available"`) exist in official Google documentation and are preserved explicitly in the catalog.
2. **`gemini-3.8-flash` Rate Transition (`2027-01-01`):**
   - Introductory paid rates (`$0.75` input / `$3.75` output / `$0.075` cached / `$0.375` batch input / `$1.875` batch output; storage `$0.50/1M/hr`) run through **December 31, 2026**.
   - Standard rates take effect **January 1, 2027**: `$1.50` input / `$7.50` output / `$0.15` cached / `$0.75` batch input / `$3.75` batch output (storage `$1.00/1M/hr`).

---

## Provider-Specific Pricing Conditions

- **OpenAI:**
  - `gpt-6.2-astra` (`922K` max input / `128K` max output), `gpt-6.2-sol`, and `gpt-6-luna` all support `1,050,000` token context windows.
  - `gpt-6-luna` prompt cache writes are billed at `$0.125 / 1M tokens`.
  - Fast/Ultrafast speed tiers add `3x–6x` multipliers; regional data residency adds ~`10%`.
- **Anthropic:**
  - All three Claude 5.5 models support `1,000,000` context / `128K` max output.
  - Prompt cache writes carry TTL multipliers (`5-min`: `1.25x`; `1-hr`: `2.0x`). Internal thinking tokens are billed as output tokens. US-only inference (`inference_geo: "us"`) adds `1.1x`. Batch API (`50%` off) stacks with prompt caching.
  - `claude-haiku-5-5` uses prompt-length tiers: prompts `<= 100K` tokens cost `$0.10` in / `$0.50` out / `$0.01` cache read (`$0.125` 5m cache write); prompts `> 100K` tokens cost `$0.50` in / `$2.50` out / `$0.05` cache read (`$0.625` 5m cache write).
- **Google Gemini:**
  - `gemini-4-carbon` (`1,048,576` unified context) and `gemini-4-argon` are paid-tier only and support implicit caching only (`$0.20/1M`, `>= 4,096` prefix tokens, no storage fees). `gemini-4-argon` does not support the Batch API (`unavailable`).
  - `gemini-3.8-flash` (`1,048,576` context / `65,536` max output) and `gemini-3.5-flash-lite` (`1,000,000` input / `64K` max output) bill thinking tokens at output rates and offer 50% Batch discounts. `gemini-3.5-flash-lite` also offers a rate-limited free tier and `$1.00/1M/hr` cache storage.
- **Mistral:**
  - `mistral-large-4` (`1M` context, sparse MoE) is open-weight and priced lower than `mistral-medium-3-5` (`256K` context, frontier-class dense multimodal).
  - La Plateforme Batch API applies a `50%` discount across models. Regional EU endpoints add `+10%`; priority tier adds ~`1.75x`. EUR billing is also available.
- **DeepSeek:**
  - Public API IDs are `deepseek-v4-pro` (served by backend `DeepSeek-V4-Pro-0813`) and `deepseek-flash` (served by backend `DeepSeek-V4.1-Flash-1017`); both support `1M` context and `384K` max output.
  - Primary catalog fields record **Peak UTC** rates (`01:00–04:00` and `06:00–10:00 UTC` Mon–Fri excluding Chinese public holidays). **Off-Peak** rates (`50%` lower: `$0.66` / `$1.98` / `$0.022` for Pro; `$0.15` / `$0.60` / `$0.003` for Flash) are stored in `offPeakPricing`. DeepSeek has no native Batch API (`unavailable`).
- **Together AI:**
  - All three models are verified in Together AI's serverless catalog (`docs.together.ai/docs/serverless-models`). Global rates shown; US-only geo-pinned endpoints (`us-api.together.ai`) add `+25%`.
  - Per `docs.together.ai/docs/batch-inference`, most serverless models bill at **standard real-time rates** (`0%` discount) in Batch Inference (the `50%` batch discount applies only to specifically listed models such as `openai/whisper-large-v3` and `nvidia/parakeet-tdt-0.6b-v3`).

---

## Missing or Unverified Information (Marked `null` or `"unknown"`)

- **`gpt-6-luna` batch pricing:** Official `openai.com` batch pricing snippets covered `gpt-6.2-astra` and `gpt-6.2-sol` without listing `gpt-6-luna`; marked `batchPricing: "unknown"` (`null` batch prices) instead of relying on third-party blogs.
- **`gemini-4-carbon` batch pricing:** Official docs document asynchronous `background=True` execution for long decodes, but Batch API pricing was not confirmed in the retrieved pricing snippets (`batchPricing: "unknown"`).
- **`gemini-4-argon` context window:** Official deprecation snippets did not print an explicit context limit (`contextWindowTokens: null`, though it routes to `1,048,576`-token `gemini-4-carbon` on `2026-12-15`).
- **`gemini-3.5-flash-lite` cache-read rate:** Cache storage (`$1.00/1M/hr`) is verified, while the per-token cache-read rate was not printed (`cachedInputPricePer1M: null`).
- **`mistral-medium-3-5`, `mistral-small-2603`, `ministral-3b-2512` cached input pricing:** Official `mistral.ai` rate table displayed dashes (`—`) for cached input (`cachedInputPricePer1M: null`, `promptCaching: "unknown"`).
- **`Qwen/Qwen3.5-9B` prompt caching:** Not confirmed in retrieved official `together.ai` snippets (`promptCaching: "unknown"`, `cachedInputPricePer1M: null`).
- **DeepSeek mid-tier slot:** DeepSeek officially lists two active API models (`deepseek-v4-pro` and `deepseek-flash`), with no separate mid-tier model.
