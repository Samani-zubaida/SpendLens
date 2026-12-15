# SpendLens – Build & Implementation Log

Chronological daily engineering log for **SpendLens** (Meterline), covering the five completed build days from December 11 through submission on December 15, 2026 (**33 hours total**).

---

## Day 1 — 2026-12-11

**Hours worked:** 8

**Shipped today:**
- Initialized the Next.js 16 App Router workspace (`React` 19, `TypeScript`, `Tailwind CSS` 4, `ESLint`, `Vitest`), added `.env.example` and `.gitignore`, and pushed the initial commit (`16b6133` with initial `README.md` and architecture notes).
- Built modular Zod validation schemas in `src/lib/schemas/` (`provider`, `task-type`, `quality`, `model`, `workload`, `extraction`) enforcing strict numeric limits and `(provider, modelId)` membership checks.
- Researched and built the six-provider, 19-entry pricing catalog (`src/data/model-pricing.ts`, `verifiedAt: "2026-12-11"`) covering OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Together AI, along with initial `PRICING_SOURCES.md` and `MODEL_TIERS.md` docs and catalog validation tests.

**Learned:**
- Keeping pricing data strictly separated from calculation logic and enforcing catalog invariants with Vitest catches duplicate IDs, invalid dates, and accidental zero-cost defaults right away.
- Real LLM pricing varies along edge conditions—such as `gemini-3.8-flash` introductory rates vs. its scheduled `2027-01-01` increase, `gemini-4-argon` deprecation routing to `gemini-4-carbon`, DeepSeek Peak/Off-Peak UTC windows, and Together AI's `0%` batch rule.

**Stuck on:**
- First-pass catalog review turned up model ID and feature gaps (`gemini-4-argon` vs. `gemini-4-carbon`, plus missing official batch/cache rates on `gpt-6-luna`, `gemini-4-carbon`, `gemini-3.5-flash-lite`, `Qwen/Qwen3.5-9B`, and three Mistral models), which took time to re-audit and preserve cleanly as `null` / `"unknown"`.

**Tomorrow:**
- Implement the deterministic cost calculation engine, five optimization strategies, and Gemini natural-language workload extraction.

---

## Day 2 — 2026-12-12

**Hours worked:** 5

**Shipped today:**
- Implemented the pure TypeScript cost engine under `src/lib/engine/` (`money.ts`, `resolve-model-pricing.ts`, `calculate-base-cost.ts`, `calculate-model-downgrade.ts`, `calculate-caching-savings.ts`, `calculate-batch-savings.ts`, `calculate-model-routing.ts`, `calculate-committed-capacity.ts`, and `calculate-optimized-cost.ts`) with `BigInt` picodollar (`10^12`) fixed-point arithmetic.
- Built sequential, non-overlapping optimization logic across model downgrade/routing, prompt caching, batch processing, and Meterline's configurable `0.2` (20%) committed-capacity modeling assumption, documented in `ENGINE_METHODOLOGY.md`.
- Integrated `@google/genai` server-side extraction (`src/lib/ai/`, `POST /api/ai/extract`), `NaturalLanguageExtractionResultSchema`, `PROMPTS.md`, and the client intake/review components (`NaturalLanguageIntake`, `ExtractionReviewPanel`, `ManualWorkloadForm`) with manual fallback.

**Learned:**
- Separating probabilistic AI field parsing from deterministic financial math keeps calculations reproducible and unit-testable independently of Gemini.
- Silent caching assumptions (like defaulting write overhead to 5% or storage duration to 0 hours) distort estimates; requiring explicit parameters or marking caching `"incomplete"` is far more trustworthy.

**Stuck on:**
- Modeling caching and batch interactions safely across providers where documentation differs—Anthropic confirms Message Batch and prompt caching stack, whereas OpenAI Batch is modeled conservatively as mutually exclusive.

**Tomorrow:**
- Wire up the results dashboard and Recharts charts, persist reports and rate limits in Supabase PostgreSQL, and build public report sharing and CI.

---

## Day 3 — 2026-12-13

**Hours worked:** 7

**Shipped today:**
- Connected browser `localStorage` persistence (`storage.ts`), explicit **Calculate Savings** actions (`workspace-state.ts`), `ResultsDashboard`, and Recharts visualizations with `<$50` efficiency notices, `>$1,000` Meterline callouts, and incomplete-pricing banners.
- Implemented the Supabase backend migration (`supabase/migrations/202612130001_spendlens_phase6.sql` for `reports`, `leads`, `rate_limits`, `gemini_daily_budgets`, and `gemini_usage` with RLS and `FOR UPDATE` RPCs), server-side recalculation in `POST /api/reports`, `SaveReportCard`, initial Resend email delivery, and `$5.00/day` Gemini budget reservations.
- Built PII-stripped public report pages at `/report/[publicId]` (`public-report.ts`, `PublicReportView`), dynamic `generateMetadata()`, `1200×630` PNG social previews (`opengraph-image.tsx`), `.github/workflows/ci.yml`, and `src/proxy.ts`, committed in `d6b48e2` (including genuine pre-stream HTTP `404` responses).

**Learned:**
- With Next.js 16 `cacheComponents: true`, streaming `<Suspense>` boundaries send an initial HTTP `200` even when `notFound()` runs inside the boundary, so validating and checking `existsByPublicId` in `src/proxy.ts` before rendering is required for a genuine HTTP `404`.

**Stuck on:**
- Getting `/report/[publicId]` to return a true HTTP `404` on nonexistent IDs without turning off `cacheComponents` globally or duplicating database queries across `generateMetadata` and the page component (`React.cache` in `loadCachedPublicReport` solved the duplicate query).

**Tomorrow:**
- Verify GitHub Actions CI on a clean checkout and resolve email delivery restrictions around Resend's unverified-domain test mode.

---

## Day 4 — 2026-12-14

**Hours worked:** 8

**Shipped today:**
- Fixed the GitHub Actions CI TypeScript error (`0144a56` — `Cannot find name 'LayoutProps'` in `src/app/layout.tsx`) by replacing the ungenerated global type with explicit `Readonly<{ children: ReactNode }>` props so `tsc --noEmit` works on a fresh `npm ci` checkout without `.next/`.
- Migrated transactional report emails from Resend to **Gmail SMTP via Nodemailer** (`4b6c8fb`) using `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and `EMAIL_FROM_NAME` over `smtp.gmail.com:465` TLS (`pool: false` closing cleanly in `finally` for Vercel serverless functions) while preserving saved-report isolation when email delivery fails.

**Learned:**
- Relying on Next.js's generated `LayoutProps` passes locally after running `next dev` or `next build`, yet breaks clean CI runs where `tsc --noEmit` runs before `next build`.
- Switching from Resend's sandbox restriction to single-shot TLS Gmail SMTP lets me test report emails to arbitrary recipients without owning a custom verified domain.

**Stuck on:**
- Tracking down why `npm run typecheck` failed in GitHub Actions while succeeding locally until I checked `.next/dev/types/routes.d.ts` dependencies under clean checkout rules.

**Tomorrow:**
- Redesign the UI into a multi-page SaaS workflow, audit intake categories against assignment specifications, and finish the portfolio documentation and final verification.

---

## Day 5 — 2026-12-15

**Hours worked:** 5

**Shipped today:**
- Completed and pushed the multi-page SaaS UI redesign (`d23508a`, `f383e21`) with dedicated App Router pages (`/`, `/dashboard`, `/workloads`, `/workloads/new`, `/analysis`, `/reports`), `useSyncExternalStore` local persistence, and updated `README.md` screenshots and Google Drive walkthrough link (`5c06a21`–`ae8299c`).
- Audited workload intake and model tiers against assignment requirements: aligned the 6 canonical task types and 3 quality tiers (`must_stay_frontier`, `good_enough_is_fine`, `cheapest_that_works`) across manual intake, Zod schemas, Gemini prompts, and downgrade rules, and rendered omitted optional percentages in `ExtractionReviewPanel` as `Unstated (assumes 0%)`.
- Diagnosed a live `POST /api/ai/extract 502` error and upgraded `src/lib/ai/gemini.ts`, `extract-workload.ts`, and `route.ts` with granular error categories (`502`/`503`/`504`), single `350 ms` retry on transient `UPSTREAM_UNAVAILABLE` errors (within the `15,000 ms` timeout), `X-Request-Id` correlation, and key-redacted server logs.
- Completed and audited the submission documentation suite (`ARCHITECTURE.md` with 10 Mermaid diagrams, `RETRO.md`, `TESTS.md`, primary-source `PRICING_SOURCES.md` audit directly checking official provider pages, `MODEL_TIERS.md`, `PROMPTS.md`, `CUSTOMER_CONVERSATIONS.md` recording `1 of 3` genuine interviews plus pending templates, and proposed/hypothetical `GTM.md`, `UNIT_ECONOMICS.md`, `LANDING_COPY.md`, and `METRICS.md` measurement plans), updated `README.md` doc links, restored `tests/engine/combined-and-edge.test.ts`, and verified `lint`, `build`, `typecheck` (post-build), `git diff --check`, and Vitest (`16` files / `105` tests) passing locally.

**Learned:**
- Catching all upstream SDK failures under a generic `502` hides actionable root causes; structured error codes and `X-Request-Id` logs isolate auth, model-ID, quota, timeout, and Zod schema failures immediately.
- Direct HTTP inspection of official provider docs catches pricing/tier nuances that search summaries miss (such as Mistral's official model cards, OpenAI's developer batch/cache-write tables, and Together AI's `0%` non-audio batch rule).

**Stuck on:**
- Automated Chrome DevTools browser QA was blocked by local remote-debugging configuration (`DevToolsActivePort` missing), and a mid-run server restart left corrupted zero-filled `.next/types/` files that triggered `TS1127` until `npm run build` regenerated `.next/` cleanly (`tsc --noEmit` then exited `0`). Notice also that future features described in `GTM.md`, `UNIT_ECONOMICS.md`, and `METRICS.md` (billing tiers, drift alerts, UI event SDK) remain proposed plans rather than implemented code.

**Tomorrow:**
- This is the final build day (no further build day planned)—commit and push the completed documentation, redeploy to Vercel, perform a manual browser responsive walkthrough, and complete Interviews 02 and 03 to replace the pending customer templates.
