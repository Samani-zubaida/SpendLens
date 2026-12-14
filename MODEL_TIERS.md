# SpendLens – Model Quality Tier Classification & Workload Quality Mapping

SpendLens classifies catalog models into three capability tiers (`high`, `balanced`, `economical`) based on provider-documented roles and workload positioning—not solely on token price. Workloads specify one of the three assignment quality requirements (`must_stay_frontier`, `good_enough_is_fine`, `cheapest_that_works`), which map deterministically to minimum eligible catalog tiers.

---

## 1. Catalog Model Tiers

### High Quality (`high`) — Frontier & Flagship Models
- **Typical role:** Complex multi-step agentic tool use, demanding architectural or code generation, deep document synthesis, and high-stakes reasoning where output fidelity outweighs per-token cost.
- **Catalog examples:** `gpt-6.2-astra`, `claude-opus-5-5`, `gemini-4-carbon`, `gemini-4-argon` *(deprecated flagship routing to `gemini-4-carbon` on `2026-12-15`)*, `mistral-large-4`, `mistral-medium-3-5` *(frontier-class dense multimodal model)*, `deepseek-v4-pro`, `Qwen/Qwen4-Max`.
- **Note on price vs. capability:** `mistral-large-4` (sparse MoE, `$0.70`/`$2.10`) is classified as `high` despite costing less than `mistral-medium-3-5` (dense frontier, `$1.50`/`$7.50`), because Mistral documents both for frontier reasoning, coding, and agentic workloads.

### Balanced Quality (`balanced`) — Mid-Tier / Workhorse Models
- **Typical role:** General-purpose production workloads—`chat`, `classification_extraction`, `summarization`, `rag_qa`, `code_generation`, and moderate `agentic_multistep` workflows—where speed and cost matter alongside strong reliability.
- **Catalog examples:** `gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-3.8-flash`, `mistral-small-2603`, `deepseek-ai/DeepSeek-V4.1-Flash`.

### Economical Quality (`economical`) — Small / Lite / Edge Models
- **Typical role:** High-volume, well-scoped tasks such as `classification_extraction`, short `summarization`, scripted `chat`, and factual `rag_qa` (plus lightweight `code_generation` on `claude-haiku-5-5` / `Qwen/Qwen3.5-9B`, and low-cost agentic workflows on `deepseek-flash`).
- **Catalog examples:** `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.5-flash-lite`, `ministral-3b-2512`, `deepseek-flash`, `Qwen/Qwen3.5-9B`.

---

## 2. Workload Quality Requirements & Downgrade Semantics

| Workload Quality Requirement | UI Label | Minimum Catalog Tier Allowed | Engine Behavior |
|---|---|---|---|
| `must_stay_frontier` | **Must stay frontier** | `high` | Restricts downgrade and primary recommendations strictly to verified `high` (frontier/flagship) models supporting the workload's `taskType`. |
| `good_enough_is_fine` | **Good enough is fine** | `balanced` | Permits downgrading from `high` to `balanced` (or cheaper `high`) models supporting `taskType`; excludes `economical` small/lite models unless overridden for secondary routing splits. |
| `cheapest_that_works` | **Cheapest that works** | `economical` | Permits selecting the lowest-cost verified model across `economical`, `balanced`, and `high` tiers that supports the workload's `taskType` and `contextWindowTokens`. |

---

## 3. Canonical Six Task Types & Suitability

1. `chat` (**Chat**) — Interactive conversational assistants and customer support chat.
2. `classification_extraction` (**Classification / Extraction**) — Labeling, triage routing, and structured JSON/entity extraction.
3. `summarization` (**Summarisation**) — Document digests, meeting summaries, and batch ticket condensation.
4. `code_generation` (**Code Generation**) — Writing, reviewing, or refactoring code. Excluded for light models without coding positioning (`gpt-6-luna`, `gemini-3.5-flash-lite`, `ministral-3b-2512`).
5. `rag_qa` (**RAG / Q&A**) — Retrieval-augmented question answering over supplied documents and knowledge bases.
6. `agentic_multistep` (**Agentic / Multi-step**) — Multi-turn tool orchestration, planning, and complex reasoning. Restricted to models supporting multi-step reasoning/tool workflows (`high`, `balanced`, plus `deepseek-flash`).

Legacy stored keys (`chat_support`, `classification`, `extraction`, `coding`, `reasoning`, `content_generation`, and `high`/`balanced`/`economical` workload requirements) are transparently normalized at Zod validation time so existing browser workspaces and database snapshots remain readable.

---

## 4. Limitations & Important Disclaimers

1. **Tier labels are directional, not equivalence guarantees:** Recommending a lower tier (`good_enough_is_fine` or `cheapest_that_works`) does **not** guarantee identical accuracy, safety behavior, or tool-calling reliability without offline evals.
2. **Cross-provider variance:** Models within the same tier differ across languages, domain jargon, and structured output adherence.
3. **No fabricated benchmark claims:** SpendLens never invents percentage quality retention scores.
4. **Pricing tier ≠ capability rank:** Price differences reflect architecture (dense vs. sparse MoE), provider positioning, and promotional rates (`gemini-3.8-flash` introductory rates through `2026-12-31`).
5. **Context, schedule, and batch nuances:** `claude-haiku-5-5` uses >100K prompt tiers, DeepSeek uses Peak/Off-Peak UTC schedules, `gemini-4-argon` routes to `gemini-4-carbon` effective `2026-12-15`, and `gemini-3.8-flash` transitions to standard rates on `2027-01-01`.
