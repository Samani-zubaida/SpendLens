# SpendLens – Architecture & Technical Decisions

**Product:** SpendLens – LLM Cost Intelligence and Optimization Platform  
**Organization:** Meterline  
**Status:** Phases 1–7 Implemented (Deterministic Cost Engine, Gemini Intake, Results Dashboard, Supabase + Gmail SMTP Persistence, Public Sharing, Open Graph & CI)

---

## 1. Architectural Overview

SpendLens separates user interface rendering, AI-assisted input parsing, pricing data, deterministic financial calculation, and database/email side effects into distinct layers:

1. **Presentation Layer (`src/app`, `src/components`)**
   - Built with Next.js App Router, React, TypeScript, Tailwind CSS, `shadcn/ui`, and Recharts.
   - Contains **no** API secrets and **no** embedded pricing formulas.
2. **Validation Layer (`src/lib/schemas`)**
   - Uses **Zod** as the single source of truth for validating manual workload forms, AI-extracted JSON, catalog entries, lead capture submissions, and API payloads.
   - Modules:
     - `provider.ts` — Supported providers (`openai`, `anthropic`, `google`, `mistral`, `deepseek`, `together`).
     - `task-type.ts` — Workload task categories (`classification`, `extraction`, `summarization`, `coding`, `reasoning`, `chat_support`, `content_generation`).
     - `quality.ts` — Quality requirement & model tier enums (`high`, `balanced`, `economical`).
     - `model.ts` — `ModelCatalogEntrySchema` enforcing currency (`USD`), unit (`per_1m_tokens`), feature availability (`available`, `unavailable`, `unknown`), scheduled price transitions, off-peak pricing, and `verified` vs `unknown` nullability invariants.
     - `workload.ts` — `WorkloadSchema` & `WorkloadCollectionSchema` enforcing numeric bounds, `0–100` percentage limits, non-negative tokens, `(provider, modelId)` catalog membership, and AI-inferred field metadata.
     - `extraction.ts` — `ExtractedWorkloadSchema` & `NaturalLanguageExtractionResultSchema` wrapping workloads with `inferredFields`, `summary`, `assumptions`, and `warnings`.
3. **Pricing Catalog (`src/data/model-pricing.ts`)**
   - Stores verified provider and model pricing metadata separately from calculation code, validated at load time against `ModelCatalogEntrySchema`.
   - Every entry links to an official pricing URL and `verifiedAt` date (`PRICING_SOURCES.md`), with unverified values explicitly represented as `null` or `"unknown"`.
4. **Deterministic Cost & Optimization Engine (`src/lib/engine` — Upcoming)**
   - Pure TypeScript functions with zero network calls, zero React dependencies, and zero LLM involvement.
   - Will consume `WorkloadCollection` + `MODEL_PRICING_CATALOG` to compute baseline monthly/annual spend, model downgrade recommendations, prompt caching savings, batch pricing savings, routing splits, and the **20% Meterline committed-capacity discount**.
5. **Server-Only Integration Layer (`src/lib/ai`, `src/lib/limits`, `src/lib/db`, `src/lib/email`)**
   - Runs strictly inside Next.js Route Handlers / Server Components (`GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD` are never exposed to client bundles).

---

## 2. How Schemas & Pricing Catalog Connect to the Cost Engine

```text
[Manual UI Input / Plain-English Gemini JSON]
                    │
                    ▼
   WorkloadCollectionSchema / ExtractionSchema (Zod)
   - Rejects negative tokens/requests & invalid percentages
   - Verifies (provider, modelId) exists in catalog
   - Preserves inferredFields confidence & reason metadata
                    │
                    ▼  (Strictly typed `Workload[]`)
       [Future Deterministic Cost Engine] ◀── [MODEL_PRICING_CATALOG]
   - Reads USD per 1M token rates & feature flags
   - Handles `pricingStatus === "unknown"` or `null` cache/batch
     fields gracefully without inventing fallback rates
   - Applies scheduledPriceChange / offPeakPricing rules transparently
```

Key contract guarantees for the upcoming engine:
- **Unit consistency:** Every catalog rate is guaranteed to be `USD` per `1M` tokens (`per_1m_tokens`), eliminating unit-conversion ambiguity.
- **No silent guessing:** When `cachedInputPricePer1M` is `null` (e.g., `claude-haiku-5-5`, `gemini-3.5-flash-lite`, `mistral-small-2603`) or `batchPricing` is `"unknown"` / `"unavailable"`, the engine can deterministically skip or flag that optimization lever instead of fabricating savings.
- **Cross-provider safety:** `WorkloadSchema` rejects mismatched `(provider, modelId)` pairs before the engine ever runs.

---

## 3. Technical Decisions to Document & Maintain

| ID | Topic | Decision & Rationale |
| :--- | :--- | :--- |
| **TD-01** | **Deterministic Engine Isolation** | Keep `src/lib/engine/` free of React, Next.js, and network calls so calculations are 100% reproducible across browser previews, server verification, and Vitest unit tests. LLMs are never used for arithmetic. |
| **TD-02** | **Pricing Data Separation & Provenance** | Keep model pricing in `src/data/model-pricing.ts` separate from calculation logic. Every price entry carries an official URL and `verifiedAt` date (`2026-12-11`), documented in `PRICING_SOURCES.md`. Unverified values are marked `null` / `"unknown"`. |
| **TD-03** | **Transparent Downgrade Heuristics** | Match cheaper alternatives using `QualityRequirementSchema` (`high`, `balanced`, `economical`) and `TaskTypeSchema` rules documented in `MODEL_TIERS.md`, avoiding fabricated benchmark retention percentages. |
| **TD-04** | **Savings Lever Stacking Order** | Document the exact order of operations for prompt caching, batch pricing, traffic routing, and the **20% Meterline committed-capacity discount** in the cost engine phase so savings never double-count unexpectedly. |
| **TD-05** | **Persistent Rate Limiting & $5/Day Spend Cap** | Serverless environments (Vercel) do not preserve in-memory `Map` counters across cold starts or concurrent lambdas. Daily Gemini token cost and rate-limit buckets will be persisted in Supabase PostgreSQL so the $5/day cap is reliably enforced. |
| **TD-06** | **PII Isolation on Public Reports** | Store contact details (`leads`) in a separate table from public report snapshots (`reports`), key public URLs with high-entropy non-sequential IDs (`public_id`), and strip all PII from public pages and dynamic OG images. |
| **TD-07** | **Server-Side Recalculation on Save** | Never persist client-calculated totals directly. `POST /api/reports` will validate raw workload inputs with Zod and recalculate outputs server-side to prevent tampering. |
| **TD-08** | **Strict Secret Isolation & RLS** | Keep all third-party API keys server-only (never `NEXT_PUBLIC_`), enable Supabase Row Level Security (RLS) on all tables, and restrict privileged writes to server routes. |
| **TD-09** | **Catalog Representation of Time/Schedule Modifiers** | DeepSeek publishes Peak vs. Off-Peak UTC rates (`offPeakPricing`) and Google Gemini publishes a scheduled rate change on `gemini-3.8-flash` (`2027-01-01` via `scheduledPriceChange`). Modeling these explicitly in `ModelCatalogEntrySchema` keeps special pricing rules data-driven rather than hardcoded in formulas. |

---

## 4. Security Controls Summary

- **Environment hygiene:** `.env.local` and secret `.env*` files are gitignored; `.env.example` contains documented placeholders only.
  - **Prompt injection & untrusted AI output:** Natural-language input length is bounded, Gemini is restricted to structured JSON extraction, and `NaturalLanguageExtractionResultSchema` validates all fields before downstream use.
  - **Cost protection:** Persistent PostgreSQL per-key fixed-window rate limiting (`SupabaseRateLimitStore` via atomic `consume_rate_limit` RPC; `InMemoryRateLimitStore` sliding-window fallback for isolated tests) plus a hard `$5.00/day` Gemini spend limit enforced via atomic pre-call reservations before calling the Gemini API.
  - **Email security, serverless transport & failure isolation (`src/lib/email/`):**
    - Uses **Nodemailer** over `smtp.gmail.com` (port `465`, TLS `secure: true`, `pool: false`) and closes the connection in a `finally` block after each send so Vercel serverless invocations leave no lingering sockets.
    - `GMAIL_USER` and `GMAIL_APP_PASSWORD` stay strictly server-side (`typeof window !== "undefined"` guard + server route handlers).
    - `GMAIL_USER` is always the authenticated sender alongside sanitized `EMAIL_FROM_NAME` (defaulting to `SpendLens`); arbitrary client-supplied sender addresses are ignored.
    - **Failure isolation:** `persistReportAndDispatchEmail` decouples report/lead persistence from Gmail SMTP delivery so saved reports and leads remain intact even if SMTP fails, and the UI/API never report `"sent"` without a confirmed `messageId` and empty `rejected` array.

---

## 5. Public Sharing, Open Graph Previews & CI Architecture (Phase 7)

- **Public Route (`/report/[publicId]`):** Server Component wrapped in `<Suspense>` (`cacheComponents: true` compatible) using `loadCachedPublicReport` (`React.cache`) to share a single Supabase query between `generateMetadata()` and page rendering.
- **Column-Level & View-Model Privacy Filtering:** `SupabaseReportsRepository.findByPublicId` explicitly selects only `public_id, schema_version, title, workloads, calculation_results, created_at`. `sanitizePublicReportRecord` strips freeform workload `notes`, internal `id`/`workloadKey` values, and any lead fields.
- **Pre-Stream HTTP 404 Enforcement (`src/proxy.ts`):** Because Next.js 16 `cacheComponents: true` streams `<Suspense>` pages with initial `200` headers, `src/proxy.ts` (matched on `/report/:publicId`) rejects malformed IDs in memory (`0` DB queries) and performs a minimal indexed `public_id` existence check (`checkPublicReportExists`), rewriting invalid or nonexistent IDs to `/report-not-found` (`notFound()` static boundary) so callers receive a genuine HTTP `404`, branded not-found UI, and `<meta name="robots" content="noindex" />`. Database errors fall through cleanly to render the service-unavailable state rather than a false `404`.
- **Dynamic Open Graph Image (`/report/[publicId]/opengraph-image`):** Uses Next.js `ImageResponse` (`1200×630` PNG, flexbox-only Satori layout, zero external assets/fonts) rendering sanitized public spend metrics with a clean branded fallback if a report ID is missing or unavailable.
- **Canonical URL Policy:** `getConfiguredAppOrigin()` resolves `NEXT_PUBLIC_APP_URL` or Vercel runtime URLs (`VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL`) and omits canonical tags rather than hardcoding `localhost` when no public origin is configured.
- **CI Workflow (`.github/workflows/ci.yml`):** Executes `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` on Node 22 for `main` pushes and PRs without production secrets.
