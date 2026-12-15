# SpendLens — Hypothetical Unit Economics

> [!NOTE]
> SpendLens is currently a free tool with **no billing or auth SDKs** (`package.json` has zero payment integrations). All figures below are **illustrative scenarios**, not measured costs, revenue, Meterline financials, or achieved margins. Potential subscription revenue is strictly separate from customer LLM token savings.

## 1. Proposed Business Model

- **Free Tier (`$0/month`):** Deterministic engine across 6 providers and 19 catalog models, manual intake, rate-limited Gemini extraction (`$5.00/day` global cap via `LLM_DAILY_SPEND_CAP_USD`), and `/report/[publicId]` URLs for acquisition.
- **Pro Team Tier (`$99/month`, hypothetical):** Paid recurring governance—unlimited saved reports, pricing-drift alerts (e.g., Gemini `2027-01-01`), shared workspaces, and price-book overrides (proposed future features).

## 2. Hypothetical Contract Size

- **Monthly Price (ARPA):** **`$99.00/month`** *(hypothetical assumption)*.
- **Annual Contract Value (ACV):** `$99.00 × 12 =` **`$1,188.00/year`** *(hypothetical assumption)*.

## 3. Gross Margin (Illustrative Scenario, Per Paid Customer / Month)

| Line Item | Nature of Estimate | Monthly USD |
|---|---|---:|
| **Subscription Revenue** | Hypothetical Pro Team ARPA | **`$99.00`** |
| Gemini Extraction (`gemini-3.5-flash-lite`) | Hypothetical per-customer estimate (~50 runs/mo, not measured cost) | `$0.50` |
| Supabase PostgreSQL & RPCs | Hypothetical per-customer allocation, not measured production cost | `$1.50` |
| Vercel SSR & OG Images | Hypothetical per-customer allocation, not measured production cost | `$2.00` |
| Email (Nodemailer/SMTP) | Hypothetical per-customer email estimate, not measured cost | `$0.17` |
| **Subtotal: Infrastructure & Service COGS** | `$0.50 + $1.50 + $2.00 + $0.17` | **`$4.17`** |
| **Payment Processing Fee (Hypothetical Stripe)** | Separated `2.9% + $0.30` assumption (`$99 × 0.029 + $0.30`; no payment SDK today) | **`$3.17`** |
| **Total Variable COGS** | `$4.17 + $3.17` | **`$7.34`** |
| **Gross Profit (Illustrative Scenario)** | `$99.00 - $7.34` | **`$91.66`** |
| **Gross Margin (Illustrative Scenario)** | `($91.66 / $99.00) × 100` *(illustrative scenario, not actual margin)* | **`92.6%`** |

*(Subsidized free-tier AI usage adds overhead bounded by SpendLens's `$5.00/day` Gemini cap [`<= $155/month`].)*

## 4. Customer Acquisition Cost (CAC) by Channel (Hypothetical)

Matching [`GTM.md`](GTM.md), zero-budget launch channels carry `$0.00` ad spend; implied CAC values illustrative `$50/hr` founder effort:

| Channel | Hypothetical Monthly Effort | Hypothetical Conversions / Mo | Implied Time-Cost CAC | Cash CAC |
|---|---|---:|---:|---:|
| Developer Communities (`Show HN`, Reddit, Discords) | `12 hrs` (`$600`) | `15` | **`$40.00`** | `$0.00` |
| Engineering Notes, Newsletters & `/report/[publicId]` | `4 hrs` (`$200`) | `5` | **`$40.00`** | `$0.00` |
| **Subtotal: Standalone Channels Only** | **`$800/month`** | **`20`** | **`$40.00`** | **`$0.00`** |
| **Hypothetical Meterline Partnership Scenario** *(not an existing or confirmed channel)* | `2 hrs` (`$100`) | `10` | **`$10.00`** | `$0.00` |
| **Combined Scenario (With Meterline Concept)** | **`$900/month`** | **`30`** | **`$30.00`** | **`$0.00`** |

## 5. Illustrative Conversion Funnel

- **`1,000` Qualified Visitors** (`100.0%`) → outreach to `/workloads/new`.
- **`250` Engaged Signups / Saved Drafts** (`25.0%` of visitors) → saved workspace or future account.
- **`150` Completed Analyses** (`60.0%` of signups; `15.0%` of visitors) → clicks **Calculate Savings**.
- **`15` Paid Customers** (`10.0%` of analyses; **`1.5%` visitor-to-paid**) → upgrades for ongoing tracking.

## 6. $1 Million ARR Scenario (Illustrative Math)

- **Target ARR / MRR:** `$1,000,000 / 12 =` **`$83,333.33 MRR`**.
- **Paying Customers Needed:** `ceil($1,000,000 / $1,188) =` **`842` customers** (`$83,358 MRR`; `$1,000,296 ARR`).
- **Simplified Cumulative Visitor Estimate (Before Churn):** Based on the illustrative `1.5%` visitor-to-paid rate, reaching `842` customers implies `ceil(842 / 0.015) =` **`56,134` cumulative qualified visitors** before churn (`~4,678`/month over 12 months).
- **Simplified Steady-State Churn Replacement (Not a Forecast):** At `3.0%` illustrative monthly churn, holding `842` accounts flat implies replacing `round(842 × 0.03) =` **`25` accounts/month** (`ceil(25 / 0.015) =` **`1,667`** monthly visitors).

## 7. Risks and Sensitivity

- **Quarterly audit churn:** Teams may evaluate LLM spend sporadically rather than monthly, risking retention unless pricing-drift alerts justify ongoing Pro subscriptions.
- **Price & conversion sensitivity:** Halving ARPA to `$49/month` (`$588` ACV) doubles required customers to `ceil($1,000,000 / $588) =` **`1,701`**; dropping visitor-to-paid from `1.5%` to `0.5%` triples simplified pre-churn visits to `842 / 0.005 =` **`168,400`**.
- **Free-tier AI subsidy:** Raising `LLM_DAILY_SPEND_CAP_USD` without gating increases free-tier COGS, whereas manual entry keeps non-AI analysis near zero marginal AI cost.
