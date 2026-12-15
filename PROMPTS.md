# SpendLens — Gemini Extraction Prompts, Validation & Guardrails

- **Prompt & Schema Builder:** [`src/lib/ai/extraction-prompt.ts`](src/lib/ai/extraction-prompt.ts)
- **Gemini SDK Client:** [`src/lib/ai/gemini.ts`](src/lib/ai/gemini.ts)
- **Orchestrator & Budget Reconciliation:** [`src/lib/ai/extract-workload.ts`](src/lib/ai/extract-workload.ts)
- **API Route:** [`POST /api/ai/extract`](src/app/api/ai/extract/route.ts)
- **Zod Extraction Schemas:** [`src/lib/schemas/extraction.ts`](src/lib/schemas/extraction.ts)
- **Rate Limiter & Daily Budget:** [`src/lib/limits/rate-limiter.ts`](src/lib/limits/rate-limiter.ts), [`src/lib/limits/daily-spend-guard.ts`](src/lib/limits/daily-spend-guard.ts)
- **Review & Fallback UI:** [`ExtractionReviewPanel.tsx`](src/components/calculator/ExtractionReviewPanel.tsx), [`NaturalLanguageIntake.tsx`](src/components/calculator/NaturalLanguageIntake.tsx), [`NewWorkloadPageClient.tsx`](src/components/workloads/NewWorkloadPageClient.tsx)

---

## 1. Purpose and AI Architectural Boundary

SpendLens restricts the Gemini API strictly to **structured natural-language workload extraction**. Plain-English intake helps developers describe usage quickly without replacing deterministic financial modeling.

- **What Gemini does:** Parses free-text descriptions into draft structured fields (`provider`, `modelId`, `monthlyRequests`, `avgInputTokens`, `avgOutputTokens`, `taskType`, `qualityRequirement`, `repeatedPrefixPercent`, `deferrable24hPercent`), tracks provenance (`explicitFields`, `inferredFields`, `missingFields`), and flags ambiguities in `warnings`.
- **What Gemini must NEVER do:** Calculate dollar costs, monthly spend, annual spend, or savings percentages; recommend cheaper models or optimization strategies (caching, batching, routing, or 20% Meterline committed capacity); invent unstated numbers; or validate financial accuracy.
- **Deterministic boundary:** All pricing lookups and cost/savings arithmetic execute exclusively inside the pure TypeScript engine ([`src/lib/engine/`](src/lib/engine)) after the user explicitly reviews, completes, and approves extracted drafts into validated workloads.

---

## 2. Actual Prompt Design

Prompts are assembled server-side in [`src/lib/ai/extraction-prompt.ts`](src/lib/ai/extraction-prompt.ts).

### A. System Instruction (`EXTRACTION_SYSTEM_INSTRUCTION`)

`EXTRACTION_SYSTEM_INSTRUCTION` enforces 10 behavioral rules plus dynamic catalog and enum context injected at module load time from [`MODEL_PRICING_CATALOG`](src/data/model-pricing.ts):

```text
You are a strict structured workload extractor for SpendLens (by Meterline).
Your ONLY job is to extract LLM API usage parameters from a user's plain-English description into valid JSON matching the provided schema.

CRITICAL BOUNDARIES — NEVER VIOLATE THESE:
1. NEVER calculate dollar costs, monthly spending, annual savings, or percentages saved.
2. NEVER recommend cheaper models, optimization strategies, caching changes, or routing splits.
3. NEVER invent precise numbers for unstated quantities (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPercent, deferrable24hPercent). If a numeric field is not stated or cannot be reliably inferred from the description, set it to null and include the field name in "missingFields".
4. Do NOT assume a default qualityRequirement or taskType silently. If you infer taskType or qualityRequirement from context (e.g., "customer support chatbot" -> "chat", "classify or extract entities" -> "classification_extraction", "nightly ticket summaries" -> "summarization", "simple questions / cost-sensitive" -> "cheapest_that_works" or "good_enough_is_fine", "strict frontier quality" -> "must_stay_frontier"), you MUST include it in "inferredFields" with a clear reason and confidence ("high", "medium", or "low").
5. Map taskType ONLY to one of the 6 supported canonical identifiers:
   - "chat" (Chat & customer support assistants)
   - "classification_extraction" (Classification, routing, structured/JSON extraction)
   - "summarization" (Summarisation & digest)
   - "code_generation" (Code Generation & software review)
   - "rag_qa" (RAG / Retrieval-augmented Q&A)
   - "agentic_multistep" (Agentic / Multi-step tool workflows & complex reasoning)
6. Map qualityRequirement ONLY to one of the 3 supported assignment options:
   - "must_stay_frontier" (Must stay frontier — flagship models only)
   - "good_enough_is_fine" (Good enough is fine — mid-tier/balanced quality acceptable)
   - "cheapest_that_works" (Cheapest that works — lowest-cost capable model)
7. Extract multiple workload entries whenever the description covers distinct use cases or pipelines (e.g., a customer support chatbot plus a nightly summarisation job).
8. Only output valid provider + modelId combinations from the SpendLens catalog listed below. If the user names a model family or informal name (e.g., "GPT-6 Sol" -> provider "openai", modelId "gpt-6.2-sol"), map it ONLY when confident and mark "modelId" in "inferredFields" explaining the mapping. If the model is ambiguous or unsupported, set "modelId" (and/or "provider") to null, add it to "missingFields", and explain in "warnings".
9. Every field in ["provider", "modelId", "monthlyRequests", "avgInputTokens", "avgOutputTokens", "taskType", "qualityRequirement", "repeatedPrefixPercent", "deferrable24hPercent"] MUST appear in EXACTLY ONE of:
   - "explicitFields" (value is non-null and directly stated by the user)
   - "inferredFields" (value is non-null and deduced from context, with reason + confidence)
   - "missingFields" (value is null because the user did not state it)
10. Do NOT include any extra properties outside the JSON schema.

SUPPORTED PROVIDERS: openai, anthropic, google, mistral, deepseek, together
SUPPORTED TASK TYPES: chat, classification_extraction, summarization, code_generation, rag_qa, agentic_multistep
SUPPORTED QUALITY REQUIREMENTS: must_stay_frontier, good_enough_is_fine, cheapest_that_works

VERIFIED CATALOG MODELS:
- provider: "<provider>", modelId: "<id>" (<displayName>, tier: <tier>, status: <apiAvailability>)
... (all 19 entries from MODEL_PRICING_CATALOG)
```

### B. User Prompt (`buildExtractionUserPrompt`)

`buildExtractionUserPrompt(description)` trims user input and isolates it inside triple-quoted delimiters:

```text
Extract structured LLM workload parameters from the following user description. Return JSON only.

USER DESCRIPTION:
"""
<description.trim()>
"""
```

### C. Missing-Field & Provenance Design

- **No silent numeric fabrication:** Any unstated quantity (`monthlyRequests`, `avgInputTokens`, `avgOutputTokens`, `repeatedPrefixPercent`, `deferrable24hPercent`) or ambiguous `provider` / `modelId` / `taskType` / `qualityRequirement` must be emitted as `null` and listed in `missingFields`.
- **Exhaustive provenance partition:** All 9 `WORKLOAD_FIELD_NAMES` must be accounted for cleanly across `explicitFields` (non-null, directly stated), `inferredFields` (non-null, deduced with `confidence` + `reason`), or `missingFields` (`null`).
- **Multi-workload support:** Rule 7 directs Gemini to split distinct pipelines described in a single prompt into separate items inside `workloads[]`.

---

## 3. Structured Output (`GEMINI_EXTRACTION_JSON_SCHEMA`)

[`GEMINI_EXTRACTION_JSON_SCHEMA`](src/lib/ai/extraction-prompt.ts#L63-L192) is passed directly to Gemini via `config.responseJsonSchema` with `config.responseMimeType = "application/json"`. Both the root object and every nested workload/inference object set `additionalProperties: false`.

| Path | JSON Schema Type & Constraints | Required |
|---|---|---|
| `workloads` | `array` (`minItems: 1`) of workload objects | Yes |
| `assumptions` | `array` of `string` | Yes |
| `warnings` | `array` of `string` | Yes |
| `summary` | `string` (brief 1-sentence summary without cost estimates) | No |
| `workloads[].name` | `["string", "null"]` | Yes |
| `workloads[].provider` | `["string", "null"]`, enum `[...PROVIDER_IDS, null]` | Yes |
| `workloads[].modelId` | `["string", "null"]` | Yes |
| `workloads[].monthlyRequests` | `["integer", "null"]`, `minimum: 0` | Yes |
| `workloads[].avgInputTokens` | `["integer", "null"]`, `minimum: 0` | Yes |
| `workloads[].avgOutputTokens` | `["integer", "null"]`, `minimum: 0` | Yes |
| `workloads[].taskType` | `["string", "null"]`, enum `[...TASK_TYPES, null]` | Yes |
| `workloads[].qualityRequirement` | `["string", "null"]`, enum `[...QUALITY_REQUIREMENTS, null]` | Yes |
| `workloads[].repeatedPrefixPercent` | `["number", "null"]`, `minimum: 0`, `maximum: 100` | Yes |
| `workloads[].deferrable24hPercent` | `["number", "null"]`, `minimum: 0`, `maximum: 100` | Yes |
| `workloads[].notes` | `["string", "null"]` | No |
| `workloads[].explicitFields` | `array` of strings in `WORKLOAD_FIELD_NAMES` | Yes |
| `workloads[].inferredFields` | `array` of strict `{ field, confidence ("high" \| "medium" \| "low"), reason }` | Yes |
| `workloads[].missingFields` | `array` of strings in `WORKLOAD_FIELD_NAMES` | Yes |
| `workloads[].overallConfidence` | `"string"`, enum `["high", "medium", "low"]` | Yes |

---

## 4. Validation Pipeline (Zod)

Validation happens at three distinct stages using [`src/lib/schemas/extraction.ts`](src/lib/schemas/extraction.ts):

1. **Request input (`ExtractRequestSchema`):** Validates `{ description }` before touching the budget reservation (`trim()`, `10..2,000` chars, `.strict()`), returning HTTP `400` (`INVALID_REQUEST`) with `fieldErrors` on failure. (`POST /api/ai/extract` also caps raw payload size at `MAX_EXTRACT_BODY_BYTES = 32 * 1024` bytes → HTTP `413`.)
2. **Gemini JSON output (`NaturalLanguageExtractionResultSchema` + `ExtractedWorkloadSchema`):**
   - Rejects empty or blocked text (`502`, `INVALID_AI_OUTPUT`) and malformed JSON from `JSON.parse` (`502`, `INVALID_AI_OUTPUT`).
   - Enforces `.strict()` at root and workload levels to reject hallucinated properties (e.g., `estimatedMonthlyCostUsd`).
   - Validates `1..25` workloads (`maxWorkloadsPerCollection`), optional `summary` (`<= 500` chars), `assumptions` (`<= 20` items), and `warnings` (`<= 20` items).
   - Validates integer bounds (`monthlyRequests` `0..10B`, `avgInputTokens` `0..2,000,000`, `avgOutputTokens` `0..500,000`), percentage bounds (`0..100`, `.default(null)`), and enum normalization via `ProviderIdSchema`, `TaskTypeSchema`, and `QualityRequirementSchema`.
   - Enforces `superRefine` semantic invariants:
     - Rejects `modelId !== null` when `provider === null`.
     - Rejects `(provider, modelId)` pairs not present in `getModelById(provider, modelId)`.
     - Rejects provenance contradictions: any `null` field listed in `explicitFields` or `inferredFields`, or any non-null field listed in `missingFields`.
   - Failures log sanitized diagnostics (`issuePaths`, `sanitizedDetail`, `requestId`, `finishReason`, `responseId`) and return HTTP `502` (`INVALID_AI_OUTPUT`) without populating any UI draft.
3. **Draft-to-Workload promotion (`convertDraftToValidatedWorkload`):** Drafts cannot enter the cost engine directly. When the user approves a reviewed draft, `convertDraftToValidatedWorkload`:
   - Safely converts unstated `repeatedPrefixPercent === null` or `deferrable24hPercent === null` to `0` and appends a `"low"`-confidence provenance note to `inferredFields` (*"Not specified; safely assumed 0%..."*).
   - Validates the resulting object against strict [`WorkloadSchema`](src/lib/schemas/workload.ts), surfacing field-level errors if any required field (`provider`, `modelId`, `monthlyRequests`, `avgInputTokens`, `avgOutputTokens`, `taskType`, `qualityRequirement`) remains `null` or invalid.

---

## 5. Generation Configuration

Configured in [`src/lib/ai/gemini.ts`](src/lib/ai/gemini.ts) using the official `@google/genai` SDK (`GoogleGenAI`) and server-only `GEMINI_API_KEY`:

| Setting | Source / Constant | Actual Value |
|---|---|---|
| **SDK** | `@google/genai` | `new GoogleGenAI({ apiKey }).models.generateContent(...)` |
| **Model** | `getConfiguredGeminiModel()` (`GEMINI_MODEL` env var) | Defaults to `DEFAULT_GEMINI_EXTRACTION_MODEL = "gemini-3.5-flash-lite"` |
| **Temperature** | `config.temperature` | `0` |
| **Response MIME & Schema** | `config.responseMimeType`, `config.responseJsonSchema` | `"application/json"`, `GEMINI_EXTRACTION_JSON_SCHEMA` |
| **Token / Sampling / Thinking** | `maxOutputTokens`, `topP`, `topK`, `thinkingConfig` | **Not set in code** (uses `@google/genai` SDK / model defaults) |
| **Request Timeout** | `DEFAULT_TIMEOUT_MS` (`AbortController`) | `15_000` ms (`15s`, overridable via `options.timeoutMs`) |
| **Transient Retry Policy** | `TRANSIENT_RETRY_DELAY_MS`, `MIN_REMAINING_TIME_FOR_RETRY_MS` | Retries **at most once** after `350` ms, **only** when `classified.code === "UPSTREAM_UNAVAILABLE"` (HTTP 500/502/503/529 or transient network errors), `!controller.signal.aborted`, and `remainingMs > 3_000` ms |
| **Preflight & Fallback Token Accounting** | `PREFLIGHT_RESERVED_*`, `FALLBACK_RECORDED_*` | Reserves `2,000` input + `1,500` output tokens pre-call; reconciles missing `usageMetadata` at `1,500` input + `1,000` output tokens (never `$0.00`) |

---

## 6. Failure Handling, Rate Limits, Budget Guard & Manual Fallback

### A. Multi-Layer Protection Flow (`POST /api/ai/extract` & `extractWorkloadsFromDescription`)

1. **Payload guard:** Rejects bodies above `MAX_EXTRACT_BODY_BYTES` (`32 * 1024`) with HTTP `413` (`PAYLOAD_TOO_LARGE`) and invalid JSON with HTTP `400` (`INVALID_REQUEST`).
2. **Per-IP sliding-window rate limiter ([`rate-limiter.ts`](src/lib/limits/rate-limiter.ts)):** `checkExtractRateLimit(clientKey)` enforces `10` requests per `60_000` ms (`AI_EXTRACT_RATE_LIMIT_MAX` / `AI_EXTRACT_RATE_LIMIT_WINDOW_MS`) keyed by `extract:<ip>` (`x-forwarded-for`, `x-real-ip`, or `"local-client"`). Uses `SupabaseRateLimitStore` (`consume_rate_limit` RPC) when Supabase is configured, and `InMemoryRateLimitStore` in automated tests or local unconfigured mode. Backend persistence errors fail closed with HTTP `503` (`RATE_LIMIT_BACKEND_UNAVAILABLE`). Exceeded limits return HTTP `429` (`RATE_LIMITED`) with `Retry-After` and `X-RateLimit-*` headers.
3. **Request & config check:** Validates `ExtractRequestSchema` (`400`) and `isGeminiConfigured()` (`503`, `AI_NOT_CONFIGURED`).
4. **Atomic daily budget guard ([`daily-spend-guard.ts`](src/lib/limits/daily-spend-guard.ts)):** Enforces `DEFAULT_DAILY_SPEND_CAP_USD = 5.0` (`LLM_DAILY_SPEND_CAP_USD`, UTC date key) via `reserveGeminiBudget` (`reserve_gemini_budget` RPC in Supabase or `InMemoryDailySpendStore` in tests/fallback). Cost estimation uses `getModelById("google", modelId)` rates—or conservative `$4.00/1M` input / `$20.00/1M` output if `GEMINI_MODEL` is outside `MODEL_PRICING_CATALOG`.
   - Budget exhausted → HTTP `429` (`DAILY_SPEND_LIMIT_REACHED`).
   - Persistence failure → HTTP `503` (`BUDGET_BACKEND_UNAVAILABLE`).
   - **Post-call reconciliation (`reconcileGeminiBudget`):**
     - `AI_NOT_CONFIGURED`, `AI_AUTH_ERROR`, `UNSUPPORTED_MODEL`, `UPSTREAM_RATE_LIMIT`, and `UPSTREAM_BAD_REQUEST` reconcile as `status: "released"` (`$0`).
     - Ambiguous/timeout/5xx/network failures reconcile as `failed_conservatively_billed` at `reservedCostUsd`.
     - Successful calls record verified `usageMetadata` tokens (`promptTokenCount`, `candidatesTokenCount + thoughtsTokenCount`), or fall back to `1,500` input / `1,000` output tokens when `usageMetadata` is absent.

### B. Complete HTTP Status & Failure Code Mapping

| HTTP Status | `code` | Trigger Condition |
|---|---|---|
| `400` | `INVALID_REQUEST` | Invalid JSON body or `ExtractRequestSchema` failure (`< 10` or `> 2,000` chars) |
| `413` | `PAYLOAD_TOO_LARGE` | Request body exceeds `32,768` bytes |
| `429` | `RATE_LIMITED` | Per-IP sliding window limit (`10` req / `60s` default) exceeded |
| `429` | `DAILY_SPEND_LIMIT_REACHED` | UTC daily AI budget cap (`$5.00/day` default) reached or projection exceeds cap |
| `502` | `UPSTREAM_BAD_REQUEST` | Gemini 400 / `INVALID_ARGUMENT` / `FAILED_PRECONDITION` |
| `502` | `UPSTREAM_ERROR` | Unclassified Gemini error |
| `502` | `INVALID_AI_OUTPUT` | Empty/blocked Gemini text, `JSON.parse` failure, or `NaturalLanguageExtractionResultSchema` rejection |
| `503` | `RATE_LIMIT_BACKEND_UNAVAILABLE` | Rate-limit backend (`SupabaseRateLimitStore`) failure |
| `503` | `BUDGET_BACKEND_UNAVAILABLE` | Budget backend (`SupabaseDailySpendStore`) failure |
| `503` | `AI_NOT_CONFIGURED` | Missing/empty `GEMINI_API_KEY` |
| `503` | `AI_AUTH_ERROR` | Gemini 401/403 / `UNAUTHENTICATED` / `PERMISSION_DENIED` |
| `503` | `UNSUPPORTED_MODEL` | Gemini 404 / `NOT_FOUND` / unsupported model message |
| `503` | `UPSTREAM_RATE_LIMIT` | Gemini 429 / `RESOURCE_EXHAUSTED` / quota error |
| `503` | `UPSTREAM_UNAVAILABLE` | Gemini 500/502/503/529 or transient network error (after optional single retry fails) |
| `504` | `TIMEOUT` | Request exceeds `15,000` ms `AbortController` or upstream `408`/`504`/`DEADLINE_EXCEEDED` |

All error responses include a correlation `requestId` (`X-Request-Id` header), and server logs emit structured `[SpendLens][ai-extract]` JSON passed through `sanitizeDiagnosticMessage` (redacting `AIza...`, `?key=`, `x-goog-api-key`, and `Bearer` secrets).

### C. Manual-Entry Fallback

On any client extraction failure in [`NewWorkloadPageClient.tsx`](src/components/workloads/NewWorkloadPageClient.tsx) and [`NaturalLanguageIntake.tsx`](src/components/calculator/NaturalLanguageIntake.tsx), the user's description stays intact in state/`localStorage`, an accessible `role="alert"` banner explains the sanitized failure reason, and the `"Switch to Manual Workload Entry"` action routes straight to the manual structured form (`Manual Workload Entry` tab) so rate limits, API key issues, or `$5/day` budget exhaustion never block SpendLens calculations.

---

## 7. User Review & Correction Workflow

1. **Draft staging ([`intake-state.ts`](src/components/calculator/intake-state.ts)):** Successful `POST /api/ai/extract` responses populate `reviewDrafts` in UI state (persisted locally across refreshes). Drafts are **not** added to `workloads` automatically, and cost calculation does not execute automatically.
2. **Explicit provenance visibility ([`ExtractionReviewPanel.tsx`](src/components/calculator/ExtractionReviewPanel.tsx)):** Displays extraction `summary`, `warnings`, `assumptions`, per-draft `overallConfidence`, and per-field provenance badges:
   - `Explicit` (green): directly stated in input.
   - `Inferred (high | medium | low)` (amber, hover reason tooltip): deduced from phrasing.
   - `Missing — required` (red): `null` value for required fields (`provider`, `modelId`, `monthlyRequests`, `avgInputTokens`, `avgOutputTokens`, `taskType`, `qualityRequirement`).
   - `Unstated (assumes 0%)` (neutral): `null` optional percentages (`repeatedPrefixPercent`, `deferrable24hPercent`).
3. **Interactive editing & approval gating:** Users edit any field via `updateReviewDraftField` (changing `provider` dynamically filters valid catalog models and updates `missingFields`), discard unneeded drafts, or click **Approve** (`approveReviewDraft` → `convertDraftToValidatedWorkload`), which validates against `WorkloadSchema` before inserting into the saved workload list for explicit user-triggered calculation.

---

## 8. Prompt & Pipeline Evolution (Git History)

Only two commits in the repository touch the prompt, extraction schemas, or Gemini route:

1. **`16b6133` (`first commit`):** Initial committed baseline of [`src/lib/ai/`](src/lib/ai), [`src/lib/schemas/extraction.ts`](src/lib/schemas/extraction.ts), [`src/app/api/ai/extract/route.ts`](src/app/api/ai/extract/route.ts), and `PROMPTS.md`. *Limitation: Earlier pre-commit prompt drafts prior to `16b6133` are not recorded separately in Git history and cannot be reconstructed.*
2. **`d23508a` (`feat: redesign SpendLens application UI and workload intake`, `2026-12-15`):**
   - **Prompt taxonomy alignment (`extraction-prompt.ts`):** Updated `EXTRACTION_SYSTEM_INSTRUCTION` from legacy examples (`chat_support`, `economical`, `balanced`) to the explicit **6 canonical `taskType` identifiers** (Rule 5: `chat`, `classification_extraction`, `summarization`, `code_generation`, `rag_qa`, `agentic_multistep`) and **3 assignment `qualityRequirement` values** (Rule 6: `must_stay_frontier`, `good_enough_is_fine`, `cheapest_that_works`), added explicit multi-workload Rule 7, and renumbered boundaries `1–10`.
   - **Optional percentage draft handling (`schemas/extraction.ts`):** Adjusted `convertDraftToValidatedWorkload` and schema review handling so omitted `repeatedPrefixPercent` and `deferrable24hPercent` remain cleanly optional (`null` → `"Unstated (assumes 0%)"`) until approved as `0%`.
   - **Diagnostics, error mapping & retry (`gemini.ts`, `extract-workload.ts`, `route.ts`):** Added `requestId` (`X-Request-Id`) propagation, expanded `GeminiErrorCode` (`AI_AUTH_ERROR`, `UNSUPPORTED_MODEL`, `UPSTREAM_BAD_REQUEST`, `UPSTREAM_UNAVAILABLE`) and structured `GeminiErrorDiagnostics` (`sanitizeDiagnosticMessage`), mapped errors across `400`/`413`/`429`/`502`/`503`/`504`, and added the single guarded retry (`TRANSIENT_RETRY_DELAY_MS = 350` ms when `remainingMs > 3_000` ms) for `UPSTREAM_UNAVAILABLE`.

---

## 9. Illustrative Example (Not a Production Log)

> [!NOTE]
> The example below is **illustrative**—based on the `"Support Chat + Batch"` sample text in [`NaturalLanguageIntake.tsx`](src/components/calculator/NaturalLanguageIntake.tsx#L22-L24) and the contract enforced by [`extraction-prompt.ts`](src/lib/ai/extraction-prompt.ts) and [`extraction.ts`](src/lib/schemas/extraction.ts)—rather than a captured production API log.

### Illustrative Input

> "We use GPT-6 Sol for approximately 100,000 customer support requests per month. Each request uses around 2,000 input tokens and generates 500 output tokens. Most requests are simple support questions, and about 30% can wait until the next day."

### Expected Validated Extraction Output & Review Behavior

```json
{
  "summary": "Customer support workload on GPT-6.2 Sol with 30% 24-hour deferrable volume.",
  "assumptions": [
    "Mapped informal model name 'GPT-6 Sol' to catalog ID 'gpt-6.2-sol'."
  ],
  "warnings": [],
  "workloads": [
    {
      "name": "Customer Support Chat",
      "provider": "openai",
      "modelId": "gpt-6.2-sol",
      "monthlyRequests": 100000,
      "avgInputTokens": 2000,
      "avgOutputTokens": 500,
      "taskType": "chat",
      "qualityRequirement": "cheapest_that_works",
      "repeatedPrefixPercent": null,
      "deferrable24hPercent": 30,
      "notes": null,
      "explicitFields": [
        "monthlyRequests",
        "avgInputTokens",
        "avgOutputTokens",
        "deferrable24hPercent"
      ],
      "inferredFields": [
        {
          "field": "provider",
          "confidence": "high",
          "reason": "GPT-6 Sol is an OpenAI model."
        },
        {
          "field": "modelId",
          "confidence": "high",
          "reason": "Matched 'GPT-6 Sol' to catalog identifier 'gpt-6.2-sol'."
        },
        {
          "field": "taskType",
          "confidence": "high",
          "reason": "Description specifies 'customer support requests'."
        },
        {
          "field": "qualityRequirement",
          "confidence": "medium",
          "reason": "Description states 'Most requests are simple support questions'."
        }
      ],
      "missingFields": ["repeatedPrefixPercent"],
      "overallConfidence": "high"
    }
  ]
}
```

- **How it flows into review and calculation:** Because caching was unmentioned, `repeatedPrefixPercent` remains `null` (`missingFields`) and renders with `Unstated (assumes 0%)` in [`ExtractionReviewPanel.tsx`](src/components/calculator/ExtractionReviewPanel.tsx). When the user clicks **Approve**, `convertDraftToValidatedWorkload` resolves `repeatedPrefixPercent` to `0` with a `"low"`-confidence inference note and passes `WorkloadSchema` validation. Cost math still runs only later in [`src/lib/engine/`](src/lib/engine).
- **Illustrative rejections caught by `NaturalLanguageExtractionResultSchema`:**
  - Hallucinated property (`estimatedMonthlyCost: 700`) → rejected by `.strict()` (`502 INVALID_AI_OUTPUT`).
  - Cross-provider mismatch (`provider: "openai"`, `modelId: "claude-opus-5-5"`) → rejected by `getModelById` `superRefine` check (`502 INVALID_AI_OUTPUT`).
  - Provenance contradiction (`repeatedPrefixPercent: null` while listed in `explicitFields`) → rejected by `superRefine` (`502 INVALID_AI_OUTPUT`).
