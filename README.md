# SpendLens – LLM Cost Intelligence

**SpendLens** is an LLM Cost Intelligence and Optimization web application built for **Meterline**. It helps developers, founders, and engineering teams analyze multi-provider LLM API usage, compute deterministic monthly and annual spending, explore cheaper model alternatives, and estimate potential savings across caching, batch pricing, model routing, and Meterline's 20% committed-capacity discount.

---

## Technology Stack

- **Framework:** Next.js (App Router) with React & TypeScript (`src/` directory)
- **Styling & UI:** Tailwind CSS v4, `shadcn/ui` (Radix + `lucide-react` + `class-variance-authority` + `clsx` + `tailwind-merge`)
- **Validation:** Zod
- **Visualizations:** Recharts
- **Testing:** Vitest
- **Integrations:**
  - **Gemini API** for natural-language workload extraction (structured JSON)
  - **Supabase PostgreSQL** for leads, privacy-safe public reports, rate limits, and daily spend tracking
  - **Gmail SMTP (Nodemailer)** for transactional report emails
  - **GitHub Actions** for CI & **Vercel** for deployment

---

## Getting Started Locally

### 1. Prerequisites

- Node.js 22+ (verified on `v22.14.0`)
- npm 10+ (verified on `10.9.8`)

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy the template file and populate secrets locally when needed for Phases 3–5:

```bash
cp .env.example .env.local
```

> `.env.local` is ignored by Git. Never commit real API keys or service-role credentials.

### Email Configuration (Gmail SMTP via Nodemailer)

SpendLens sends transactional report emails exclusively from server-side code (`src/lib/email/`, `POST /api/email/test`, and `POST /api/reports`) using **Nodemailer** over Gmail SMTP (`smtp.gmail.com`, port `465`, TLS `secure: true`, `pool: false` for Vercel serverless compatibility).

- **Server-only credentials:**
  ```env
  GMAIL_USER=your-gmail-address@gmail.com
  GMAIL_APP_PASSWORD=your_16_char_google_app_password
  EMAIL_FROM_NAME=SpendLens
  ```
- **Sender integrity:** `GMAIL_USER` is always used as the authenticated sender address (`SpendLens <GMAIL_USER>`); arbitrary client-supplied sender addresses are never accepted.
- **Recipient support:** Emails can be sent to any syntactically valid recipient email address, subject to Gmail sending limits and policies.
- **Report safety:** Saved reports and workspace data remain preserved in Supabase even if Gmail SMTP fails or rejects a delivery attempt.

### 4. Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Next.js development server (`http://localhost:3000`) |
| `npm run build` | Creates the optimized production build |
| `npm run start` | Runs the production server after building |
| `npm run lint` | Runs ESLint across the workspace |
| `npm run typecheck` | Runs TypeScript strict type-checking (`tsc --noEmit`) |
| `npm test` | Runs the Vitest test suite once |
| `npm run test:watch` | Runs Vitest in watch mode |

---

## Data Foundation & Pricing Catalog (Phase 2)

- **Modular Zod Schemas (`src/lib/schemas/`):**
  - `provider.ts`, `task-type.ts`, `quality.ts`, `model.ts`, `workload.ts`, `extraction.ts`, and `index.ts`.
  - Validates provider/model pairs against the catalog, rejects negative token/request counts, enforces `0–100` percentage bounds, supports multi-workload collections, and tracks AI `inferredFields` metadata.
- **Verified Pricing Catalog (`src/data/model-pricing.ts`):**
  - Covers OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Together AI (hosted open-weight models) in `USD` per `1M` tokens (`per_1m_tokens`).
  - Pricing provenance and caveats are documented in [PRICING_SOURCES.md](file:///d:/zubaida/PrimeCode/SpendLens/PRICING_SOURCES.md); tier classification rules and limitations are in [MODEL_TIERS.md](file:///d:/zubaida/PrimeCode/SpendLens/MODEL_TIERS.md).

---

## How Phase 2 Connects to the Future Cost Engine

1. Any user input or AI extraction JSON is parsed first through `WorkloadCollectionSchema` / `NaturalLanguageExtractionResultSchema` so the future cost engine receives strictly typed, bounded data (`Workload[]`).
2. The cost engine (`src/lib/engine/`, Phase 3+) will look up each workload's `(provider, modelId)` in `src/data/model-pricing.ts` without mixing calculation formulas into the pricing data file.
3. Entries with `pricingStatus: "unknown"` or `null` feature prices (such as unverified cache-read rates or unavailable Batch APIs) signal the future engine to surface explicit `"unknown"` / ineligible states instead of guessing numbers.

---

## Public Reports, Open Graph Previews & CI/CD (Phase 7)

### Public Report URL Structure & Privacy Model
- Saved reports receive a 16-character URL-safe non-sequential `publicId` served at **`/report/[publicId]`**.
- Server-side lookup (`getPublicReportByPublicId`) queries **only** allowlisted columns (`public_id, schema_version, title, workloads, calculation_results, created_at`) and passes them through `sanitizePublicReportRecord`.
- Private lead fields (`leads`: email, company, job role, reported spend), internal database UUIDs, `idempotency_key`, and freeform workload `notes` are **never** returned or rendered on `/report/[publicId]` or inside Open Graph images.
- Invalid or missing `publicId` values are intercepted before streaming by [src/proxy.ts](file:///d:/zubaida/PrimeCode/SpendLens/src/proxy.ts) (`decidePublicReportProxyAction` + [report-not-found](file:///d:/zubaida/PrimeCode/SpendLens/src/app/report-not-found/page.tsx)) to return a genuine HTTP `404` alongside the branded not-found UI and `noindex` metadata; database errors fall through safely to render a sanitized service-unavailable message.

### Dynamic Open Graph Previews
- `generateMetadata()` in [page.tsx](file:///d:/zubaida/PrimeCode/SpendLens/src/app/report/%5BpublicId%5D/page.tsx) sets unique titles, descriptions, `openGraph` (`type: "website"`), `twitter` (`summary_large_image`), and `alternates.canonical` (when `NEXT_PUBLIC_APP_URL` or Vercel deployment URLs are configured—never hardcoding `localhost` as a production canonical).
- [opengraph-image.tsx](file:///d:/zubaida/PrimeCode/SpendLens/src/app/report/%5BpublicId%5D/opengraph-image.tsx) renders a `1200×630` PNG via Next.js `ImageResponse` displaying SpendLens branding, estimated monthly savings, current vs. optimized monthly spend, savings percentage, and annualized savings without external font/image dependencies or PII.

### Environment Variables
Copy `.env.example` to `.env.local` and configure:
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `GEMINI_API_KEY`, `GEMINI_MODEL`, `LLM_DAILY_SPEND_CAP_USD`
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `EMAIL_FROM_NAME` (optional, defaults to `SpendLens`)
- `NEXT_PUBLIC_APP_URL` (production origin such as `https://spendlens.yourdomain.com`; leave empty locally unless testing canonical tags)

### Testing Report Sharing & Social Previews Locally
1. Run `npm run dev` (or `npm run build && npm run start`).
2. Add a workload, click **Calculate Savings**, and submit **Save Report** (even if SMTP delivery fails, the report remains saved and reveals **Copy Link**, **Share**, and **Open Report**).
3. Open `/report/<publicId>` and inspect `<head>` meta tags (`og:title`, `og:description`, `og:image`, `twitter:card`) and visit `/report/<publicId>/opengraph-image` directly in the browser to confirm the `1200×630` PNG renders cleanly.
4. Once deployed to a public HTTPS URL (with `NEXT_PUBLIC_APP_URL` configured), validate live crawler previews using the Facebook Sharing Debugger or X/LinkedIn Card Validators.

### GitHub Actions CI
- [.github/workflows/ci.yml](file:///d:/zubaida/PrimeCode/SpendLens/.github/workflows/ci.yml) runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` on pushes and pull requests to `main` using Node.js 22 without requiring production credentials.

---

## Implementation Status

- **Phase 1 (Complete):** Next.js App Router, TypeScript, Tailwind CSS v4, `shadcn/ui`, Zod, Recharts, Vitest, Git, `.env.example`, `README.md`, and `ARCHITECTURE.md`.
- **Phase 2 (Complete):** Modular Zod schemas, verified multi-provider pricing catalog (`src/data/model-pricing.ts`), `PRICING_SOURCES.md`, `MODEL_TIERS.md`, and automated schema/catalog tests.
- **Phase 3 (Complete):** Deterministic cost & optimization engine (`src/lib/engine/`), non-overlapping lever stacking, and `ENGINE_METHODOLOGY.md`.
- **Phase 4 (Complete):** Gemini structured JSON intake (`src/lib/ai/`, `/api/ai/extract`), human review panel, and `PROMPTS.md`.
- **Phase 5 (Complete):** Connected workload management, `localStorage` persistence, optimization controls, and Recharts Results Dashboard.
- **Phase 6 (Complete):** Supabase PostgreSQL schema & RPCs, persistent fixed-window rate limiting, atomic `$5/day` Gemini budget guard, transactional email integration (migrated to Gmail SMTP / Nodemailer), and `POST /api/reports` lead capture.
- **Phase 7 (Complete):** Public share pages (`/report/[publicId]`), dynamic metadata & `1200×630` Open Graph images, dashboard sharing controls, GitHub Actions CI, and updated documentation.
