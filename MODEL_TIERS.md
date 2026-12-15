# SpendLens — Model Quality Tiers, Task Suitability & Downgrade Policy

- **Catalog Source of Truth:** [`src/data/model-pricing.ts`](src/data/model-pricing.ts) (**6 providers**, **19 models**)
- **Quality & Tier Schemas:** [`src/lib/schemas/quality.ts`](src/lib/schemas/quality.ts), [`src/lib/schemas/task-type.ts`](src/lib/schemas/task-type.ts), [`src/lib/schemas/model.ts`](src/lib/schemas/model.ts)
- **Engine Logic:** [`src/lib/engine/calculate-model-downgrade.ts`](src/lib/engine/calculate-model-downgrade.ts), [`src/lib/engine/calculate-model-routing.ts`](src/lib/engine/calculate-model-routing.ts), [`src/lib/engine/calculate-optimized-cost.ts`](src/lib/engine/calculate-optimized-cost.ts)
- **Pricing Reference:** [`PRICING_SOURCES.md`](PRICING_SOURCES.md)

> [!IMPORTANT]
> SpendLens tier placement (`high`, `balanced`, `economical`) and `supportedTaskTypes` lists are **SpendLens recommendation heuristics informed by official provider model documentation**, not universal industry rankings or benchmark-verified equivalence claims. SpendLens does **not** incorporate external benchmark leaderboards or numeric quality scores into engine filtering.

---

## 1. The Three Quality Tiers (Flagship / Mid / Small)

In [`src/lib/schemas/quality.ts`](src/lib/schemas/quality.ts), each catalog model is assigned one of three `MODEL_TIERS` values (`TIER_RANK` from `1` to `3`):

| Assignment Concept | Schema Enum (`ModelTier`) | UI Label (`MODEL_TIER_LABELS`) | `TIER_RANK` | Catalog Count (`Available`) | Intended Capability & Cost Positioning |
|---|---|---|---:|---|---|
| **Flagship** | `high` | `Frontier / Flagship` | `3` | **8** (`7` active, `1` deprecated) | Highest-capability frontier or dense/MoE flagship models designed for complex multi-step reasoning, long-horizon agentic tool use, advanced code synthesis, and high-stakes outputs where quality dominates token cost. |
| **Mid** | `balanced` | `Balanced / Mid-Tier` | `2` | **5** (`5` active) | General-purpose production workhorse models balancing reasoning, coding, and latency against moderate per-token pricing across all six SpendLens task types. |
| **Small** | `economical` | `Small / Economical` | `1` | **6** (`6` active) | Lightweight, low-latency, low-cost models suited to high-volume scoped tasks (`chat`, `classification_extraction`, `summarization`, `rag_qa`, and selective `code_generation` / `agentic_multistep`). |

### A. Flagship Tier (`high` — 8 Models)

- **Models assigned (`8`):** `gpt-6.2-astra` (OpenAI), `claude-opus-5-5` (Anthropic), `gemini-4-carbon` and `gemini-4-argon` *(deprecated, routes `2026-12-15`)* (Google Gemini), `mistral-large-4` and `mistral-medium-3-5` (Mistral), `deepseek-v4-pro` (DeepSeek), `Qwen/Qwen4-Max` (Together AI).
- **Workload suitability:** Supports **all six task types** (`chat`, `classification_extraction`, `summarization`, `code_generation`, `rag_qa`, `agentic_multistep`) on every `high` entry, especially complex architecture/code synthesis, deep multi-step planning, and high-stakes domain reasoning.
- **Why placed here:** Reflects each provider's frontier/flagship positioning (or top hosted open-weight reasoning positioning for `Qwen/Qwen4-Max`). Notably, Mistral has two `high` entries: `mistral-large-4` (`$0.70`/`$2.10` sparse MoE) and `mistral-medium-3-5` (`$1.50`/`$7.50` dense multimodal), so tier placement is capability-based rather than price-sorted.
- **Limitations & trade-offs:** Highest real-time token spend across most providers; includes `gemini-4-argon` (`apiAvailability: "deprecated"`, excluded from recommendations and routed to `gemini-4-carbon` on `2026-12-15`); excludes newer provider releases added above catalog scope (e.g., `gpt-6.3-astra` and `claude-fable-5-2` documented alongside `gpt-6.2-astra` and `claude-opus-5-5`); `mistral-large-4`'s lower MoE price can make it appear as a cheaper `high`-tier downgrade target even when a user requires dense model behavior.

### B. Mid Tier (`balanced` — 5 Models)

- **Models assigned (`5`):** `gpt-6.2-sol` (OpenAI), `claude-sonnet-5-5` (Anthropic), `gemini-3.8-flash` (Google Gemini), `mistral-small-2603` (Mistral), `deepseek-ai/DeepSeek-V4.1-Flash` (Together AI).
- **Workload suitability:** Supports **all six task types** on every `balanced` entry, serving everyday conversational assistants, RAG, summarization, extraction, production coding, and standard multi-step agent loops.
- **Why placed here:** Matches provider "go-to / everyday / balanced intelligence and speed" positioning (`gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-3.8-flash`, `mistral-small-2603`), plus Together AI's mid-priced serverless open-weight slot (`deepseek-ai/DeepSeek-V4.1-Flash`). DeepSeek first-party publishes only two active API models (`deepseek-v4-pro` and `deepseek-flash`), so DeepSeek has no native `balanced` entry.
- **Limitations & trade-offs:** May underperform `high`-tier flagship models on ambiguous deep reasoning, brittle edge-case tool schemas, or long-horizon planning. `gemini-3.8-flash` carries introductory pricing (`$0.75`/`$3.75`) only through `2026-12-31` before doubling to `$1.50`/`$7.50` on `2027-01-01`.

### C. Small Tier (`economical` — 6 Models)

- **Models assigned (`6`):** `gpt-6-luna` (OpenAI), `claude-haiku-5-5` (Anthropic), `gemini-3.5-flash-lite` (Google Gemini), `ministral-3b-2512` (Mistral), `deepseek-flash` (DeepSeek), `Qwen/Qwen3.5-9B` (Together AI).
- **Workload suitability:** All six support `chat`, `classification_extraction`, `summarization`, and `rag_qa`; `claude-haiku-5-5`, `deepseek-flash`, and `Qwen/Qwen3.5-9B` also list `code_generation`; only `deepseek-flash` lists `agentic_multistep`.
- **Why placed here:** Matches provider lightweight, latency-sensitive, high-volume positioning (`gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.5-flash-lite`, `ministral-3b-2512` 3B edge model, `Qwen/Qwen3.5-9B` 9B model, and `deepseek-flash` as DeepSeek's lower-cost tier).
- **Limitations & trade-offs:** Higher risk of instruction drift, schema failures, weaker code generation, and poor multi-step recovery compared to `balanced`/`high` models. Context-window and pricing caveats also apply: `ministral-3b-2512` and `Qwen/Qwen3.5-9B` cap at `256K` (`256,000` / `262,144`) tokens instead of `1M`, and `claude-haiku-5-5` increases 5x (`$0.50`/`$2.50`) above `100,000` input tokens.

---

## 2. Canonical Six Task Types & Suitability Rules

In [`src/lib/schemas/task-type.ts`](src/lib/schemas/task-type.ts), SpendLens enforces six canonical task types (`TASK_TYPES`). Legacy aliases (such as `chat_support`, `coding`, `classification`, `extraction`, `reasoning`, `rag`) are normalized via `normalizeTaskTypeInput`.

| Canonical `TaskType` | UI Label (`TASK_TYPE_LABELS`) | Active Eligible Models *(vs. Catalog Declaring Task)* | Excluded from `supportedTaskTypes` | Effect on Downgrade & Routing Recommendations |
|---|---|---|---|---|
| `chat` | `Chat` | **18 / 18** *(`19 / 19` in catalog)* | None *(deprecated `gemini-4-argon` excluded by availability)* | Broadest candidate pool across `high`, `balanced`, and `economical`. Under `cheapest_that_works`, lightweight `economical` models remain eligible when context fits. |
| `classification_extraction` | `Classification / Extraction` | **18 / 18** *(`19 / 19` in catalog)* | None *(deprecated `gemini-4-argon` excluded by availability)* | Allows aggressive downgrade or secondary routing to fast `economical` models (`gpt-6-luna`, `claude-haiku-5-5`, `ministral-3b-2512`, `Qwen/Qwen3.5-9B`) for structured labeling and entity extraction. |
| `summarization` | `Summarisation` | **18 / 18** *(`19 / 19` in catalog)* | None *(deprecated `gemini-4-argon` excluded by availability)* | All active models eligible on task type, subject to `avgInputTokens + avgOutputTokens <= contextWindowTokens` (`256K` models are filtered out on `>256K` prompts). |
| `code_generation` | `Code Generation` | **15 / 18** *(`16 / 19` in catalog)* | `gpt-6-luna`, `gemini-3.5-flash-lite`, `ministral-3b-2512` *(plus `gemini-4-argon` excluded by availability)* | Blocks downgrade/routing to lightweight non-coding models (`gpt-6-luna`, `gemini-3.5-flash-lite`, `ministral-3b-2512`) even if `qualityRequirement === "cheapest_that_works"`. |
| `rag_qa` | `RAG / Q&A` | **18 / 18** *(`19 / 19` in catalog)* | None *(deprecated `gemini-4-argon` excluded by availability)* | All active models eligible on task type; prompt caching and `contextWindowTokens` (`1M` vs `256K`) often dominate real eligibility alongside base token price. |
| `agentic_multistep` | `Agentic / Multi-step` | **13 / 18** *(`14 / 19` in catalog)* | `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.5-flash-lite`, `ministral-3b-2512`, `Qwen/Qwen3.5-9B` *(plus `gemini-4-argon` excluded by availability)* | Preserves multi-step tool reliability by disqualifying 5 of 6 `economical` models; among `economical` models, only `deepseek-flash` passes the task filter. |

---

## 3. Quality Requirements & Engine Filtering Behavior

[`src/lib/schemas/quality.ts`](src/lib/schemas/quality.ts) defines three `QUALITY_REQUIREMENTS` (`high`, `balanced`, `economical` legacy inputs normalize cleanly via `normalizeQualityRequirementInput`).

| `QualityRequirement` | UI Label | `QUALITY_REQUIREMENT_MIN_TIER` | Allowed Candidate Tiers (`TIER_RANK`) | Engine Behavior (`calculateModelDowngrade` & `calculateModelRouting`) |
|---|---|---|---|---|
| `must_stay_frontier` | `Must stay frontier` | `high` (`TIER_RANK >= 3`) | `high` only | Restricts downgrade and default routing strictly to active `high`-tier models costing less than baseline (e.g., `gpt-6.2-astra` → `mistral-large-4`, `deepseek-v4-pro`, `claude-opus-5-5`). Never drops to `balanced` or `economical`. |
| `good_enough_is_fine` | `Good enough is fine` | `balanced` (`TIER_RANK >= 2`) | `balanced` and `high` | Allows downgrading from `high` to cheaper `balanced` (or cheaper `high`) models supporting `taskType`. Excludes all `economical` models from downgrade—and from routing unless `options.routing.secondaryMinQuality` explicitly lowers the secondary floor. |
| `cheapest_that_works` | `Cheapest that works` | `economical` (`TIER_RANK >= 1`) | `economical`, `balanced`, and `high` | Unlocks `economical` models that also satisfy `supportedTaskTypes`, `apiAvailability === "available"`, `pricingStatus === "verified"`, and `avgInputTokens + avgOutputTokens <= contextWindowTokens`. |

### Exact Deterministic Filter & Ranking Pipeline

1. **Baseline guard ([`calculateModelDowngrade`](src/lib/engine/calculate-model-downgrade.ts#L72-L122)):** Skips recommendations when current baseline pricing is unresolved (`!baseline.pricingResolved`) or `$0`. For every candidate in `MODEL_PRICING_CATALOG`, requires:
   - **`candidate.apiAvailability === "available"`** (consistently excludes deprecated `gemini-4-argon` from both downgrade recommendations in `calculateModelDowngrade` and secondary routing targets in `calculateModelRouting`; if a user submits an existing baseline workload using `gemini-4-argon`, `resolveEffectiveModelPricing` resolves its post-`2026-12-15` baseline cost via `gemini-4-carbon` while still recommending active replacements).
   - `candidate.pricingStatus === "verified"` with non-null `inputPricePer1M` and `outputPricePer1M`.
   - Not identical to `(baseline.provider, baseline.effectiveModelId)`.
   - `TIER_RANK[candidate.tier] >= TIER_RANK[QUALITY_REQUIREMENT_MIN_TIER[requiredQuality]]`.
   - `candidate.supportedTaskTypes.includes(workload.taskType)`.
   - `candidate.contextWindowTokens === null || (avgInputTokens + avgOutputTokens) <= candidate.contextWindowTokens`.
2. **Date- & context-aware costing (`calculateBaseCost` on `options.calculationDate`):** Ranks only strictly cheaper candidates (`savings > 0`), accounting for `2027-01-01` (`gemini-3.8-flash`), `claude-haiku-5-5` `>100K` prompts, and DeepSeek `offPeakTrafficPercent`. Sorts by **lowest `monthlyEstimatedCost`**, ties broken by **highest `TIER_RANK`**, then `"provider:modelId"`, capped at `maxAlternativesPerWorkload` (`3`).
3. **Routing vs. Downgrade exclusivity ([`calculateModelRouting`](src/lib/engine/calculate-model-routing.ts#L36-L275) & [`calculateOptimizedCost`](src/lib/engine/calculate-optimized-cost.ts#L406-L412)):**
   - Routing evaluates `requiredSecondaryQuality = options.routing.secondaryMinQuality ?? workload.qualityRequirement`. So by default, even routed traffic respects `workload.qualityRequirement` unless `secondaryMinQuality` is configured explicitly.
   - Routing is disabled (`applicable: false`) when the split percentage resolves to `0%` (`routingPercentage <= 0`).
   - When routing applies (`applyModelRouting && modelRouting.applicable`), Stage 1 selects `"routed"` instead of `"downgraded"` so savings are never double-counted.

---

## 4. Per-Model Reference Sources & Engineering Judgment Basis

Official provider links below identify reference documentation checked on `2026-12-15`. Quoted role statements come from the specific pages inspected directly; model sub-pages checked only for live availability (`HTTP 200`) and SpendLens `supportedTaskTypes` / tier boundaries are cited as reference sources rather than proof of unpublished capability claims. No third-party benchmarks or synthetic quality scores are used.

| Provider | Model ID | Tier | `supportedTaskTypes` Scope | Basis of Placement (Provider Role Info vs. SpendLens Engineering Judgment) | Official Source(s) |
|---|---|---|---|---|---|
| **OpenAI** | `gpt-6.2-astra` | `high` | All 6 tasks | **Engineering judgment + pricing tier:** OpenAI developer pricing lists `gpt-6.2-astra` at `$8/$40` (alongside `gpt-6.3-astra` promoted in OpenAI's models overview); SpendLens assigns `gpt-6.2-astra` as OpenAI's catalog flagship. | [pricing](https://developers.openai.com/api/docs/pricing), [gpt-6.2-astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra) |
| **OpenAI** | `gpt-6.2-sol` | `balanced` | All 6 tasks | **Provider positioning + engineering judgment:** OpenAI's models index describes GPT-6.2 Sol as *"Our go-to model for everyday work, from coding to powering agents at scale"*; `balanced` placement and full 6-task map follow that mid-tier positioning. | [models overview](https://developers.openai.com/api/docs/models), [gpt-6.2-sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) |
| **OpenAI** | `gpt-6-luna` | `economical` | 4 tasks *(no `code_generation`, `agentic_multistep`)* | **Provider positioning + engineering judgment:** OpenAI's models index calls GPT-6 Luna *"Our most efficient model for focused, high-volume tasks."* Restricting `code_generation` and `agentic_multistep` is an internal SpendLens heuristic. | [models overview](https://developers.openai.com/api/docs/models), [gpt-6-luna](https://developers.openai.com/api/docs/models/gpt-6-luna) |
| **Anthropic** | `claude-opus-5-5` | `high` | All 6 tasks | **Provider positioning + catalog scope:** Anthropic's models overview describes Opus 5.5 as *"For long-running agentic coding and knowledge work"* (`claude-fable-5-2` sits above it in newer Anthropic docs outside catalog). | [models overview](https://platform.claude.com/docs/en/models/overview), [opus-5-5](https://platform.claude.com/docs/en/models/opus-5-5/overview) |
| **Anthropic** | `claude-sonnet-5-5` | `balanced` | All 6 tasks | **Provider positioning:** Anthropic's models overview describes Sonnet 5.5 as *"The best combination of speed and intelligence"* (`Fast` comparative latency). | [models overview](https://platform.claude.com/docs/en/models/overview), [sonnet-5-5](https://platform.claude.com/docs/en/models/sonnet-5-5/overview) |
| **Anthropic** | `claude-haiku-5-5` | `economical` | 5 tasks *(no `agentic_multistep`)* | **Provider positioning + engineering judgment:** Anthropic's models overview states *"For high-volume, latency-sensitive tasks such as classification, extraction, and routing"* (`Fastest` latency). Allowing `code_generation` while excluding `agentic_multistep` is an engineering heuristic. | [models overview](https://platform.claude.com/docs/en/models/overview), [haiku-5-5](https://platform.claude.com/docs/en/models/haiku-5-5/overview) |
| **Google Gemini** | `gemini-4-carbon` | `high` | All 6 tasks | **Provider positioning:** Google's pricing page describes Carbon as *"Our most capable reasoning model, built for complex software engineering... autonomous multi-step agents."* | [pricing](https://aistudio.google.com/docs/pricing), [gemini-4-carbon](https://aistudio.google.com/docs/models/gemini-4-carbon) |
| **Google Gemini** | `gemini-4-argon` | `high` | All 6 tasks *(excluded from recommendations)* | **Provider positioning (`deprecated`):** Google's pricing page labels Argon *"a deprecated Gemini 4 frontier reasoning model"* routing automatically to `gemini-4-carbon` on `2026-12-15`. | [pricing](https://aistudio.google.com/docs/pricing), [gemini-4-argon](https://aistudio.google.com/docs/models/gemini-4-argon) |
| **Google Gemini** | `gemini-3.8-flash` | `balanced` | All 6 tasks | **Provider positioning:** Google's pricing page calls it *"Our most intelligent Flash model, engineered for long-horizon software engineering, autonomous agents, and complex enterprise workflows."* | [pricing](https://aistudio.google.com/docs/pricing), [gemini-3.8-flash](https://aistudio.google.com/docs/models/gemini-3.8-flash) |
| **Google Gemini** | `gemini-3.5-flash-lite` | `economical` | 4 tasks *(no `code_generation`, `agentic_multistep`)* | **Provider positioning + engineering judgment:** Google's pricing page describes it as *"A cost-efficient model, optimized for high-volume agentic tasks, translation, and simple data processing."* Excluding `code_generation` and `agentic_multistep` is a conservative SpendLens heuristic. | [pricing](https://aistudio.google.com/docs/pricing), [gemini-3.5-flash-lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) |
| **Mistral** | `mistral-large-4` | `high` | All 6 tasks | **Provider positioning:** Mistral's model card describes it as unifying *"instruction, reasoning, and agentic capabilities in a single model"* despite `$0.70`/`$2.10` MoE pricing. | [mistral-large-4-0](https://docs.mistral.ai/models/mistral-large-4-0) |
| **Mistral** | `mistral-medium-3-5` | `high` | All 6 tasks | **Provider positioning + engineering judgment:** Mistral's model card calls it a *"Merged dense model unifying instruction, reasoning, and coding"* (`$1.50`/`$7.50`). Assigning both Large 4 and Medium 3.5 to `high` reflects a catalog heuristic rather than splitting dense/MoE tiers. | [mistral-medium-3-5-26-04](https://docs.mistral.ai/models/mistral-medium-3-5-26-04) |
| **Mistral** | `mistral-small-2603` | `balanced` | All 6 tasks | **Provider positioning:** Mistral's model card describes Small 4 (`mistral-small-2603`) as a *"Hybrid instruct and reasoning MoE; unifies Instruct, Magistral, and Devstral into one model."* | [mistral-small-4-0-26-03](https://docs.mistral.ai/models/mistral-small-4-0-26-03) |
| **Mistral** | `ministral-3b-2512` | `economical` | 4 tasks *(no `code_generation`, `agentic_multistep`)* | **Provider positioning + engineering judgment:** Mistral's model card positions 3B at the edge (*"Best-in-class frontier AI to the edge"*); SpendLens treats its 3B parameter footprint as unsuitable for general coding/agentic downgrade targets. | [ministral-3-3b-25-12](https://docs.mistral.ai/models/ministral-3-3b-25-12) |
| **DeepSeek** | `deepseek-v4-pro` | `high` | All 6 tasks | **Provider positioning + engineering judgment:** DeepSeek API docs list `deepseek-v4-pro` (`DeepSeek-V4-Pro-0813`, `1M` ctx, `$1.32/$3.96` Peak, concurrency `500`) above Flash; placing it in `high` reflects its flagship position in DeepSeek's 2-model lineup. | [api-docs.deepseek.com/.../pricing/](https://api-docs.deepseek.com/quick_start/pricing/) |
| **DeepSeek** | `deepseek-flash` | `economical` | All 6 tasks *(only `economical` model with `agentic_multistep`)* | **Engineering judgment + provider positioning:** DeepSeek's API docs banner notes Flash (updated to `DeepSeek-V4.1-Flash-1214`; catalog `verifiedAt: "2026-12-11"` notes `DeepSeek-V4.1-Flash-1017`) targets *"comprehensive enhancement of agent capabilities, focusing on long-horizon complex tasks"* (`$0.30`/`$1.20` Peak, `$0.15`/`$0.60` Off-Peak). Because DeepSeek publishes only 2 active models, SpendLens places `deepseek-flash` in `economical` rather than claiming lower intrinsic capability than hosted V4.1-Flash variants. | [api-docs.deepseek.com/.../pricing/](https://api-docs.deepseek.com/quick_start/pricing/) |
| **Together AI** | `Qwen/Qwen4-Max` | `high` | All 6 tasks | **Engineering judgment from serverless specs:** Together AI lists `Qwen/Qwen4-Max` under Chat (`1,000,000` context, function calling `Yes`, structured outputs `Yes`) as its highest-priced hosted Qwen entry; assigning `high` and all 6 tasks is a SpendLens catalog judgment. | [docs.together.ai/docs/serverless/models](https://docs.together.ai/docs/serverless/models) |
| **Together AI** | `deepseek-ai/DeepSeek-V4.1-Flash` | `balanced` | All 6 tasks | **Engineering judgment:** Derived from the same DeepSeek V4.1 Flash lineage as first-party `deepseek-flash` (`1,000,000` context, FP8, function calling & structured outputs `Yes`, identical `$0.30`/`$1.20` Peak rate), yet placed in `balanced` solely as a catalog-structure decision to fill Together AI's mid-tier slot between `Qwen/Qwen4-Max` and `Qwen/Qwen3.5-9B`—without asserting superior capability over `deepseek-flash`. | [docs.together.ai/docs/serverless/models](https://docs.together.ai/docs/serverless/models) |
| **Together AI** | `Qwen/Qwen3.5-9B` | `economical` | 5 tasks *(no `agentic_multistep`)* | **Engineering judgment from serverless specs:** Compact `262,144`-context FP8 multimodal model (`Vision models` / `Function calling: Yes`) in Together AI's budget tier (`$0.17`/`$0.25`); excluding `agentic_multistep` is an internal SpendLens heuristic. | [docs.together.ai/docs/serverless/models](https://docs.together.ai/docs/serverless/models) |

---

## 5. Key Distinctions, Assumptions & Limitations

1. **Cheaper ≠ Suitable Replacement:** Passing SpendLens's `tier`, `taskType`, and `contextWindowTokens` checks indicates lower estimated spend and nominal API eligibility, not task-specific accuracy, latency SLA adherence, multilingual fluency, or JSON schema reliability.
2. **Heuristic, Not Universal Ranking:** Tier labels (`high`, `balanced`, `economical`) are SpendLens portfolio heuristics. No public benchmark leaderboard scores or percentage quality-retention figures are stored or asserted in the codebase.
3. **Provider-Lineup Symmetry vs. Model Lineage (`deepseek-flash` vs. `deepseek-ai/DeepSeek-V4.1-Flash`):** Both catalog entries come from the DeepSeek V4.1 Flash lineage and share the same `$0.30`/`$1.20` standard base rate (DeepSeek also offers `$0.15`/`$0.60` Off-Peak UTC on its first-party endpoint, while Together AI documents FP8 quantization on serverless). Placing `deepseek-flash` in `economical` (for DeepSeek's 2-model lineup) and `deepseek-ai/DeepSeek-V4.1-Flash` in `balanced` (between `Qwen/Qwen4-Max` and `Qwen/Qwen3.5-9B`) is strictly a **SpendLens catalog heuristic**, not a verified capability or quality difference. Note also that `src/data/model-pricing.ts` (`2026-12-11`) records `DeepSeek-V4.1-Flash-1017` whereas DeepSeek's `2026-12-15` docs banner specifies `DeepSeek-V4.1-Flash-1214`. Similarly, `mistral-large-4` (`high`, `$0.70`/`$2.10`) costs less per token than several `balanced` models (`gpt-6.2-sol`, `claude-sonnet-5-5`).
4. **Conservative Sub-Task Exclusion Tension:** Google's `gemini-3.5-flash-lite` doc mentions *"high-volume agentic tasks"*, yet SpendLens excludes `agentic_multistep` and `code_generation` for that `economical` model to avoid over-recommending lite models on multi-step tool chains.
5. **Availability & Pricing Volatility:** Provider releases (`gpt-6.3-astra`, `claude-fable-5-2`), deprecations (`gemini-4-argon` → `gemini-4-carbon` on `2026-12-15`), scheduled increases (`gemini-3.8-flash` on `2027-01-01`), and context tiers (`claude-haiku-5-5 > 100K`) change independently of static tier labels.
6. **Unknown Pricing Is Never Zero Cost:** Any model with `pricingStatus !== "verified"` or `null` token rates returns `pricingResolved: false` and is disqualified from downgrade and routing recommendations rather than treated as `$0.00`.
7. **Tier Assignment Does Not Guarantee Equivalent Quality:** Teams switching models or enabling secondary routing should run domain-specific offline evaluations and shadow testing before changing production traffic.
