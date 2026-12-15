# SpendLens — Go-To-Market Plan (Zero-Budget Launch)

> [!NOTE]
> All targets and metrics below are **proposed launch goals for a zero-budget release**, not historical traction, customers, or guaranteed results. Capabilities reflect SpendLens as implemented ([`README.md`](README.md), [`ARCHITECTURE.md`](ARCHITECTURE.md)).

## 1. Target Customer

SpendLens targets **CTOs, technical founders, and lead engineers at seed-to-Series-A AI startups** (proposed target profile: 2–25 engineers running production LLM workflows like chat, extraction, and code review, with an assumed **\$500–\$15,000/month API spend** and no dedicated FinOps team—a proposed target assumption, not verified market research).

## 2. Problem and Buying Trigger

Once AI features leave prototyping, teams encounter fragmented multi-provider billing, rapid token spend growth, and unpredictable monthly bills. Even when teams want to cut costs, comparing optimization trade-offs across providers is error-prone—such as knowing whether model downgrades fit context and task requirements, whether prompt caching write/storage fees erase read discounts, or whether caching stacks with Batch API pricing.

## 3. Positioning

SpendLens is a **deterministic, workload-level LLM cost intelligence tool** built for **Meterline**. Rather than trusting coarse estimates or letting an LLM guess financial math:

- **Plain-English intake with review:** Gemini extracts structured workload parameters without inventing unstated numbers, with human approval and manual entry fallback always enforced.
- **Deterministic `BigInt` picodollar engine:** Evaluates **6 providers and 19 catalog models**, including context tiers, scheduled changes, DeepSeek UTC windows, and unresolved (`null`) prices.
- **Non-overlapping optimization:** Models downgrade, prompt caching, 24-hour batching, routing, and SpendLens's implemented **20% committed-capacity assumption** (`discountRate: 0.2`, configurable rather than a universal provider discount) sequentially without double-counting.
- **Shareable snapshots:** Publishes PII-stripped `/report/[publicId]` URLs with dynamic Open Graph cards and optional email summaries.

## 4. Distribution Channels (Zero Paid Advertising)

- **Hacker News (`Show HN`) & Indie Hackers:** Publish a concise engineering breakdown on avoiding LLM arithmetic errors and fake zero-cost caching assumptions, linking to the live Vercel app.
- **Reddit (`r/LLMDevs`, `r/LocalLLaMA`, `r/SaaS`):** Share reproducible multi-provider workload comparisons via public `/report/[publicId]` links showing exact trade-offs across OpenAI, Anthropic, Gemini, Mistral, DeepSeek, and Together AI.
- **Developer Discords & Slacks (Latent Space, Together AI, AI Builder groups):** Reply to API-cost debugging threads with concrete workload comparisons rather than generic promo copy.
- **Newsletters & Social (X / LinkedIn):** Pitch engineering lessons (*"Pricing edge cases across 6 LLM APIs"*) to AI developer newsletters (e.g., TLDR AI) alongside shareable Open Graph report previews.

## 5. 30-Day Zero-Budget Plan (Proposed Goal: First 100 Users)

| Week | Concrete Actions | Channels | Proposed Goal (Cumulative) |
|---|---|---|---|
| **Week 1** | Publish launch thread with an example `/report/[publicId]` card; DM 15 seed founders/engineers for live workload walkthroughs. | X, LinkedIn, founder Discords/Slacks | **20 users** *(target)* |
| **Week 2** | Post `Show HN` and `r/LLMDevs` technical write-up on deterministic `BigInt` costing and Zod/Gemini extraction guardrails. | Hacker News, `r/LLMDevs` | **45 users** *(target)* |
| **Week 3** | Share two concrete workload teardowns (support triage + batch extraction) and submit an engineering pitch to AI newsletters. | `r/SaaS`, `r/LocalLLaMA`, newsletters | **75 users** *(target)* |
| **Week 4** | Address onboarding friction from tester feedback; share updated teardown inviting teams to export `/report/[publicId]` links internally. | Indie Hackers, Discords, X | **100 users** *(target)* |

## 6. Meterline-Only Channel

**Proposed Channel (Concept Only — Not an Existing Integration or Confirmed Partnership):** Propose embedding a **"Run a Workload Cost Audit in SpendLens"** CTA inside **Meterline's Monthly Usage Digest Emails and Threshold Spend Alerts**. Unlike cold developer outreach, billing alerts reach engineering leads at the moment they investigate a spend spike, turning a cost warning into a concrete model-downgrade, caching, batch, and modeled **20% committed-capacity** comparison.

## 7. Week-One Metrics

Once telemetry and interviews begin, evaluate Week 1 using five indicators (proposed targets only, not achieved results):

1. **Qualified visitors:** Visitors from developer channels reaching `/workloads/new` *(target: `80–120`)*.
2. **Workload creation:** Approved workloads added via manual or Gemini intake *(target: `>= 30`)*.
3. **Completed analyses:** Explicit **Calculate Savings** runs loading Cost Analysis *(target: `>= 20` users)*.
4. **Shared reports:** Saved `reports` generating `/report/[publicId]` URLs or emailed summaries *(target: `>= 8`)*.
5. **Feedback conversations:** Direct 15-minute tester interviews or async teardown replies *(target: `>= 5`)*.
