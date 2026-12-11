# SpendLens – LLM Cost Intelligence

**SpendLens** is an LLM Cost Intelligence and Optimization web application built for **Meterline**. It helps developers, founders, and engineering teams analyze multi-provider LLM API usage, compute deterministic monthly and annual spending, explore cheaper model alternatives, and estimate potential savings across caching, batch pricing, model routing, and Meterline's 20% committed-capacity discount.

---

## Technology Stack

- **Framework:** Next.js (App Router) with React & TypeScript (`src/` directory)
- **Styling & UI:** Tailwind CSS v4, `shadcn/ui` (Radix + `lucide-react` + `class-variance-authority` + `clsx` + `tailwind-merge`)
- **Validation:** Zod
- **Visualizations:** Recharts
- **Testing:** Vitest
- **Planned Integrations (Phases 3–6):**
  - **Gemini API** for natural-language workload extraction (structured JSON)
  - **Supabase PostgreSQL** for leads, privacy-safe public reports, rate limits, and daily spend tracking
  - **Resend** for transactional report emails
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

## Implementation Status

- **Phase 1 (Complete):** Next.js App Router, TypeScript, Tailwind CSS v4, `shadcn/ui`, Zod, Recharts, Vitest, Git, `.env.example`, `README.md`, and `ARCHITECTURE.md`.
- **Phase 2 (Complete):** Modular Zod schemas, verified multi-provider pricing catalog (`src/data/model-pricing.ts`), `PRICING_SOURCES.md`, `MODEL_TIERS.md`, and automated schema/catalog tests.
- **Phases 3–6 (Planned):** Deterministic cost engine, Gemini extraction + $5/day guard, multi-provider UI & Recharts dashboard, lead capture + Resend + public reports + dynamic OG images, CI/CD, and final verification.
