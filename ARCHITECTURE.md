# SpendLens — System Architecture

> **Product:** SpendLens — LLM Cost Intelligence and Optimization Platform (Meterline)
>
> **Runtime:** Next.js 16.5.1 (App Router) · React 19 · TypeScript 5 · Tailwind CSS 4 · Supabase PostgreSQL · Google Gemini API · Nodemailer (Gmail SMTP)

---

## 1. High-Level System Architecture

SpendLens isolates **UI presentation**, **probabilistic AI extraction**, **deterministic financial math**, and **server-only persistence/dispatch** into seven distinct layers.

```mermaid
flowchart TB
    subgraph L1["1. User Interface (src/app, src/components)"]
        UI_Landing["Landing Page (/)"]
        UI_Dash["OverviewDashboard (/dashboard)"]
        UI_Workloads["WorkloadsPageClient (/workloads)"]
        UI_Analysis["CostAnalysisClient & AnalysisCharts (/analysis)"]
        UI_Reports["ReportsPageClient (/reports)"]
        UI_Public["PublicReportView (/report/[publicId])"]
    end

    subgraph L2["2. Workload Intake (src/components/calculator)"]
        Intake_Manual["ManualWorkloadForm (/workloads/new)"]
        Intake_NL["NaturalLanguageIntake (/workloads/new)"]
        Intake_Review["ExtractionReviewPanel (Review & Edit)"]
        Intake_LS[("Browser localStorage\nworkspace, calculation, intakeDraft, savedReports")]
    end

    subgraph L3["3. AI Extraction & Validation (src/app/api/ai/extract, src/lib/ai, schemas, limits)"]
        AI_Route["POST /api/ai/extract"]
        AI_Guards["checkExtractRateLimit & reserve/reconcileGeminiBudget"]
        AI_Gemini["gemini.ts & extract-workload.ts"]
        Zod["Zod Validation (ExtractRequest, Extraction, Workload, SaveReport)"]
    end

    subgraph L4["4. Deterministic Calculation Engine (src/lib/engine, src/data)"]
        Catalog["MODEL_PRICING_CATALOG (src/data/model-pricing.ts)"]
        PricingRes["resolveEffectiveModelPricing (Dates, Peak/Off-Peak, Tiers)"]
        BaseCost["calculateBaseCost & BigInt Picodollar Math (money.ts)"]
        Aggregator["calculateOptimizedPortfolio (Non-Overlapping Pipeline)"]
    end

    subgraph L5["5. Optimization Strategies (src/lib/engine)"]
        Opt_Down["1. Model Downgrade"]
        Opt_Route["2. Model Routing"]
        Opt_Cache["3. Prompt Caching"]
        Opt_Batch["4. Batch Processing"]
        Opt_Meter["5. Meterline 20% Committed Capacity"]
    end

    subgraph L6["6. Persistence & Report Generation (src/app/api/reports, email, reports, db)"]
        Rep_Route["POST /api/reports & POST /api/email/test"]
        Rep_Save["save-report.ts (Server Recalculation + Orchestration)"]
        Rep_Public["public-report.ts, proxy.ts & OpenGraph ImageResponse"]
        Rep_Email["send-report-email.ts & report-dispatch.ts"]
        Rep_Repo["SupabaseReportsRepository (src/lib/db/reports.ts)"]
    end

    subgraph L7["7. External Services"]
        Ext_Gemini(("Google Gemini API\ngemini-3.5-flash-lite"))
        Ext_Supa[("Supabase PostgreSQL\nreports, leads, rate_limits, gemini_usage")]
        Ext_SMTP(("Gmail SMTP\nsmtp.gmail.com:465 TLS"))
    end

    UI_Dash <--> Intake_LS
    UI_Workloads <--> Intake_LS
    UI_Analysis <--> Intake_LS
    UI_Reports <--> Intake_LS

    Intake_Manual -->|"WorkloadSchema"| Zod
    Intake_Manual --> Intake_LS
    Intake_NL --> AI_Route
    AI_Route --> AI_Guards
    AI_Route --> AI_Gemini
    AI_Gemini <--> Zod
    Zod -->|"Catalog check"| Catalog
    AI_Gemini --> Ext_Gemini
    AI_Guards --> Ext_Supa
    AI_Route --> Intake_Review
    Intake_Review -->|"Approved Workload[]"| Intake_LS

    UI_Workloads -->|"Explicit Calculate"| Aggregator
    UI_Analysis -->|"Explicit Calculate"| Aggregator
    Aggregator --> PricingRes
    PricingRes --> Catalog
    Aggregator --> BaseCost
    Aggregator --> L5
    L5 --> Catalog

    UI_Analysis -->|"Save Report"| Rep_Route
    UI_Analysis -->|"Test Email"| Rep_Route
    Rep_Route --> AI_Guards
    Rep_Route --> Rep_Save
    Rep_Save --> Zod
    Rep_Save --> Aggregator
    Rep_Save --> Rep_Repo
    Rep_Repo --> Ext_Supa
    Rep_Save --> Rep_Email
    Rep_Email --> Ext_SMTP

    UI_Public --> Rep_Public
    Rep_Public --> Rep_Repo
```

---

## 2. End-to-End Flows & Gemini Extraction Pipeline

### 2.1 Plain-English & Manual Intake to Final Report

Both intake methods produce strict `Workload` records validated by [`WorkloadSchema`](src/lib/schemas/workload.ts) before entering the deterministic engine. **Gemini never computes prices or savings.**

```mermaid
flowchart TB
    subgraph AI_Path["Probabilistic AI Intake Path (Zero Financial Math)"]
        A1["Plain-English Description (/workloads/new)"] --> A2["POST /api/ai/extract"]
        A2 --> A3["Gemini Structured JSON Extraction\n(explicit, inferred, missing metadata)"]
        A3 --> A4["Zod Validation (NaturalLanguageExtractionResultSchema)"]
        A4 --> A5["User Review & Correction (ExtractionReviewPanel)\nUnstated percentages show Unstated (assumes 0%)"]
    end

    subgraph Manual_Path["Manual Intake Path"]
        M1["ManualWorkloadForm (/workloads/new)\nMulti-line structured inputs"]
    end

    A5 -->|"convertDraftToValidatedWorkload"| ValidWL["Validated Workload[] in localStorage\n(spendlens.workspace.v1)"]
    M1 -->|"WorkloadSchema"| ValidWL

    subgraph Det_Path["Deterministic Execution Pipeline (Zero LLM Involvement)"]
        ValidWL -->|"Explicit Calculate Action"| D1["Deterministic Calculation Engine\n(BigInt 10^12 picodollars)"]
        D1 --> D2["5-Lever Optimization Comparison\n(Downgrade, Caching, Batch, Routing, 20% Meterline)"]
        D2 --> D3["Results Dashboard (/analysis)\nRecharts + Threshold Guidance"]
        D3 -->|"Save Report Form"| D4["POST /api/reports\nServer Recalculation + Supabase + SMTP Email"]
        D4 --> D5["Public Report (/report/[publicId])\nSanitized Snapshot + 1200x630 OG PNG"]
    end
```

| Responsibility | Google Gemini (`src/lib/ai/`) | Deterministic Engine (`src/lib/engine/`) |
| :--- | :--- | :--- |
| **Role** | Extracts draft parameters and flags `explicitFields` / `inferredFields` / `missingFields` | Computes exact baseline costs, optimization savings, and ranked alternatives |
| **Pricing & Math** | Forbidden by `EXTRACTION_SYSTEM_INSTRUCTION` | `BigInt` picodollar math against [`MODEL_PRICING_CATALOG`](src/data/model-pricing.ts) |
| **User Approval** | Staged in `ExtractionReviewPanel`; never auto-added or auto-calculated | Runs only on explicit calculation or server-side save verification |

### 2.2 Gemini Extraction Request Sequence

Implemented across [`src/app/api/ai/extract/route.ts`](src/app/api/ai/extract/route.ts), [`src/lib/ai/extract-workload.ts`](src/lib/ai/extract-workload.ts), and [`src/lib/ai/gemini.ts`](src/lib/ai/gemini.ts).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (/workloads/new)
    participant API as POST /api/ai/extract
    participant ReqVal as ExtractRequestSchema
    participant RL as checkExtractRateLimit
    participant BG as Daily Budget Guard
    participant Gem as Gemini API
    participant ZodOut as Extraction Zod Schema

    B->>API: POST { description } (<= 32 KB)
    API->>RL: consume_rate_limit(extract:clientKey)
    alt Rate Limit Backend Unavailable
        RL-->>API: RateLimitBackendError
        API-->>B: 503 RATE_LIMIT_BACKEND_UNAVAILABLE
    else Rate Limit Exceeded
        RL-->>API: allowed=false (Retry-After)
        API-->>B: 429 RATE_LIMITED
    else Allowed
        API->>ReqVal: safeParse(body) (10-2,000 chars)
        alt Invalid Input
            ReqVal-->>API: validation issues
            API-->>B: 400 INVALID_REQUEST
        else Valid Input
            API->>BG: reserve_gemini_budget(2,000 in / 1,500 out)
            alt Daily $5.00 Cap Reached
                BG-->>API: allowed=false
                API-->>B: 429 DAILY_SPEND_LIMIT_REACHED
            else Reserved (requestId)
                API->>Gem: generateContent(temperature=0, 15s AbortController)
                alt Timeout / Auth / Model / Upstream Failure
                    Gem-->>API: Classified GeminiClientError
                    API->>BG: reconcile(released if pre-gen rejection, else failed_conservatively_billed)
                    API-->>B: 504 TIMEOUT / 503 UNAVAILABLE or AUTH / 502 BAD_REQUEST
                else Raw JSON Returned
                    Gem-->>API: text + usageMetadata
                    API->>BG: reconcile_gemini_budget(usageMetadata or 1,500/1,000 fallback)
                    API->>ZodOut: JSON.parse + safeParse(NaturalLanguageExtractionResultSchema)
                    alt Malformed JSON / Schema Mismatch / Blocked Empty Output
                        ZodOut-->>API: validation error + structured log
                        API-->>B: 502 INVALID_AI_OUTPUT
                    else Valid Extraction
                        ZodOut-->>API: Draft workloads + provenance metadata
                        API-->>B: 200 OK + X-Request-Id
                    end
                end
            end
        end
    end
```

---

## 3. Deterministic Cost & Optimization Engine

The engine in [`src/lib/engine/`](src/lib/engine/index.ts) is pure TypeScript with zero React, network, or LLM calls. Unknown pricing is **never coerced to `$0`**: unresolved models stop optimization safely (`pricingResolved: false`) and surface explicit portfolio warnings.

```mermaid
flowchart TB
    In["Validated EngineWorkload[] + EngineOptions\n(calculationDate, offPeakTrafficPercent, caching config, routing, 20% discount)"]
    In --> Res["resolveEffectiveModelPricing\n- Deprecation routing (e.g. gemini-4-argon -> gemini-4-carbon)\n- Scheduled changes (e.g. gemini-3.8-flash 2027-01-01)\n- DeepSeek UTC off-peak blend / Haiku >100K tiers"]

    Res --> Known{"pricingResolved === true\nand input/output != null?"}
    Known -->|"No (unknown pricing)"| Unres["Mark pricingResolved: false\nExclude from confirmed totals + emit warning\n(Never treat unknown price as $0)"]
    Known -->|"Yes"| Base["calculateBaseCost\nBigInt picodollars (10^12)\nMonthly & Annual Baseline"]

    Base --> Indep["Independent Standalone Lever Evaluation"]
    subgraph Levers["5 Optimization Levers Evaluated Standalone"]
        L_Down["Model Downgrade\nCheaper models >= quality floor,\nsupportedTaskTypes, context window"]
        L_Cache["Prompt Caching\nRequires verified cached rate +\nexplicit write/storage config if billed"]
        L_Batch["Batch Processing\nVerified batch rates on deferrable24hPercent\n(Does not assume flat 50%)"]
        L_Route["Model Routing\nExplicit split across primary +\ncheaper verified secondary model"]
        L_CC["Meterline Committed Capacity\nConfigurable 20% discount"]
    end
    Indep --> Levers

    Levers --> Comb["Sequential Non-Overlapping Combination (calculate-optimized-cost.ts)"]
    subgraph StagePipeline["Anti-Double-Counting Combination Order"]
        S1["Stage 1: Model Selection (Mutually Exclusive)\nModel Routing OR Model Downgrade OR Original Model"]
        S2["Stage 2: Token Optimizations\nStack Caching + Batch ONLY if provider supports stacking (Anthropic);\notherwise partition into mutually exclusive buckets"]
        S3["Stage 3: Committed Capacity\nApply 20% Meterline discount ONCE to eligible post-token spend"]
        S1 --> S2 --> S3
    end
    Comb --> StagePipeline

    StagePipeline --> Out["PortfolioOptimizationSummary\nBaseline, Standalone Levers, Combined Spend, Monthly/Annual Savings, Alternatives"]
    Unres --> Out
```

> **Monetary Precision (`src/lib/engine/money.ts`):** All USD calculations convert floats into `BigInt` picodollars ($10^{12}$), scale fractional token splits by $10^4$, round half-up deterministically, and convert back to 6-decimal USD numbers to eliminate IEEE-754 floating-point drift.

---

## 4. LLM Cost and Latency Controls

```mermaid
flowchart LR
    R["Incoming POST"] --> P["Payload Size\n<= 32 KB"]
    P --> V["Prompt Schema\n10-2,000 chars"]
    V --> RL["Persistent Rate Limit\n10 req / 60s"]
    RL --> BR["Daily Budget Reserve\n$5.00 / UTC day"]
    BR --> G["Gemini API\ntemp=0, 15s timeout"]
    G --> RT["Bounded Retry\n1x 350ms on 5xx/socket"]
    RT --> ZV["Strict Zod Check\nNaturalLanguageSchema"]
    ZV --> REC["Budget Reconcile\nActual or fallback tokens"]
```

| Control | Implemented Behavior (Verified in Source) | Purpose |
| :--- | :--- | :--- |
| **Single-purpose AI scope** | Called only in [`POST /api/ai/extract`](src/app/api/ai/extract/route.ts); calculations and reports use zero LLM calls | Eliminates recurring LLM spend during exploration and recalculation |
| **Payload & prompt bounds** | `32 KB` body limit (`MAX_EXTRACT_BODY_BYTES`); `10–2,000` chars (`ExtractRequestSchema`); max `25` workloads | Prevents oversized prompt token consumption and memory abuse |
| **Model & timeout** | `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `temperature: 0`, `15,000 ms` `AbortController` | Bounds per-call token rate and caps hanging request latency |
| **Bounded transient retry** | At most **1** retry after `350 ms` on `UPSTREAM_UNAVAILABLE` if `>3,000 ms` remain ([`gemini.ts`](src/lib/ai/gemini.ts)) | Recovers from transient `5xx`/socket blips without retrying `400`/`401`/`403`/`404`/`429` |
| **Persistent rate limiter** | Supabase `consume_rate_limit` fixed-window RPC (`10 req / 60,000 ms` per IP); fails closed with `503` | Prevents per-IP burst abuse across serverless instances |
| **Daily spend reservation** | `reserve_gemini_budget` (`FOR UPDATE` on `gemini_daily_budgets`) reserves `2,000` in / `1,500` out tokens vs. `$5.00/day` (`LLM_DAILY_SPEND_CAP_USD`) | Prevents concurrent requests from exceeding the daily cap via race conditions |
| **Budget reconciliation** | Reconciles `usageMetadata` tokens or `1,500` in / `1,000` out fallback; releases pre-gen errors (`401`/`403`/`404`/`400`/`429`), conservatively bills `TIMEOUT`/`5xx` | Ensures missing metadata never logs `$0.00` while avoiding unfair charges on rejections |
| **Draft persistence & fallback** | `localStorage` (`spendlens.intakeDraft.v1`) saves drafts & descriptions; errors route cleanly to [`ManualWorkloadForm`](src/components/calculator/ManualWorkloadForm.tsx) | Prevents duplicate Gemini calls on refresh and keeps calculator usable when AI stops |
| **Synchronous DB footprint** | 3 sequential RPCs per extraction (`consume_rate_limit`, `reserve`, `reconcile`); no AI cache, streaming, or queue | Keeps flow simple while bounding cost strictly per HTTP invocation |

---

## 5. Database, Report Lifecycle & Technology Stack

### 5.1 Browser Storage vs. Server Persistence & Public Sharing

```mermaid
flowchart TB
    subgraph Browser["Browser Client State (localStorage Only)"]
        LS_Work[("spendlens.workspace.v1\nValidated Workload[] & EngineOptions")]
        LS_Calc[("spendlens.calculation.v1\nCached Summary + Stale Fingerprint")]
        LS_Hist[("spendlens.savedReports.v1\nLocal Saved History (max 50)")]
    end

    subgraph SaveFlow["Server Persistence & Email Dispatch (POST /api/reports)"]
        SR1["1. Rate Limit (10/60s) + Honeypot + Zod (128 KB max)"]
        SR2["2. Idempotency Check (idempotency_key)"]
        SR3["3. Server-Side Deterministic Recalculation\n(Ignores client totals)"]
        SR4["4. Persist reports + leads (16-char base64url public_id)"]
        SR5["5. Non-Pooled Nodemailer Gmail SMTP (465 TLS)\n+ Update lead email_delivery_status"]
        SR1 --> SR2 --> SR3 --> SR4 --> SR5
    end

    subgraph PublicFlow["Public Sharing & OG Pipeline (GET /report/[publicId])"]
        PF1["src/proxy.ts\nRegex check -> existsByPublicId -> 404 /report-not-found"]
        PF2["loadCachedPublicReport (React.cache)\nSelects non-PII columns only"]
        PF3["sanitizePublicReportRecord\nStrips notes, internal IDs, lead PII"]
        PF4["SSR PublicReportView + 1200x630 ImageResponse PNG"]
        PF1 --> PF2 --> PF3 --> PF4
    end

    subgraph Postgres["Supabase PostgreSQL (RLS Enabled)"]
        DB_Rep[("public.reports\n(Non-PII snapshots)")]
        DB_Lead[("public.leads\n(Isolated contact PII)")]
    end

    LS_Work -->|"SaveReportCard POST"| SR1
    LS_Calc --> LS_Hist
    SR4 --> DB_Rep
    SR4 --> DB_Lead
    SR5 -->|"Return publicId & status"| LS_Hist
    DB_Rep -->|"Minimal public_id check"| PF1
    DB_Rep -->|"Non-PII SELECT"| PF2
```

### 5.2 Technology Stack Layers

```mermaid
flowchart LR
    S1["Frontend\nNext.js 16 App Router, React 19,\nTailwind CSS 4, shadcn/ui, Recharts"] --> S2["API & Orchestration\nRoute Handlers, src/proxy.ts,\nZod v4, ImageResponse"]
    S2 --> S3["Domain Engine\nPure TypeScript,\nBigInt Picodollar Math"]
    S3 --> S4["Data & Guards\nSupabase PostgreSQL,\nRLS + PL/pgSQL RPCs"]
    S2 --> S5["External Services\nGemini API, Gmail SMTP,\nVercel, GitHub Actions"]
```

| Technology | Responsibility | Why Chosen |
| :--- | :--- | :--- |
| **Next.js 16.5.1 (App Router)** | Routing, SSR public reports, API handlers, [`src/proxy.ts`](src/proxy.ts), OG PNGs | Unified frontend/server boundary with server-only secret isolation |
| **React 19** | Multi-page workspace UI & `useSyncExternalStore` local persistence | Responsive interactivity across `/dashboard`, `/workloads`, `/analysis`, `/reports` |
| **TypeScript 5** | End-to-end static typing inferred from Zod (`z.infer`) | Prevents schema, catalog, and engine contract drift at compile time |
| **Tailwind CSS 4 & `shadcn/ui`** | Utility styling, Radix UI primitives, Lucide icons | Accessible commercial SaaS UI without prebuilt dashboard templates |
| **Google Gemini API (`@google/genai`)** | Structured JSON workload extraction (`gemini-3.5-flash-lite`) | Native `responseJsonSchema` mode parses plain English into typed drafts |
| **Zod v4** | Schema validation for forms, AI JSON, `localStorage`, and APIs | Single validation gate blocking malformed AI outputs and bad payloads |
| **Supabase PostgreSQL** | `reports`, `leads`, `rate_limits`, `gemini_daily_budgets`, `gemini_usage` | Relational PII isolation, JSONB snapshots, RLS, and `FOR UPDATE` RPCs |
| **Nodemailer (Gmail SMTP)** | Transactional report emails (`smtp.gmail.com:465`, `pool: false`) | Sends report links reliably in serverless functions without custom-domain lock-in |
| **Recharts** | Spend comparison, lever attribution, and breakdown charts | Composable React charts used in [`AnalysisCharts.tsx`](src/components/analysis/AnalysisCharts.tsx) and [`PublicReportCharts.tsx`](src/components/report/PublicReportCharts.tsx) |
| **Vitest** | `16` unit/integration test suites (`105` tests) | Fast TypeScript verification of engine math, catalog, AI errors, DB, and email |
| **GitHub Actions & Vercel** | CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and production hosting | Automated `lint`/`typecheck`/`test`/`build` checks and serverless hosting |

---

## 6. Scaling to 10,000 Reports Per Day

> **Average Throughput Baseline:** $10,000 \div 86,400\text{ s} \approx \mathbf{0.1157\text{ reports/second}}$ (`~6.94 reports/min`).
>
> **Why Average Understates Load:** Real traffic clusters into `10×–50×` daytime/launch spikes (`1–6+ saves/sec` plus viral `/report/[publicId]` reads), while today's [`POST /api/reports`](src/app/api/reports/route.ts) blocks on synchronous Gmail SMTP TLS handshakes (`1–4s+`), consumer Gmail rate limits, multi-workload JSONB writes, and global daily-row `FOR UPDATE` locks during concurrent extractions.

### 6.1 Current Synchronous Architecture (Implemented Today)

```mermaid
flowchart LR
    C1["Client"] -->|"Blocking POST"| NH["Vercel Serverless Handler\n(POST /api/reports)"]
    NH -->|"1. Rate Limit RPC"| PG[("Supabase Postgres")]
    NH -->|"2. Server Engine Recalc"| ENG["Deterministic Engine"]
    NH -->|"3. Insert reports + leads"| PG
    NH -->|"4. Blocking SMTP TLS 465"| GM(("Gmail SMTP"))
    NH -->|"5. Update lead status"| PG
    NH -->|"Returns after SMTP completes"| C1
```

### 6.2 FUTURE ARCHITECTURE — NOT YET IMPLEMENTED (Proposed for 10k Reports/Day)

```mermaid
flowchart TB
    Users["Users & Social Crawlers"] --> LB["CDN & Load Balancer\n(Caches immutable /report/[publicId] & OG PNGs)"]
    LB --> Web["Horizontally Scaled Stateless Next.js Instances"]

    Web <-->|"Versioned Catalog & Rate/Budget Counters"| Redis[("Redis Cache & Atomic Counters")]
    Web -->|"Pooled Reads/Writes"| Pool["PgBouncer / Supavisor Connection Pool"]
    Pool --> PG_F[("Supabase PostgreSQL\nPartitioned/Indexed Tables + TTL Purge")]

    Web -->|"Fast Commit (pending) + Enqueue Job"| Q["Durable Job Queue\n(Idempotent reportId jobs)"]
    Q --> Workers["Dedicated Background Workers\n(Retries + Exponential Backoff)"]
    Workers -->|"Permanent Failures"| DLQ[("Dead-Letter Queue (DLQ)")]
    Workers -->|"Dedicated Transactional Email API"| EmailAPI(("SES / Postmark / Resend"))
    Workers -->|"Optional Large CSV/PDF Exports"| Obj[("Object Storage (S3 / Supabase Storage)")]
    Workers -->|"Update email_delivery_status"| Pool

    Web --> Obs["Observability Stack\n(Structured JSON Logs, OTel Traces, Latency/Error Metrics)"]
    Workers --> Obs
```

| Dimension | Implemented Today | Proposed for 10,000 Reports/Day *(Future)* |
| :--- | :--- | :--- |
| **Compute & Scaling** | Stateless Vercel Next.js Route Handlers | Horizontally scaled instances behind CDN + edge caching for immutable public reports |
| **Email & Export Flow** | Synchronous Nodemailer Gmail SMTP (`pool: false`) inside `POST /api/reports` | Durable job queue + idempotent background workers + DLQ + dedicated email API |
| **Database Connections** | Direct Supabase client HTTP/PostgREST calls | Transaction connection pooling (Supavisor/PgBouncer) + scheduled TTL purge of expired rows |
| **Rate Limits & Budget** | Postgres `FOR UPDATE` row locks (`consume_rate_limit`, `gemini_daily_budgets`) | Atomic Redis rate/budget counters synced asynchronously to Postgres audit logs |
| **Catalog & Artifacts** | Static `MODEL_PRICING_CATALOG` in bundle; JSONB snapshots in Postgres | Immutable catalog cache + object storage for large PDF/CSV report bundles |
| **Observability & Testing** | Structured JSON logs with `requestId` on `/api/ai/extract` only | Unified `requestId` logs + OpenTelemetry tracing across all routes + `50×` burst k6 load tests |

---

## 7. Security, Reliability & Architecture Trade-offs

### 7.1 Security & Privacy Control Flow

```mermaid
flowchart TB
    Req["Untrusted Client Request"] --> Cap["Body Size Caps (32/128/24 KB) + Honeypot Check"]
    Cap --> Rate["Persistent Rate Limit RPCs (429 / fail-closed 503)"]
    Rate --> Valid["Strict Zod Input & Output Validation"]
    Valid --> Secrets["Server-Only Secrets (window guard, never NEXT_PUBLIC_)"]
    Secrets --> Recalc["Server-Side Deterministic Recalculation (No client totals)"]
    Recalc --> RLS["Supabase RLS (Default-Deny) + service_role-Only RPCs"]
    RLS --> San["Public Snapshot Filtering (Non-PII SELECT + proxy.ts 404)"]
    San --> Iso["Failure Isolation (Decoupled SMTP + Key Redaction)"]
```

| Security / Reliability Control | Verified Implementation |
| :--- | :--- |
| **Server-Side Secrets** | `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD` have no `NEXT_PUBLIC_` prefix; runtime `typeof window !== "undefined"` guards exist in [`supabase.ts`](src/lib/db/supabase.ts) and [`config.ts`](src/lib/email/config.ts). |
| **Input Validation & Bounds** | Payload caps (`32 KB` extract, `128 KB` reports, `24 KB` test email), strict Zod schemas, non-negative bounds, `0–100` percentages, catalog membership, and `website` honeypot check (`400 SPAM_DETECTED`). |
| **Supabase RLS & RPC Locks** | [`202612130001_spendlens_phase6.sql`](supabase/migrations/202612130001_spendlens_phase6.sql) enables RLS on all 5 tables with zero permissive `anon`/`authenticated` policies; `SECURITY DEFINER` RPCs revoke `PUBLIC`/`anon`/`authenticated` and grant `service_role` only. |
| **Server-Side Recalculation** | [`saveAndEmailReport`](src/lib/reports/save-report.ts) discards any browser totals and recomputes `calculateOptimizedPortfolio` server-side before writing `reports`. |
| **Public Report Sanitization** | `leads` PII stays isolated from `reports`; [`findByPublicId`](src/lib/db/reports.ts) selects non-PII columns only; [`sanitizePublicReportRecord`](src/lib/reports/public-report.ts) strips `notes`/IDs; [`src/proxy.ts`](src/proxy.ts) serves genuine HTTP `404` + `noindex` via `/report-not-found`. |
| **Rate Limiting & Budget Guard** | `consume_rate_limit` protects `/api/ai/extract` (`10/60s`), `/api/reports` (`10/60s`), and `/api/email/test` (`5/60s`); `$5/day` atomic budget reservation/reconciliation prevents Gemini overspend. |
| **Error Handling & Isolation** | [`gemini.ts`](src/lib/ai/gemini.ts) scrubs `AIza...`, `?key=`, `x-goog-api-key`, and `Bearer` tokens via `sanitizeDiagnosticMessage`; [`report-dispatch.ts`](src/lib/email/report-dispatch.ts) and [`send-report-email.ts`](src/lib/email/send-report-email.ts) ensure SMTP failures never delete saved reports/leads. |

### 7.2 Architecture Trade-offs & Current Gaps

| Decision | Why Chosen | Trade-off |
| :--- | :--- | :--- |
| **Gemini Extraction vs. Deterministic Math** | Natural-language UX without arithmetic hallucinations or fabricated prices | Requires maintaining separate nullable extraction schemas and a mandatory user review step |
| **PostgreSQL + JSONB Snapshots** | Foreign-key PII isolation (`leads` → `reports`), SQL constraints, `idempotency_key`, `FOR UPDATE` RPCs | Requires schema migrations and column-filtered queries rather than schemaless reads |
| **Browser `localStorage` Workspace** | Zero-friction anonymous usage without sign-up/auth boilerplate | Drafts and saved history (`spendlens.savedReports.v1`) remain local to one browser unless saved as a `publicId` |
| **Synchronous Report Save + Gmail SMTP** | Zero queue/broker infrastructure and zero custom-domain requirement for MVP delivery | Adds SMTP TLS latency to `POST /api/reports` and hits consumer Gmail sending limits at high scale |
| **Proposed Queue-Based Processing *(Future)*** | Isolates user HTTP latency from SMTP retries, heavy exports, and traffic spikes | Introduces operational complexity (worker runtime, DLQ monitoring, eventual consistency for email status) |

> **Verified Architectural Gaps (Current Codebase):** (1) No user authentication/multi-device account sync (`public_id` acts as an unauthenticated capability URL); (2) Failed SMTP emails are logged in `leads` without an automated retry worker; (3) Expired `rate_limits` and historical `gemini_usage` rows lack a scheduled TTL purge cron; (4) Unified structured logging (`requestId`) currently covers `/api/ai/extract` only, with no OpenTelemetry traces or production load-test baselines yet.
