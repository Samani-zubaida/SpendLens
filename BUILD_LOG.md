# SpendLens – Build & Implementation Log

Chronological log of architectural and implementation milestones across Phases 1–7 for SpendLens (Meterline).

---

## Phase 1 — Project Initialization
- Initialized Next.js App Router application (`next` 16.5.1, React 19, TypeScript, Tailwind CSS v4, `src/` directory).
- Added core dependencies (`zod`, `recharts`, `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority`, `vitest`).
- Configured `.env.example`, `.gitignore`, `README.md`, and `ARCHITECTURE.md`.

## Phase 2 — Data Foundation, Zod Schemas & Pricing Catalog
- Implemented modular Zod schemas (`provider`, `task-type`, `quality`, `model`, `workload`, `extraction`) under `src/lib/schemas/`.
- Built and source-audited the verified 6-provider pricing catalog in `src/data/model-pricing.ts` covering OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Together AI, documented in `PRICING_SOURCES.md` and `MODEL_TIERS.md`.

## Phase 3 — Deterministic Cost & Optimization Engine
- Implemented pure, React-free, LLM-free TypeScript calculation modules under `src/lib/engine/` (`calculate-base-cost`, `calculate-caching-savings`, `calculate-batch-savings`, `calculate-model-downgrade`, `calculate-model-routing`, `calculate-committed-capacity`, `calculate-optimized-cost`).
- Removed silent caching assumptions (requiring explicit cache-write/storage configuration where providers charge fees) and documented formulas in `ENGINE_METHODOLOGY.md`.

## Phase 4 — Gemini Natural-Language Workload Intake
- Integrated official `@google/genai` server-side extraction (`src/lib/ai/`, `POST /api/ai/extract`) with Zod output validation (`NaturalLanguageExtractionResultSchema`), explicit inferred/missing field tracking, and `PROMPTS.md`.
- Implemented human-review intake UI (`WorkloadIntakeWorkspace`, `NaturalLanguageIntake`, `ExtractionReviewPanel`, `ManualWorkloadForm`) with manual fallback.

## Phase 5 — Results Dashboard & Cost Visualization
- Added safe Zod-validated `localStorage` persistence (`storage.ts`), inline workload editing/deletion (`WorkloadListSection`), engine-aligned settings (`OptimizationSettingsPanel`), and explicit **Calculate Savings** execution (`workspace-state.ts`).
- Built `ResultsDashboard`, `dashboard-selectors.ts`, and `SavingsCharts` (3 Recharts visualizations) enforcing `$50` / `$1,000` business messaging and incomplete-pricing warnings.

## Phase 6 — Supabase Backend, Persistent Guards, Transactional Email & Lead Capture
- Added `@supabase/supabase-js` and server-only client/repository (`src/lib/db/supabase.ts`, `src/lib/db/reports.ts`).
- Implemented transactional report email delivery (`src/lib/email/`, `POST /api/email/test`) and subsequently migrated from Resend to **Gmail SMTP via Nodemailer** (`smtp.gmail.com:465` TLS, `pool: false` for Vercel serverless compatibility, using `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and optional `EMAIL_FROM_NAME`) with strict error classification and persistence isolation.
- Created SQL migration `supabase/migrations/202612130001_spendlens_phase6.sql` (`reports`, `leads`, `rate_limits`, `gemini_daily_budgets`, `gemini_usage`, and atomic `FOR UPDATE` PostgreSQL RPCs) and applied it to the live Supabase project.
- Replaced in-memory runtime guards with Supabase-backed `SupabaseRateLimitStore` and atomic `SupabaseDailySpendStore`, implemented `POST /api/reports` with server-side recalculation, and added `SaveReportCard`.

## Phase 7 — Public Share Pages, Open Graph Previews & CI/CD
- Added PII-safe public report lookup (`findByPublicId` + `sanitizePublicReportRecord` in `src/lib/reports/public-report.ts`).
- Implemented `/report/[publicId]` App Router page (`src/app/report/[publicId]/page.tsx`, `not-found.tsx`, `src/components/report/PublicReportView.tsx`), dynamic `generateMetadata()`, and `1200×630` PNG `opengraph-image.tsx`.
- Integrated `ShareReportActions` (generated URL display, Copy Link, native Share with clipboard fallback, Open Report) into `SaveReportCard` and public report pages.
- Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` on Node 22.
