# SpendLens â€“ Automated Test Suite & Verification

**Framework:** Vitest `v5.1.2` (`environment: "node"`, configured in `vitest.config.mts`)

**Verified Totals:** **`16` test files**, **`105` tests** (`105 passed`, `0 failed`, `0 skipped` via `npm test`)

---

## 1. How to Run Tests & Verification Commands

Scripts defined in `package.json`:

| Command | Underlying Script | Purpose |
| :--- | :--- | :--- |
| `npm test` | `vitest run` | Runs all `16` test files (`105` tests) once in Node.js with mocked external APIs |
| `npm run test:watch` | `vitest` | Runs Vitest in interactive watch mode |
| `npx vitest run <file>` | â€” | Runs an individual test file (e.g., `npx vitest run tests/engine/combined-and-edge.test.ts`) |
| `npm run lint` | `eslint` | Static ESLint check (`eslint-config-next` core-web-vitals + TypeScript rules) |
| `npm run typecheck` | `tsc --noEmit` | Strict TypeScript check (independent of `.next` build artifacts) |
| `npm run build` | `next build` | Production Next.js Turbopack build (`cacheComponents: true`) |

**Latest Observed Verification Results (`2026-12-15`):**
- `npm test` (`vitest run`): **PASSED** â€” `Test Files 16 passed (16)`, `Tests 105 passed (105)`, `0` skipped, `0` failed (`8.65s`). Note: intentional failure-path tests print `[SpendLens][ai-extract]` structured diagnostic logs to `stderr`.
- `npm run lint` (`eslint`): **PASSED** (`exit code 0`, `0` errors).
- `npm run typecheck` (`tsc --noEmit`): **PASSED** (`exit code 0`, `0` errors).

---

## 2. Test Architecture & Mock Boundaries

Vitest runs strictly offline in Node.js (`vitest.config.mts`) without calling live Gemini, Supabase, or Gmail SMTP servers:

- **Pure Unit Tests:** Cost engine modules (`src/lib/engine/`), `BigInt` picodollar arithmetic, Zod schemas, `MODEL_PRICING_CATALOG` invariants, `classifySdkError`, `sanitizePublicReportRecord`, `buildPublicReportMetadata`, `buildPublicReportOgModel`, dashboard view selectors, and `localStorage` snapshot parsers.
- **Route & Proxy Integration Tests:** Direct invocation of Next.js App Router handlers (`POST /api/ai/extract`, `POST /api/reports`, `POST /api/email/test`) using `NextRequest`, plus `decidePublicReportProxyAction` (`src/proxy.ts` decision logic).
- **Mocked External Service Tests:**
  - **Gemini API:** Custom `GeminiContentGenerator` mocks (`setGeminiGeneratorForTesting` or dependency injection).
  - **Supabase PostgreSQL:** `InMemoryRateLimitStore`, `InMemoryDailySpendStore`, and mocked `SupabaseClient` objects verifying exact RPC/table queries (`consume_rate_limit`, `reserve_gemini_budget`, `reconcile_gemini_budget`, `reports`, `leads`).
  - **Gmail SMTP / Nodemailer:** Mocked `EmailSendTransport` (`setEmailTransportForTesting` or dependency injection).

---

## 3. Assignment Requirement Verification

| Requirement | Verified Coverage in Current Suite |
| :--- | :--- |
| **At least 8 automated tests** | **105 tests** across **16 test files**. |
| **At least 5 cost-engine tests** | **23 tests** across `tests/engine/base-cost.test.ts` (`8`), `tests/engine/levers.test.ts` (`8`), and `tests/engine/combined-and-edge.test.ts` (`7`). |
| **Prove optimization levers are not double-counted** | Verified numerically in `tests/engine/combined-and-edge.test.ts` (mutually exclusive buckets on OpenAI and Mistral, conditional Anthropic stacking + single 20% Meterline discount, routing vs. downgrade mutual exclusion) and `tests/dashboard/dashboard-selectors.test.ts`. |
| **At least 2 tests validating LLM output** | **14 tests** across `tests/ai/extraction.test.ts` (`8`), `tests/ai/intake-review.test.ts` (`2`), `tests/ai/limits-and-route.test.ts` (`4`), plus `NaturalLanguageExtractionResultSchema` tests in `tests/schemas.test.ts` (`3`). |
| **Multi-page workspace coverage** | `tests/dashboard/multipage-workspace.test.ts` (`4` tests) passes alongside `workspace-state.test.ts` (`7`) and `dashboard-selectors.test.ts` (`5`). |

---

## 4. Test Suite Inventory by Domain (`16` Files Â· `105` Tests)

### A. Deterministic Cost Calculation Engine (`15` tests across 2 files)

#### `tests/engine/base-cost.test.ts` (`8` tests â€” Pure Unit)
- Exact monthly/annual input & output USD cost calculation from token math (`gpt-6.2-sol`).
- Cross-provider multi-workload summing without IEEE-754 floating-point drift (`Qwen/Qwen4-Max` + `gpt-6-luna`).
- Zero monthly requests and zero input/output tokens returning `$0` cleanly without `NaN` or `Infinity`.
- Scheduled pricing transitions for `gemini-3.8-flash` before and on `2027-01-01` via explicit `calculationDate`.
- Deprecated `gemini-4-argon` routing to `gemini-4-carbon` before and on `2026-12-15`.
- DeepSeek Peak vs. Off-Peak UTC rate blending via `offPeakTrafficPercent`.
- Anthropic `claude-haiku-5-5` `>100K` prompt-length pricing tier and context warnings.
- Unresolved/unknown model pricing (`pricingResolved: false`, `null` totals, explicit warning, never defaulted to `$0`).

#### `tests/engine/combined-and-edge.test.ts` (`7` tests â€” Pure Unit)
- **Anti-double-counting (OpenAI):** Verifies `cachingBatchCompatibility: "unsupported"` enforces `mutually_exclusive_buckets` (`$900` baseline â†’ `$606` post-token â†’ `$121.20` Meterline 20% discount â†’ `$484.80` optimized, `$415.20/mo` savings).
- **Anti-double-counting (Mistral):** Verifies `"unknown"` compatibility falls back safely to `mutually_exclusive_buckets` (`$112` â†’ `$70.70` â†’ `$14.14` Meterline â†’ `$56.56` optimized).
- **Conditional stacking (Anthropic):** Verifies `supported` caching + 50% batch stacking with explicit `cacheWriteShareOfRepeatedPrefix: 0.05` (`$900` â†’ `$361` â†’ `$72.20` Meterline â†’ `$288.80` optimized).
- Incomplete caching warning propagation when write/storage parameters are omitted.
- Mutual exclusion between model routing and model downgrade (`applyModelRouting=false` and precedence).
- Bitwise/numeric determinism across repeated invocations.
- Rejection of invalid and out-of-bounds inputs via `EngineAnalysisInputSchema`.

### B. Optimization Strategies (`8` tests)

#### `tests/engine/levers.test.ts` (`8` tests â€” Pure Unit)
- Prompt caching calculations for fee-free providers vs. `"incomplete"` status when write fees are unconfigured.
- Gemini 3.8 Flash cache-storage requirement: marks missing `cacheStorageHoursPerMonth` incomplete and computes exact storage fee when supplied.
- Skips caching below Gemini 4's `4,096`-token implicit prefix floor or when cached rate is unknown.
- Batch processing accuracy: avoids assuming 50% on Together AI (`0%` discount), DeepSeek (`unavailable`), and `gpt-6-luna` (`unknown`).
- Model downgrade quality-tier enforcement (`must_stay_frontier`, `good_enough_is_fine`, `cheapest_that_works`), deprecated-model exclusion, and max-3 alternative cap.
- Model routing quality/availability/task/context validation and rejection of invalid secondary models.
- Single application of Meterline's configurable committed-capacity discount (`20%` default and custom rates).
- Downgrade suitability across all three quality requirements, task types, and Together AI open-weight alternatives.

### C. Pricing Catalog & Zod Validation (`22` tests across 3 files)

#### `tests/pricing-catalog.test.ts` (`11` tests â€” Pure Unit)
- Catalog audit checks (`4` tests): valid provider and unique API IDs, `USD` / `per_1m_tokens` units, non-negative prices, official source URLs, Gemini `2026-12-15` deprecation & `2027-01-01` transitions, OpenAI/Anthropic/Mistral/DeepSeek/Together AI pricing verification, and no assumed batch/cached pricing when unsupported or unknown.
- Negative schema guards (`7` tests): duplicate `(provider, id)` rejection, missing/invalid official URLs, invalid pricing units and negative prices, invalid verification dates, invalid scheduled/deprecation dates, unknown pricing represented as `0`, and inconsistent batch/caching metadata.

#### `tests/schemas.test.ts` (`9` tests â€” Pure Unit)
- `WorkloadSchema` & `WorkloadCollectionSchema` (`6` tests): valid defaults, multi-provider collections, empty collection rejection, negative tokens / zero requests rejection, strict `0â€“100` percentage boundaries, and invalid `(provider, modelId)` rejection.
- `NaturalLanguageExtractionResultSchema` (`3` tests): inferred-value metadata + defaults, empty inference reason rejection, and verification of all 6 canonical task types, 3 quality requirements, 6 providers, legacy enum normalization, and safe `0%` inference logging.

#### `tests/smoke.test.ts` (`2` tests â€” Pure Unit)
- `@/` path alias resolution + `cn()` Tailwind class merging, and baseline Zod literal schema check.

### D. Gemini Extraction, Validation, Diagnostics & Route Controls (`14` tests across 3 files)

#### `tests/ai/extraction.test.ts` (`8` tests â€” Mocked Gemini Generator & Unit Error Classifier)
- Extracts and validates structured workloads with explicit, inferred, and missing fields (`mocked GeminiContentGenerator`).
- Supports `null` numeric fields without inventing numbers (`ExtractedWorkloadSchema`).
- Rejects invalid `(provider, modelId)` combos, out-of-range percentages, negative tokens, and extra hallucinated keys (`estimatedMonthlyCostUsd`).
- Handles malformed JSON (`INVALID_AI_OUTPUT`, HTTP `502`).
- Handles `TIMEOUT` (`504`), `UPSTREAM_RATE_LIMIT` (`503`), and unexpected upstream errors (`502`) without leaking secrets or stack traces.
- `classifySdkError` unit checks for `401`/`403` (`AI_AUTH_ERROR`), `404` (`UNSUPPORTED_MODEL`), `400` (`UPSTREAM_BAD_REQUEST`), `503` (`UPSTREAM_UNAVAILABLE`), `TimeoutError` (`TIMEOUT`), and `sanitizeDiagnosticMessage` key scrubbing (`AIza...`).
- Structured diagnostic logging (`errorCategory`, `providerStatus`, `providerCode`, `requestId`) on `503` failures and pre-flight budget release on `401` auth errors.
- Empty/safety-blocked Gemini responses (`blockReason: "SAFETY"`) logged with `responseId` and mapped cleanly.

#### `tests/ai/intake-review.test.ts` (`2` tests â€” Pure Unit)
- Stages extracted drafts for explicit review without adding to workloads or calculating costs until missing required fields are filled and approved.
- Preserves typed description and existing workloads when Gemini fails or budget is exhausted (manual fallback).

#### `tests/ai/limits-and-route.test.ts` (`4` tests â€” Route Integration with Mocked Gemini & In-Memory Guards)
- Sliding-window per-client rate limiting in `InMemoryRateLimitStore`.
- Stops calling Gemini (`callCount === 0`) once `$5/day` spend limit is reached (`429 DAILY_SPEND_LIMIT_REACHED`).
- `POST /api/ai/extract` returns `200`, `400` (short input), and `429` (`Retry-After` header) when rate limit is exceeded.
- Propagates `X-Request-Id` header + `requestId` body field and distinct `503 UPSTREAM_UNAVAILABLE` status without leaking credentials.

### E. Dashboard & Multi-Page Workspace (`16` tests across 3 files)

#### `tests/dashboard/multipage-workspace.test.ts` (`4` tests â€” Pure Unit & Static Secret Scan)
- Derives deterministic `costByModel` and `costDistribution` chart datasets from `calculateOptimizedPortfolio` + `buildDashboardViewModel`.
- Validates `spendlens.calculation.v1` snapshots, recovers from corrupted/outdated JSON, and detects stale results via `buildWorkspaceSignature`.
- Records non-PII saved report summaries (`recordSavedReport`) and deduplicates by `publicId`.
- Scans all 7 multi-page client component files (`AppShell.tsx`, `OverviewDashboard.tsx`, `WorkloadsPageClient.tsx`, `NewWorkloadPageClient.tsx`, `CostAnalysisClient.tsx`, `ReportsPageClient.tsx`, `PublicReportCharts.tsx`) for zero server-only secret references.

#### `tests/dashboard/workspace-state.test.ts` (`7` tests â€” Pure Unit with Mocked Storage)
- Adds, edits, and deletes workloads with Zod validation.
- Persists and restores workloads + options in `localStorage`.
- Safely recovers from corrupted JSON, outdated versions, or invalid stored models.
- Detects explicit cache write/storage configuration gaps (`detectCachingConfigGaps`).
- Runs `runSavingsCalculation` only via explicit invocation and handles empty/error states.
- Ignores mismatched storage writes safely.
- Persists multi-line manual drafts and AI extraction drafts across simulated reloads and clears cleanly.

#### `tests/dashboard/dashboard-selectors.test.ts` (`5` tests â€” Pure Unit)
- Derives KPIs, non-overlapping chart series, and up to 3 alternatives from engine output.
- Verifies `>$1,000/mo` Meterline committed-capacity banner threshold.
- Verifies `<$50/mo` efficiency notice + future price-drop notification placeholder.
- Flags incomplete caching configuration instead of assuming free fees.
- Separates confirmed totals from unresolved workloads when pricing is incomplete.

### F. Persistent Guards, Supabase Persistence, Public Sharing & Gmail SMTP (`30` tests across 4 files)

#### `tests/limits/persistent-guards.test.ts` (`7` tests â€” Mocked Supabase RPCs & In-Memory Concurrency)
- Concurrent `SupabaseRateLimitStore` `consume_rate_limit` RPC enforcement (`429` threshold).
- Concurrent pre-call Gemini budget reservations (`10` simultaneous callers cannot exceed `$0.05` test cap).
- UTC date rollover across `2026-12-13` â†’ `2026-12-14`.
- Missing `usageMetadata` conservative fallback billing (`> $0`) vs. verified usage reconciliation.
- Releases budget on `429 UPSTREAM_RATE_LIMIT`, holds conservative cost on `TIMEOUT`.
- `SupabaseDailySpendStore` RPC payload wiring (`reserve_gemini_budget`, `reconcile_gemini_budget`).
- Fail-closed `RateLimitBackendError` and HTTP `503 RATE_LIMIT_BACKEND_UNAVAILABLE` on `POST /api/reports` when Supabase RPC fails.

#### `tests/email/gmail-smtp-email.test.ts` (`8` tests â€” Mocked SMTP Transport & Route Integration)
- Reads `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and sanitized `EMAIL_FROM_NAME` server-side only.
- Blocks email config/send execution when `window` is defined.
- Configures `smtp.gmail.com:465` (`secure: true`, `pool: false`) and ignores client-supplied sender addresses.
- Maps `EAUTH` / `535` auth failures cleanly without leaking credentials.
- Rejects invalid recipient syntax (`400`) and SMTP recipient rejections (`422 EMAIL_REJECTED`).
- Maps timeouts and missing `messageId` responses as `failed` without throwing.
- Preserves saved `reports` and `leads` records when SMTP fails (`persistReportAndDispatchEmail`).
- Enforces payload validation, SMTP error mapping, and rate limiting on `POST /api/email/test`.

#### `tests/reports/supabase-and-reports.test.ts` (`7` tests â€” Mocked Fetch / SupabaseClient & Route Integration)
- `verifySupabaseConnection` health check with mocked `fetch` without exposing keys.
- `typeof window !== "undefined"` guards on server DB helpers + client file secret scan.
- `SupabaseReportsRepository` `createReport` & `createLead` column mapping.
- `POST /api/reports` ignores tampered client totals, recalculates deterministically on the server, strips PII from report payload, and emails via Gmail SMTP.
- Keeps report and lead saved in Supabase when Gmail SMTP fails.
- Deduplicates repeat submissions via `idempotencyKey` (`200` without re-saving or re-emailing).
- Rejects honeypot `website` spam (`400 SPAM_DETECTED`), invalid/oversized payloads (`413`), and enforces `429` rate limiting.

#### `tests/reports/public-sharing-and-og.test.ts` (`8` tests â€” Mocked Repository & Proxy/Metadata Unit)
- Validates `publicId` regex strictly and rejects malformed IDs without hitting DB.
- Confirms `findByPublicId` selects strictly non-PII columns (`public_id`, `schema_version`, `title`, `workloads`, `calculation_results`, `created_at`).
- Excludes lead PII, internal DB keys, and workload `notes` from `sanitizePublicReportRecord`.
- Handles Supabase errors gracefully without exposing credentials.
- Builds dynamic Open Graph & Twitter metadata via `buildPublicReportMetadata` without hardcoding `localhost`.
- Generates `PublicReportOgModel` data for valid and missing reports.
- Preserves public share URLs in dashboard response even when Gmail SMTP fails.
- Verifies `decidePublicReportProxyAction` (`src/proxy.ts`) index-only `existsByPublicId` check and `/report-not-found` HTTP `404` rewrite before streaming (and pass-through on DB errors).

---

## 5. Missing Coverage & Known Testing Limitations

1. **No Browser / UI DOM Tests in Automated Suite:** Vitest runs in `environment: "node"` (`vitest.config.mts`) with no React Testing Library/DOM rendering tests and no Playwright/Cypress suite. Earlier live Chrome DevTools browser QA was blocked (`DevToolsActivePort` missing), so responsive layouts (`1440px`, `1280px`, `768px`, `375px`) and interactive UI flows still require manual browser verification.
2. **Mocked External Services Only:** Automated Vitest tests never execute live requests against Gemini, Supabase PostgreSQL, or Gmail SMTP (`smtp.gmail.com:465`); live SQL RPC behavior (`supabase/migrations/202612130001_spendlens_phase6.sql`) and live API routes require manual or staging environment checks.
3. **No Code Coverage Percentage Report:** `@vitest/coverage-v8` / `istanbul` is not configured in `package.json`, so no statement/branch coverage percentage is reported.
4. **SDK Wrapper Retry Loop & Binary OG Image Rendering:** `tests/ai/extraction.test.ts` verifies `classifySdkError` and error propagation through mocked generators, while the live `@google/genai` `1Ã— 350 ms` retry loop inside `createOfficialGeminiGenerator` (`src/lib/ai/gemini.ts`) and PNG binary output from `ImageResponse` (`src/app/report/[publicId]/opengraph-image.tsx`) are not executed directly in Vitest (though `next build` compiles the OG route cleanly).
5. **No Load / Burst Concurrency Tests:** No `k6` or Artillery load tests exist to benchmark `10,000 reports/day` bursts or `gemini_daily_budgets` `FOR UPDATE` contention under multi-instance concurrency.
