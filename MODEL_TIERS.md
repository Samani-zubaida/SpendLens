# SpendLens – Model Quality Tier Classification

SpendLens classifies catalog models into three quality tiers (`high`, `balanced`, `economical`) based on provider-documented capability roles and target workloads—not solely on token price.

---

## 1. Tier Criteria

### High Quality (`high`) — Flagship & Frontier Models
- **Typical role:** Complex multi-step reasoning, ambiguous architectural or coding tasks, deep document synthesis, and high-stakes agentic tool use where output fidelity outweighs per-token cost.
- **Catalog examples:** `gpt-6.2-astra`, `claude-opus-5-5`, `gemini-4-carbon`, `gemini-4-argon` *(deprecated flagship routing to `gemini-4-carbon` on `2026-12-15`)*, `mistral-large-4`, `mistral-medium-3-5` *(frontier-class dense multimodal model)*, `deepseek-v4-pro`, `Qwen/Qwen4-Max`.
- **Note on price vs. capability:** `mistral-large-4` (sparse MoE, `$0.70`/`$2.10`) is classified as `high` despite costing less than `mistral-medium-3-5` (dense frontier, `$1.50`/`$7.50`), because Mistral documents both for frontier reasoning, coding, and agentic workloads.

### Balanced Quality (`balanced`) — Mid-Tier / Workhorse Models
- **Typical role:** General-purpose production workloads—structured extraction, code assistance, customer support conversations, and moderate-complexity summarization—where latency and cost matter alongside strong accuracy.
- **Catalog examples:** `gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-3.8-flash`, `mistral-small-2603`, `deepseek-ai/DeepSeek-V4.1-Flash`.
- **Expected characteristics:** Lower per-token cost or faster inference than flagship models while retaining broad task coverage and large context support.

### Economical Quality (`economical`) — Small / Lite / Edge Models
- **Typical role:** High-volume, well-scoped, repeatable tasks such as intent classification, triage routing, simple JSON extraction, short-form drafting, and deterministic template transformations.
- **Catalog examples:** `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.5-flash-lite`, `ministral-3b-2512`, `deepseek-flash`, `Qwen/Qwen3.5-9B`.
- **Expected characteristics:** Lowest per-token pricing and fastest typical turnaround, best suited when prompts are tightly constrained or verified via automated checks.

---

## 2. How Task Types Interact with Tiers

- **Low-ambiguity tasks** (`classification`, simple `extraction`, short `summarization`, scripted `chat_support`) are the strongest candidates for `balanced` or `economical` tiers or hybrid model routing.
- **High-complexity tasks** (`reasoning`, complex `coding`) generally warrant `high` or `balanced` tiers unless an engineering team has validated a smaller model on their own evaluation dataset.

---

## 3. Limitations & Important Disclaimers

1. **Tier labels are directional, not equivalence guarantees:** Placing two models in the same tier—or recommending a lower tier for cost savings—does **not** guarantee identical accuracy, tone, safety behavior, or tool-calling reliability.
2. **Cross-provider variance:** A `balanced` model from one provider (or a `high` open-weight model) may outperform or underperform a `high` model from another provider on specific languages, domain jargon, or coding stacks.
3. **No fabricated benchmark claims:** SpendLens deliberately avoids inventing percentage quality retention scores (e.g., *"retains 98% of flagship quality"*). Teams should always run domain-specific offline evaluations before switching production traffic.
4. **Pricing tier ≠ capability rank:** Price differences reflect architecture (dense vs. sparse MoE), provider positioning, and promotional periods (for example, `gemini-3.8-flash` introductory rates or `mistral-large-4` vs. `mistral-medium-3-5`), not solely model quality.
5. **Context, schedule, and batch nuances:** Some models charge extra above context thresholds (`claude-haiku-5-5` >100K tokens), bill thinking tokens as output tokens, have scheduled rate changes (`gemini-3.8-flash` on `2027-01-01`), undergo deprecation routing (`gemini-4-argon` → `gemini-4-carbon` on `2026-12-15`), or do not offer Batch API discounts (`gemini-4-argon`, DeepSeek, and standard Together serverless models).
