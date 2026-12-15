# SpendLens — Landing Page Copy

- **Target Route:** `/` ([`LandingPage.tsx`](src/components/landing/LandingPage.tsx))
- **Product Positioning:** Deterministic, workload-level LLM cost intelligence built for Meterline.

---

## 1. Hero

- **Headline (7 words / 8 hyphen-split):**
  **Take Control of Multi-Provider LLM Workload Spending.**
- **Subheadline (23 words):**
  Understand token costs across six LLM providers, compare deterministic model and caching optimizations, and share cost analysis reports without AI math guesswork.
- **Primary CTA:**
  **`Analyze Your Workloads`** *(routes to `/workloads`)*
- **Secondary Navigation Link:**
  `Explore How It Works` *(scrolls to workflow overview)*

---

## 2. Supporting Product Benefits

### 1. Manual and Gemini-Powered Workload Intake
Describe AI pipelines in plain English on `/workloads/new`—parsed server-side via Google Gemini (`gemini-3.5-flash-lite` default) into structured JSON—or enter workloads directly using the multi-line manual builder. If rate limits or the `$5.00/day` Gemini extraction cap are reached, manual entry remains immediately available.

### 2. Mandatory Review and Correction Before Calculation
Extracted workloads pause inside an interactive review panel rather than entering calculations automatically. Each field displays provenance badges (**`Explicit`**, **`Inferred`**, **`Missing — required`**, or **`Unstated (assumes 0%)`**), allowing engineering leads to edit values and verify `WorkloadSchema` completeness before approval.

### 3. Deterministic Cost Engine (`src/lib/engine/`)
All spending and savings math executes in pure TypeScript using 12-decimal `BigInt` picodollar (`10^12`) arithmetic—never an LLM. Calculations honor explicit pricing dates (`calculationDate`), prompt-length tiers (`claude-haiku-5-5 > 100K`), scheduled rate transitions (`gemini-3.8-flash` on `2027-01-01`), and DeepSeek UTC Peak/Off-Peak blending.

### 4. Six Supported Providers and 19 Catalog Entries
Compare **19 catalog entries** (**18 active** models plus deprecated `gemini-4-argon` auto-routing to `gemini-4-carbon`) across **OpenAI**, **Anthropic**, **Google Gemini**, **Mistral**, **DeepSeek**, and **Together AI** (hosted open-weight models), stored cleanly in [`src/data/model-pricing.ts`](src/data/model-pricing.ts).

### 5. Five Non-Overlapping Optimization Strategies
Evaluate **model downgrade** (up to three eligible cheaper models matching quality requirement, task type, and context window), **prompt caching**, **24-hour batch processing**, **model routing** (mutually exclusive with downgrade), and SpendLens's **20% committed-capacity modeling assumption** sequentially so savings are never double-counted.

### 6. Transparent Assumptions and Unresolved Pricing Safeguards
Unknown token prices remain `null` (`pricingResolved: false`) instead of silently evaluating as `$0.00`. When a model charges cache-write or storage fees and those configuration inputs are omitted, SpendLens flags caching savings as **`incomplete`** with explicit warnings.

### 7. Shareable Public Cost Reports
Save verified snapshots (`POST /api/reports`) to Supabase PostgreSQL to generate unique, non-sequential `/report/[publicId]` URLs with dynamic Open Graph preview images (`/report/[publicId]/opengraph-image`), genuine HTTP `404` handling for invalid IDs, and optional Gmail SMTP / Nodemailer email delivery.

---

## 3. Social Proof — `MOCKED`

> [!WARNING]
> **MOCKED PLACEHOLDER SECTION — DO NOT PUBLISH AS REAL CUSTOMER EVIDENCE**
> SpendLens does not yet have public customer testimonials, partner logos, or production usage telemetry approved for the landing page. The placeholders below are explicitly labeled **`MOCKED`** structural slots for layout validation only.

- **`MOCKED` — Placeholder Customer Quote 01:** `[MOCKED — Placeholder Engineering Lead Testimonial Slot: Placeholder for future post-launch feedback on multi-provider workload visibility; do not substitute fabricated quotes.]`
- **`MOCKED` — Placeholder Customer Quote 02:** `[MOCKED — Placeholder Startup CTO Slot: Reserved for future real testimonial with permission after live pilot usage.]`
- **`MOCKED` — Placeholder Logo & Metric Bar:** `[MOCKED — Zero live customer logos, user counts, or total-dollars-saved banners until genuine telemetry and written consent are collected.]`

---

## 4. Frequently Asked Questions (5 FAQs)

### 1. Is my data stored?
Unsaved workload drafts, approved workloads, and engine settings stay locally in your browser's `localStorage` so refreshing does not wipe your session. Data is saved to Supabase PostgreSQL only when you explicitly click **Save Report** (`POST /api/reports`), which stores the server-recalculated report snapshot in `reports` and stores your email (plus optional company, role, and monthly AI spend) privately in `leads` protected by Row Level Security (RLS). Plain-English AI extraction calls also record anonymized token/cost metadata in `gemini_usage` strictly to enforce the `$5.00/day` budget guard.

### 2. How accurate is this?
SpendLens calculates numbers deterministically with `BigInt` picodollar precision using explicit formulas and catalog rules (`2026-12-11` snapshot with audited discrepancies noted in [`PRICING_SOURCES.md`](PRICING_SOURCES.md)), including context tiers, UTC off-peak schedules, and scheduled `2027-01-01` price changes. Even so, outputs are **planning estimates, not guaranteed invoices**: real bills vary with live cache hit rates, thinking tokens, tool schemas, retries, regional endpoints, and upstream pricing updates. Unresolved rates stay `pricingResolved: false` rather than `$0`, and missing caching write/storage inputs mark caching estimates `incomplete`.

### 3. Which LLM providers does SpendLens support?
SpendLens supports **6 providers** and **19 catalog models** (**18 active** recommendation targets): **OpenAI** (`gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6-luna`), **Anthropic** (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`), **Google Gemini** (`gemini-4-carbon`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, plus deprecated `gemini-4-argon` auto-routing to `gemini-4-carbon` effective `2026-12-15`), **Mistral** (`mistral-large-4`, `mistral-medium-3-5`, `mistral-small-2603`, `ministral-3b-2512`), **DeepSeek** (`deepseek-v4-pro`, `deepseek-flash`), and **Together AI** serverless open-weight models (`Qwen/Qwen4-Max`, `deepseek-ai/DeepSeek-V4.1-Flash`, `Qwen/Qwen3.5-9B`).

### 4. Does Gemini calculate my savings?
No. Gemini (`gemini-3.5-flash-lite` by default) is used **solely** to parse optional plain-English descriptions into structured draft workload JSON validated by Zod (`NaturalLanguageExtractionResultSchema`), returning `null` for unstated quantities instead of guessing. Every baseline spend figure, alternative model rank, and optimization saving is calculated deterministically in pure TypeScript ([`src/lib/engine/`](src/lib/engine)) after you review and approve your workloads.

### 5. Can I share my cost analysis?
Yes. Saving an analysis creates a unique, non-sequential public URL at `/report/[publicId]` with dynamic Open Graph preview images (`/report/[publicId]/opengraph-image`) and optional email delivery via Gmail SMTP / Nodemailer. Before rendering publicly, [`sanitizePublicReportRecord`](src/lib/reports/public-report.ts#L85) strips all email addresses, company names, job roles, internal database UUIDs, and freeform workload notes so only read-only cost and workload breakdown data are shared, while nonexistent IDs return a genuine HTTP `404`.
