# SpendLens – Test Suite Overview

SpendLens uses **Vitest** (`vitest run`) in a Node.js environment with mocked external services (Gemini, Gmail SMTP, Supabase) for fast, deterministic, credential-free CI execution alongside targeted live integration checks.

## Test Commands

- `npm test` — Runs the full Vitest suite once (`vitest run`).
- `npm run test:watch` — Runs Vitest interactively.
- `npm run typecheck` — Strict TypeScript compiler check (`tsc --noEmit`).
- `npm run lint` — ESLint (`eslint-config-next` core-web-vitals + TypeScript).
- `npm run build` — Production Next.js Turbopack build (`next build`).

## Automated Test Suites (`tests/`)

| File | Scope & Key Coverage |
| :--- | :--- |
| `tests/smoke.test.ts` | Baseline project & schema sanity checks. |
| `tests/schemas.test.ts` | Zod validation for providers, task types, quality tiers, workloads, percentages, and invalid pairs. |
| `tests/pricing-catalog.test.ts` | Duplicate model ID detection, URL/date validation, unknown-vs-zero invariants, batch & caching flags. |
| `tests/engine/base-cost.test.ts` | Baseline monthly token costs, scheduled rate transitions, Haiku >100K tiers, DeepSeek off-peak blending. |
| `tests/engine/levers.test.ts` | Downgrades, prompt caching (with write/storage checks), batch pricing, routing splits, Meterline 20% discount. |
| `tests/engine/combined-and-edge.test.ts` | Non-overlapping lever stacking, zero/boundary cases, deprecation routing, determinism. |
| `tests/ai/extraction.test.ts` | Mocked Gemini extraction, explicit/inferred/missing fields, malformed JSON, timeouts, upstream failures. |
| `tests/ai/intake-review.test.ts` | Draft review state transitions and schema validation prior to approval. |
| `tests/ai/limits-and-route.test.ts` | Extraction endpoint rate limiting, `$5/day` budget blocking, and HTTP `400`/`200`/`429` status codes. |
| `tests/dashboard/workspace-state.test.ts` | Workload add/edit/delete, `localStorage` recovery on corrupted/outdated data, caching gap warnings, explicit calculation. |
| `tests/dashboard/dashboard-selectors.test.ts` | KPI parity, non-overlapping chart datasets, `$50` / `$1,000` thresholds, incomplete pricing/caching banners. |
| `tests/email/gmail-smtp-email.test.ts` | `GMAIL_USER` / `GMAIL_APP_PASSWORD` / `EMAIL_FROM_NAME` config, Nodemailer TLS transport options (`smtp.gmail.com:465`, `pool: false`), auth/recipient/SMTP failure handling, report persistence isolation, `/api/email/test`. |
| `tests/limits/persistent-guards.test.ts` | `SupabaseRateLimitStore` atomic RPC concurrency, fail-closed `RateLimitBackendError` (`503`), concurrent budget reservations, UTC rollover, missing `usageMetadata` fallback. |
| `tests/reports/supabase-and-reports.test.ts` | Supabase connection health, client secret isolation, report-lead association, server-side recalculation, idempotency deduplication, honeypot/size limits. |
| `tests/reports/public-sharing-and-og.test.ts` | Valid/invalid `publicId` lookup, PII/notes/internal-ID stripping, Supabase error handling, `generateMetadata()` canonical/OG/Twitter tags, OG image models, share URL fallback when email fails. |
