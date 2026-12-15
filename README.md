# SpendLens – LLM Cost Intelligence

**SpendLens** is a deterministic LLM cost intelligence and optimization web application built for **Meterline**. It helps developers, startups, and engineering teams analyze multi-provider LLM API usage, compute monthly and annual spending with verified pricing data, and estimate savings across model downgrades, prompt caching, batch processing, model routing, and committed capacity.

**Live Application:** [https://spend-lens-woad.vercel.app/](https://spend-lens-woad.vercel.app/)

---

## Table of Contents

- [Key Features](#key-features)
- [Screenshots](#screenshots)
- [Demo Video](#demo-video)
- [Technology Stack](#technology-stack)
- [Quick Start – Run Locally](#quick-start--run-locally)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [Decisions](#decisions)
- [Testing and CI/CD](#testing-and-cicd)
- [Project Documentation](#project-documentation)

---

## Key Features

### Workload Intake & Validation
- **Manual Workload Creation:** Multi-provider intake across OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Together AI (hosted open-weight models) with catalog-verified `(provider, modelId)` validation.
- **Gemini Natural-Language Extraction:** Converts plain-English usage descriptions into structured JSON using Google Gemini (`@google/genai`), validated strictly with Zod (`NaturalLanguageExtractionResultSchema`).
- **Explicit Human Review:** Separates explicit, inferred (with confidence and reason), and missing fields (`null`) in an editable review panel before any workload enters the calculation pipeline, with manual entry always available as a fallback.
- **Local Workspace Persistence:** Saves validated workloads and optimization settings in browser `localStorage` with schema validation and safe recovery on corrupted or outdated snapshots.

### Deterministic Cost & Optimization Engine
- **Pure TypeScript Cost Engine:** Zero LLM calls, network requests, or UI coupling inside `src/lib/engine/`.
- **Five Non-Overlapping Optimization Levers:**
  - **Model Downgrade:** Recommends up to three cheaper eligible models meeting the workload's quality tier, task type, availability, and context window requirements.
  - **Prompt Caching:** Applies verified cached input pricing against repeated prefix percentages, requiring explicit cache-write share and cache-storage hour inputs where providers charge those fees.
  - **Batch Processing:** Evaluates 24-hour deferrable request percentages using provider-verified batch input/output pricing without assuming uniform 50% discounts.
  - **Model Routing:** Splits configurable percentages of eligible traffic to lower-cost secondary models without inventing routing ratios.
  - **Meterline Committed Capacity:** Applies a configurable committed-capacity discount (default 20%) to remaining eligible spend after model and token optimizations, preventing double-counting.
- **BigInt Fixed-Point Arithmetic:** Computes token costs and portfolio sums using 12-decimal `BigInt` picodollar scaling (`10^12`) to prevent binary floating-point rounding drift.
- **Data-Driven Pricing Catalog:** Keeps pricing separate from calculation logic (`src/data/model-pricing.ts`), supporting scheduled rate transitions, prompt-length tiers, and peak/off-peak UTC rate blending.

### Dashboard, Persistence, Email & Sharing
- **Cost Analysis Dashboard & Visualizations:** Explicit **Calculate Savings** action displaying current spend, optimized spend, monthly savings, annualized savings, savings percentage, threshold notices (`<$50` and `>$1,000`), incomplete-pricing alerts, and three Recharts charts.
- **Workload-Level Breakdown:** Shows per-workload baseline vs. optimized costs, applied optimization strategies, calculation explanations, and up to three eligible alternative models.
- **Supabase Persistence & Lead Isolation:** Saves workloads, settings, and server-recalculated results in `reports` while storing contact records privately in `leads` with Row Level Security (RLS) enabled and idempotency protection.
- **Transactional Email Reports:** Dispatches HTML and plain-text report summaries via **Gmail SMTP and Nodemailer** (`smtp.gmail.com`, port `465`, TLS). Decoupled persistence ensures saved reports and leads remain intact even if email delivery fails.
- **Public Shareable Reports & Dynamic Open Graph Previews:** Serves PII-stripped reports at `/report/[publicId]` with genuine pre-stream HTTP `404` responses for invalid or nonexistent IDs (`src/proxy.ts`), per-report `generateMetadata()`, and dynamic `1200×630` PNG Open Graph images (`/report/[publicId]/opengraph-image`).
- **Rate Limiting & Budget Protection:** Enforces persistent PostgreSQL fixed-window rate limits and atomic pre-call `$5.00/day` Gemini budget reservations with post-call usage reconciliation.

---

## Screenshots

### 1. Workload Input
<img width="1920" height="1080" alt="2026-12-15 (23)" src="https://github.com/user-attachments/assets/1f2be6d7-fefc-4f16-b4fe-8b1ff54dd57e" />
<img width="1920" height="1080" alt="2026-12-15 (22)" src="https://github.com/user-attachments/assets/7b592d33-9649-42cd-ba3d-9ae296de75a5" />



### 2. Dashboard and Cost Analysis
<img width="1920" height="1080" alt="2026-12-15 (24)" src="https://github.com/user-attachments/assets/a0a01e91-e77f-4ff8-9900-5f2417bf3914" />
<img width="1920" height="1080" alt="2026-12-15 (25)" src="https://github.com/user-attachments/assets/d89969c0-18ad-4e2e-8dda-92c7d31ab800" />
<img width="1920" height="1080" alt="2026-12-15 (27)" src="https://github.com/user-attachments/assets/d627a4b8-8332-4587-a832-a6c9e9503041" />
<img width="1920" height="1080" alt="2026-12-15 (26)" src="https://github.com/user-attachments/assets/209102e3-0e50-4fa2-9352-15d5719c6691" />
<img width="1920" height="1080" alt="2026-12-15 (29)" src="https://github.com/user-attachments/assets/06cdc3b7-768a-4280-97bc-dfe7b386acb3" />
<img width="1920" height="1080" alt="2026-12-15 (28)" src="https://github.com/user-attachments/assets/08f03a98-381e-4b05-90f0-c80f0e60d3f8" />
<img width="1920" height="1080" alt="2026-12-15 (30)" src="https://github.com/user-attachments/assets/7ad43883-9d79-4726-8b93-16f0724e69bb" />

### 3. Public Shareable Report
<img width="1920" height="1080" alt="2026-12-15 (31)" src="https://github.com/user-attachments/assets/2d5f4070-0cf0-495f-8ea6-14a998c89177" />
<img width="1920" height="1080" alt="2026-12-15 (32)" src="https://github.com/user-attachments/assets/ffbd9aa2-4eb0-478c-89c9-a741ef5ff3ee" />


---

## Demo Video

[Watch SpendLens Demo Walkthrough. Do download t,its quit large (Google Drive)](https://drive.google.com/drive/u/0/folders/1MmOIlXPffTqwH5u5WP8d6wZMRcl1ttlG)

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Framework & UI** | Next.js 16 (App Router, Cache Components, Proxy), React 19, TypeScript |
| **Styling & Components** | Tailwind CSS 4, `shadcn/ui` (Radix UI, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`) |
| **Validation** | Zod |
| **Charts** | Recharts |
| **AI Extraction** | Google Gemini API (`@google/genai`) |
| **Database & Guardrails** | Supabase PostgreSQL (`@supabase/supabase-js`) with RLS and PL/pgSQL RPCs |
| **Transactional Email** | Nodemailer over Gmail SMTP (`smtp.gmail.com:465`, TLS) |
| **Testing** | Vitest |
| **CI/CD & Hosting** | GitHub Actions, Vercel |

---

## Quick Start – Run Locally

### Prerequisites

- **Node.js:** 22+ (tested on `v22.14.0`)
- **npm:** 10+ (tested on `10.9.8`)
- Accounts/credentials for optional live integrations (Supabase project, Google Gemini API key, and Gmail address with a 16-character Google App Password). The deterministic cost calculator works locally even before external integrations are configured.

### 1. Clone the Repository

```bash
git clone https://github.com/Samani-zubaida/SpendLens.git
cd SpendLens
```

### 2. Install Dependencies

```bash
npm ci
```

### 3. Create `.env.local`

```bash
cp .env.example .env.local
```

Populate the required variables in `.env.local` (see [Environment Variables](#environment-variables)). Never commit `.env.local` or any real secrets.

### 4. Apply Supabase SQL Migration (For Database, Guards & Report Saving)

Execute [supabase/migrations/202612130001_spendlens_phase6.sql](supabase/migrations/202612130001_spendlens_phase6.sql) once in your Supabase SQL Editor or via `supabase db push` to create the `reports`, `leads`, `rate_limits`, `gemini_daily_budgets`, and `gemini_usage` tables along with their RLS policies and atomic RPCs.

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 6. Run Quality Checks & Production Build

```bash
npm run lint        # ESLint
npm run typecheck   # TypeScript compiler check (tsc --noEmit)
npm test            # Vitest automated test suite
npm run build       # Production Next.js build
npm start           # Start built production server locally
```

---

## Environment Variables

All credentials are strictly server-only unless prefixed with `NEXT_PUBLIC_`. Client components never access `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GMAIL_USER`, or `GMAIL_APP_PASSWORD`.

| Variable | Required | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `SUPABASE_URL` | Required for DB / API guards | `https://your-project.supabase.co` | Server-side Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Optional (checked by env health utility) | `sb_publishable_...` | Public client key (never used for privileged writes) |
| `SUPABASE_SECRET_KEY` | Required for DB / API guards | `sb_secret_...` | Server-only Supabase secret key for `reports`, `leads`, and RPCs |
| `GEMINI_API_KEY` | Required for AI intake | `AIza...` | Server-only Google Gemini API key for workload extraction |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model ID used for structured JSON extraction |
| `LLM_DAILY_SPEND_CAP_USD` | Optional | `5.00` | Daily UTC spending cap enforced across Gemini extraction calls |
| `GMAIL_USER` | Required for email delivery | `spendlens-sender@gmail.com` | Authenticated Gmail address used as the SMTP sender (`from` and `auth.user`) |
| `GMAIL_APP_PASSWORD` | Required for email delivery | `xxxx xxxx xxxx xxxx` | 16-character Google App Password for `GMAIL_USER` |
| `EMAIL_FROM_NAME` | Optional | `SpendLens` | Display name formatted alongside `GMAIL_USER` |
| `NEXT_PUBLIC_APP_URL` | Optional locally; recommended in prod | `https://spend-lens-woad.vercel.app` | Canonical base URL for email links, SEO canonical tags, and Open Graph metadata |
| `AI_EXTRACT_RATE_LIMIT_MAX` | Optional | `10` | Max requests per window for `POST /api/ai/extract` |
| `AI_EXTRACT_RATE_LIMIT_WINDOW_MS` | Optional | `60000` | Window size in milliseconds for `POST /api/ai/extract` |
| `EMAIL_RATE_LIMIT_MAX` | Optional | `5` | Max requests per window for `POST /api/email/test` |
| `EMAIL_RATE_LIMIT_WINDOW_MS` | Optional | `60000` | Window size in milliseconds for `POST /api/email/test` |
| `REPORT_SAVE_RATE_LIMIT_MAX` | Optional | `10` | Max requests per window for `POST /api/reports` |
| `REPORT_SAVE_RATE_LIMIT_WINDOW_MS` | Optional | `60000` | Window size in milliseconds for `POST /api/reports` |

### Safe `.env.local` Example

```env
NEXT_PUBLIC_APP_URL=

GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
LLM_DAILY_SPEND_CAP_USD=5.00

SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key_here
SUPABASE_SECRET_KEY=your_supabase_secret_key_here

GMAIL_USER=your-gmail-address@gmail.com
GMAIL_APP_PASSWORD=your_google_app_password_here
EMAIL_FROM_NAME=SpendLens
```

---

## Deployment

Follow these steps to deploy SpendLens on **Vercel**:

1. **Import Repository:** Connect `https://github.com/Samani-zubaida/SpendLens.git` in the Vercel dashboard using the Next.js framework preset.
2. **Prepare Supabase & Apply Migrations:** Run [supabase/migrations/202612130001_spendlens_phase6.sql](supabase/migrations/202612130001_spendlens_phase6.sql) in your production Supabase project's SQL Editor so tables, RLS policies, and PostgreSQL RPCs exist before traffic arrives.
3. **Configure Environment Variables in Vercel:** Add `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `EMAIL_FROM_NAME`, and optional overrides (`GEMINI_MODEL`, `LLM_DAILY_SPEND_CAP_USD`).
4. **Set Production Canonical URL:** Configure `NEXT_PUBLIC_APP_URL` to:
   ```text
   https://spend-lens-woad.vercel.app/
   ```
   This ensures email report links, canonical link tags, and Open Graph image URLs point to the production domain rather than relative paths.
5. **Deploy:** Trigger a production deployment on `main`.
6. **Verify Deployed Functionality:**
   - Test both Gemini extraction and manual workload entry, then click **Calculate Savings**.
   - Save a report via **Save Report** and confirm a unique `/report/<publicId>` URL is generated and returned alongside the email delivery status.
   - Visit `/report/<publicId>` and `/report/<publicId>/opengraph-image` to confirm public rendering (`HTTP 200`), zero lead PII exposure, and PNG social card generation.
   - Visit an invalid path such as `/report/invalid-id` and verify it returns `HTTP 404` with `<meta name="robots" content="noindex" />`.

*(Note: Gmail SMTP uses single-shot TLS connections with `pool: false` and closes the socket in a `finally` block so serverless functions on Vercel leave no persistent background connections.)*

---

## Decisions

### Decision 1: Deterministic calculations instead of AI-generated financial calculations
Gemini (`src/lib/ai/`) is used solely to extract structured workload fields from natural-language input, while `src/lib/engine/` performs all financial math deterministically in pure TypeScript. LLMs are non-deterministic and prone to arithmetic errors, whereas SpendLens must produce identical, auditable results for identical inputs. The trade-off is maintaining a curated pricing catalog and explicit calculation rules in code, which guarantees reproducibility and strict separation between intake parsing and cost accounting.

### Decision 2: BigInt fixed-point arithmetic
All monetary arithmetic in [src/lib/engine/money.ts](src/lib/engine/money.ts) converts decimal values into `BigInt` picodollars scaled by `10^12` with half-up division instead of performing raw IEEE-754 floating-point math. Token prices per million tokens often involve sub-cent fractions where binary floats accumulate drift across workloads and sequential optimization stages. The trade-off is extra conversion helpers around inputs and serialized numeric outputs, in exchange for exact intermediate decimal precision.

### Decision 3: Unknown prices remain unresolved
Models or optimization levers with missing pricing data (`null` cached/batch prices, `"unknown"` catalog status, or unconfigured cache-write and cache-storage inputs in `calculate-caching-savings.ts`) are flagged as incomplete or unavailable rather than defaulted to `$0.00`. Silently assuming zero cost would fabricate misleading savings on models that bill cache writes or hourly cache residency. The trade-off is requiring explicit user configuration for optional caching fees and presenting partial totals with warnings when inputs are incomplete.

### Decision 4: Human-reviewed AI extraction
Natural-language extraction outputs are parsed by `NaturalLanguageExtractionResultSchema`, presented in `ExtractionReviewPanel` with explicit, inferred, and `null` missing-field markers, and must be validated and approved by the user before entering the workload list. Manual workload entry remains available at all times if Gemini is unconfigured, rate-limited, or exceeds its daily budget. The trade-off is one extra review step compared to instant one-click calculation, preventing hallucinated defaults from distorting cost estimates.

### Decision 5: Server-side security and budget protection
Privileged operations—saving reports and leads (`POST /api/reports`), calling Gemini (`POST /api/ai/extract`), and sending Gmail SMTP emails (`POST /api/email/test`)—run exclusively in Next.js Route Handlers using server-only secrets, Supabase RLS with private `leads` isolation, atomic PostgreSQL fixed-window rate limiting (`consume_rate_limit`), and atomic `$5.00/day` Gemini budget reservations (`reserve_gemini_budget` / `reconcile_gemini_budget`). While a simpler client-only or in-memory setup would require less SQL infrastructure, serverless cold starts cannot enforce shared rate limits or spend caps reliably without persistent database locking.

---

## Testing and CI/CD

SpendLens uses **Vitest** (`vitest run`) in a Node.js environment with mocked external APIs (Gemini, Supabase RPCs/repositories, and Nodemailer SMTP transports) so tests are fast, deterministic, and require zero live credentials.

- **Verified Commands:**
  - `npm run lint` — Runs ESLint (`eslint-config-next` core-web-vitals + TypeScript rules).
  - `npm run typecheck` — Runs strict TypeScript checking (`tsc --noEmit`) with zero dependency on generated `.next` files.
  - `npm test` — Runs the full Vitest suite (`16` test files, `105` tests covering schemas, catalog audits, engine math, caching/batch/routing/discount levers, Gemini extraction & error diagnostics, multi-page workspace state, persistent rate/budget guards, Gmail SMTP errors, report persistence isolation, public `/report/[publicId]` privacy, pre-stream 404 proxy logic, and Open Graph metadata).
  - `npm run build` — Runs the production Next.js Turbopack build (`cacheComponents: true`).
- **GitHub Actions CI (`.github/workflows/ci.yml`):**
  - Triggers automatically on every `push` and `pull_request` targeting `main`.
  - Runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` on Node.js 22 with `permissions: { contents: read }` and no production secrets.

---

## Project Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System layers, diagrams, LLM bounds, scalability, security controls, and trade-offs.
- [ENGINE_METHODOLOGY.md](ENGINE_METHODOLOGY.md) — Deterministic cost formulas, caching/batch compatibility rules, and lever stacking order.
- [PRICING_SOURCES.md](PRICING_SOURCES.md) — Official provider pricing evidence audit (`2026-12-15`) and catalog methodology.
- [MODEL_TIERS.md](MODEL_TIERS.md) — Quality-tier classification criteria (`high`, `balanced`, `economical`), task types, and limitations.
- [PROMPTS.md](PROMPTS.md) — Gemini structured extraction system prompt, JSON schema, generation settings, and guardrails.
- [TESTS.md](TESTS.md) — Detailed breakdown of all Vitest test suites (`16` files, `105` tests).
- [BUILD_LOG.md](BUILD_LOG.md) — Chronological five-day implementation log (`2026-12-11` to `2026-12-15`).
- [RETRO.md](RETRO.md) — Development retrospective and self-rating.
- [GTM.md](GTM.md) — Zero-budget 30-day go-to-market plan and target audience strategy.
- [UNIT_ECONOMICS.md](UNIT_ECONOMICS.md) — Hypothetical SaaS pricing, separated COGS, CAC scenarios, and `$1M` ARR model.
- [CUSTOMER_CONVERSATIONS.md](CUSTOMER_CONVERSATIONS.md) — Customer discovery log (`1 of 3` genuine interviews completed).
- [LANDING_COPY.md](LANDING_COPY.md) — Hero, supporting benefits, `MOCKED` social-proof placeholders, and five FAQs.
- [METRICS.md](METRICS.md) — Proposed North Star metric, three input metrics, instrumentation plan, and pivot threshold.
