# SpendLens — Product Measurement Plan

> [!NOTE]
> All metrics, events, and thresholds below are **proposed hypotheses**, not measured results. SpendLens currently has **no analytics SDK, event tracking, or session ID generation** ([`package.json`](package.json)).

## 1. North Star Metric

**Weekly Completed Workload Cost Analyses**
- **Calculation:** Count of distinct anonymous workspace `session_id`s per week running **Calculate Savings** on `/analysis` with `>= 1` resolved workload (`session_id` is a proposed future client-generated identifier, not an existing feature).
- **Why it represents value (not DAU):** SpendLens is an episodic planning tool, not a daily utility. A completed calculation proves a team structured real workloads and obtained deterministic cost and savings intelligence.

## 2. Three Input Metrics

1. **Intake-to-Analysis Completion Rate**
   - *Measures & calculation:* `(Distinct session_ids completing a workload analysis) / (Distinct session_ids starting /workloads/new manual or Gemini intake)`.
   - *Why it matters:* Exposes drop-off across token entry and Gemini draft review.
2. **Report Save & Share Rate**
   - *Measures & calculation:* `(Distinct completed-analysis session_ids that save >= 1 report via POST /api/reports) / (Distinct session_ids with a completed workload analysis)`.
   - *Why it matters:* Keeps conversion bounded cleanly (`0–100%`) and tests whether results justify sharing via `/report/[publicId]`.
3. **Qualified Lead Rate**
   - *Measures & calculation:* `(Distinct completed-analysis session_ids producing a qualified lead—valid email plus company or AI spend context) / (Distinct session_ids with a completed workload analysis)`.
   - *Why it matters:* Links calculator utility to Meterline's lead-generation goal without multi-submit inflation.

## 3. First Instrumentation Plan

- **Implemented backend persistence today (Supabase):** `reports`, `leads`, and `gemini_usage` (daily budget/token logging only).
- **Proposed UI/funnel events to build (`session_id` attached to every event; event — trigger — properties):**
  - `landing_cta_clicked` — click primary CTA on `/` (`session_id`, `destination: "/workloads"`).
  - `workload_intake_started` — open or submit on `/workloads/new` (`session_id`, `method: "manual" | "gemini"`).
  - `ai_extraction_draft_loaded` — `/api/ai/extract` renders drafts in `ExtractionReviewPanel` (`session_id`, `draftCount`, `inferredCount`, `missingRequiredCount`).
  - `ai_extraction_review_approved` — user clicks Approve and `WorkloadSchema` passes (`session_id`, `editedFieldCount`, `approvedCount`).
  - `analysis_completed` — **Calculate Savings** completes (`session_id`, `workloadCount`, `resolvedCount`, `monthlySavingsUsd`).
  - `recommendation_viewed` — user expands alternative models or lever details (`session_id`, `activeStrategy`, `alternativeCount`).
  - `report_saved` — `POST /api/reports` succeeds (`session_id`, `publicId`, `emailStatus`).
  - `public_report_shared_or_opened` — copy-link click or SSR view on `/report/[publicId]` (`publicId`, `channel: "copy" | "open"`).

## 4. Direction-Change Threshold (Hypothesis)

Over a **4-week post-launch window** (`>= 200` intake `session_id`s on `/workloads/new`), reconsider onboarding, target audience, or positioning if **Intake-to-Analysis Completion Rate `< 15%`** or **Report Save & Share Rate `< 5%`**. Team action: simplify token-input presets and audit whether missing catalog models or assumption distrust deter saving.

## 5. Leading and Long-Term Indicators

Because teams use SpendLens **only a few times per year** (launches, bill spikes, or pricing changes like `2027-01-01`), daily engagement is excluded:
- **Leading indicators:** Intake completion, Gemini draft approval, recommendation views, and `/report/[publicId]` saves/shares.
- **Long-term outcomes:** Qualified Meterline leads and repeat audits when workloads or provider rates change.
