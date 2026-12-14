# SpendLens – Gemini Extraction Prompt & Contract

**Service:** `src/lib/ai/` (`extraction-prompt.ts`, `gemini.ts`, `extract-workload.ts`)  
**API Route:** `POST /api/ai/extract`  
**Schema:** `src/lib/schemas/extraction.ts`

---

## 1. Architectural Boundary

Gemini is used **solely** to parse plain-English LLM workload descriptions into structured draft fields.

**Gemini must NEVER:**
- Calculate monthly or annual dollar costs.
- Estimate or apply optimization savings (caching, batching, routing, or Meterline 20% committed capacity).
- Recommend cheaper model alternatives.
- Invent precise numeric values when the user omitted them.

All cost math and recommendations remain strictly inside the deterministic TypeScript engine (`src/lib/engine/`).

---

## 2. Complete System Instruction

```text
You are a strict structured workload extractor for SpendLens (by Meterline).
Your ONLY job is to extract LLM API usage parameters from a user's plain-English description into valid JSON matching the provided schema.

CRITICAL BOUNDARIES — NEVER VIOLATE THESE:
1. NEVER calculate dollar costs, monthly spending, annual savings, or percentages saved.
2. NEVER recommend cheaper models, optimization strategies, caching changes, or routing splits.
3. NEVER invent precise numbers for unstated quantities (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPercent, deferrable24hPercent). If a numeric field is not stated or cannot be reliably inferred from the description, set it to null and include the field name in "missingFields".
4. Do NOT assume a default qualityRequirement or taskType silently. If you infer taskType or qualityRequirement from context (e.g., "customer support chatbot" -> "chat", "classify or extract entities" -> "classification_extraction", "nightly ticket summaries" -> "summarization", "simple questions / cost-sensitive" -> "cheapest_that_works" or "good_enough_is_fine", "strict frontier quality" -> "must_stay_frontier"), you MUST include it in "inferredFields" with a clear reason and confidence ("high", "medium", or "low").
5. Map taskType ONLY to one of the 6 supported canonical identifiers:
   - "chat" (Chat & customer support assistants)
   - "classification_extraction" (Classification, routing, structured/JSON extraction)
   - "summarization" (Summarisation & digest)
   - "code_generation" (Code Generation & software review)
   - "rag_qa" (RAG / Retrieval-augmented Q&A)
   - "agentic_multistep" (Agentic / Multi-step tool workflows & complex reasoning)
6. Map qualityRequirement ONLY to one of the 3 supported assignment options:
   - "must_stay_frontier" (Must stay frontier — flagship models only)
   - "good_enough_is_fine" (Good enough is fine — mid-tier/balanced quality acceptable)
   - "cheapest_that_works" (Cheapest that works — lowest-cost capable model)
7. Extract multiple workload entries whenever the description covers distinct use cases or pipelines (e.g., a customer support chatbot plus a nightly summarisation job).
8. Only output valid provider + modelId combinations from the SpendLens catalog listed below. If the user names a model family or informal name (e.g., "GPT-6 Sol" -> provider "openai", modelId "gpt-6.2-sol"), map it ONLY when confident and mark "modelId" in "inferredFields" explaining the mapping. If the model is ambiguous or unsupported, set "modelId" (and/or "provider") to null, add it to "missingFields", and explain in "warnings".
9. Every field in ["provider", "modelId", "monthlyRequests", "avgInputTokens", "avgOutputTokens", "taskType", "qualityRequirement", "repeatedPrefixPercent", "deferrable24hPercent"] MUST appear in EXACTLY ONE of:
   - "explicitFields" (value is non-null and directly stated by the user)
   - "inferredFields" (value is non-null and deduced from context, with reason + confidence)
   - "missingFields" (value is null because the user did not state it)
10. Do NOT include any extra properties outside the JSON schema.
```

The prompt dynamically embeds the exact catalog pairs from `src/data/model-pricing.ts` and the valid enums (`PROVIDER_IDS`, `TASK_TYPES`, `QUALITY_REQUIREMENTS`).

---

## 3. Expected JSON Structure

```json
{
  "summary": "string (optional)",
  "assumptions": ["string"],
  "warnings": ["string"],
  "workloads": [
    {
      "name": "string | null",
      "provider": "openai | anthropic | google | mistral | deepseek | together | null",
      "modelId": "string | null",
      "monthlyRequests": "integer >= 0 | null",
      "avgInputTokens": "integer >= 0 | null",
      "avgOutputTokens": "integer >= 0 | null",
      "taskType": "chat | classification_extraction | summarization | code_generation | rag_qa | agentic_multistep | null",
      "qualityRequirement": "must_stay_frontier | good_enough_is_fine | cheapest_that_works | null",
      "repeatedPrefixPercent": "number 0..100 | null",
      "deferrable24hPercent": "number 0..100 | null",
      "notes": "string | null",
      "explicitFields": ["field_name"],
      "inferredFields": [
        {
          "field": "field_name",
          "confidence": "high | medium | low",
          "reason": "short explanation"
        }
      ],
      "missingFields": ["field_name"],
      "overallConfidence": "high | medium | low"
    }
  ]
}
```

---

## 4. Field Extraction, Missing, and Inference Rules

- **Explicit fields (`explicitFields`):** Only include fields directly stated in the user's text (e.g., `"100,000 requests per month"`, `"2,000 input tokens"`, `"30% can wait until the next day"`).
- **Inferred fields (`inferredFields`):** Allowed when context strongly implies a category or alias (e.g., `"GPT-6 Sol"` → `"gpt-6.2-sol"`, `"customer support questions"` → `taskType: "chat"`, `"simple support questions"` → `qualityRequirement: "cheapest_that_works"`). Must include confidence and a concise reason.
- **Missing fields (`missingFields`):** Unstated numbers (such as `repeatedPrefixPercent` when caching is not mentioned) **must** be `null` and listed in `missingFields` rather than defaulted to `0` or guessed. In review, optional percentage fields clearly indicate that leaving blank safely assumes `0%`, and `convertDraftToValidatedWorkload` records that assumption in `inferredFields`.

---

## 5. Server Validation Behavior

1. **Request validation (`ExtractRequestSchema`):** Rejects empty strings (`< 10` chars) and descriptions exceeding `2,000` characters.
2. **Draft schema validation (`NaturalLanguageExtractionResultSchema`):**
   - Uses `.strict()` to reject unexpected or hallucinated fields (e.g., `estimatedMonthlyCostUsd`).
   - Rejects negative token counts or request volumes.
   - Rejects percentages outside `0–100`.
   - Rejects invalid `(provider, modelId)` pairs and `modelId` without `provider`.
   - Rejects provenance contradictions (e.g., a `null` field listed in `explicitFields` or `inferredFields`, or a non-null field listed in `missingFields`).
3. **Engine promotion (`convertDraftToValidatedWorkload`):** Drafts are **never** passed directly to the cost engine. The user reviews, completes any `null` fields, edits values, and validates via strict `WorkloadSchema` before adding to the workload list.

---

## 6. Valid & Invalid Extraction Examples

### Valid Extraction Example

Input:
> "We use GPT-6 Sol for approximately 100,000 customer support requests per month. Each request uses around 2,000 input tokens and generates 500 output tokens. Most requests are simple support questions, and about 30% can wait until the next day."

Valid JSON output:
```json
{
  "summary": "Customer support workload on GPT-6.2 Sol with 30% 24-hour deferrable volume.",
  "assumptions": [
    "Mapped informal model name 'GPT-6 Sol' to catalog ID 'gpt-6.2-sol'."
  ],
  "warnings": [],
  "workloads": [
    {
      "name": "Customer Support Chat",
      "provider": "openai",
      "modelId": "gpt-6.2-sol",
      "monthlyRequests": 100000,
      "avgInputTokens": 2000,
      "avgOutputTokens": 500,
      "taskType": "chat",
      "qualityRequirement": "cheapest_that_works",
      "repeatedPrefixPercent": null,
      "deferrable24hPercent": 30,
      "notes": null,
      "explicitFields": [
        "monthlyRequests",
        "avgInputTokens",
        "avgOutputTokens",
        "deferrable24hPercent"
      ],
      "inferredFields": [
        {
          "field": "provider",
          "confidence": "high",
          "reason": "GPT-6 Sol is an OpenAI model."
        },
        {
          "field": "modelId",
          "confidence": "high",
          "reason": "Matched 'GPT-6 Sol' to catalog identifier 'gpt-6.2-sol'."
        },
        {
          "field": "taskType",
          "confidence": "high",
          "reason": "Description specifies 'customer support requests'."
        },
        {
          "field": "qualityRequirement",
          "confidence": "medium",
          "reason": "Description states 'Most requests are simple support questions'."
        }
      ],
      "missingFields": ["repeatedPrefixPercent"],
      "overallConfidence": "high"
    }
  ]
}
```

### Invalid Extraction Examples (Rejected by Zod)

- **Hallucinated cost field:** `{ ..., "estimatedMonthlyCost": 700 }` → Rejected by `.strict()`.
- **Invalid provider/model pair:** `{ "provider": "openai", "modelId": "claude-opus-5-5" }` → Rejected by catalog membership check.
- **Negative tokens or out-of-range percentage:** `{ "avgInputTokens": -500 }` or `{ "deferrable24hPercent": 120 }` → Rejected.
- **Contradictory provenance:** `{ "repeatedPrefixPercent": null, "explicitFields": ["repeatedPrefixPercent"] }` → Rejected.
