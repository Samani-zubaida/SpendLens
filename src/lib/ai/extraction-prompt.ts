import { MODEL_PRICING_CATALOG } from "@/data/model-pricing";
import {
  PROVIDER_IDS,
  QUALITY_REQUIREMENTS,
  TASK_TYPES,
  WORKLOAD_FIELD_NAMES,
} from "@/lib/schemas";

function buildCatalogModelGuide(): string {
  return MODEL_PRICING_CATALOG.map(
    (m) =>
      `- provider: "${m.provider}", modelId: "${m.id}" (${m.displayName}, tier: ${m.tier}, status: ${m.apiAvailability})`
  ).join("\n");
}

export const EXTRACTION_SYSTEM_INSTRUCTION = `You are a strict structured workload extractor for SpendLens (by Meterline).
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

SUPPORTED PROVIDERS: ${PROVIDER_IDS.join(", ")}
SUPPORTED TASK TYPES: ${TASK_TYPES.join(", ")}
SUPPORTED QUALITY REQUIREMENTS: ${QUALITY_REQUIREMENTS.join(", ")}

VERIFIED CATALOG MODELS:
${buildCatalogModelGuide()}`;

export function buildExtractionUserPrompt(description: string): string {
  return `Extract structured LLM workload parameters from the following user description. Return JSON only.

USER DESCRIPTION:
"""
${description.trim()}
"""`;
}

/**
 * JSON Schema passed to Gemini `responseJsonSchema` so the model outputs
 * structured JSON matching `NaturalLanguageExtractionResultSchema`.
 */
export const GEMINI_EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["workloads", "assumptions", "warnings"],
  properties: {
    summary: {
      type: "string",
      description: "Brief 1-sentence summary of the extracted workloads without cost estimates.",
    },
    assumptions: {
      type: "array",
      items: { type: "string" },
      description: "General notes or assumptions made during extraction.",
    },
    warnings: {
      type: "array",
      items: { type: "string" },
      description: "Ambiguities, unsupported models, or missing critical details.",
    },
    workloads: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "provider",
          "modelId",
          "monthlyRequests",
          "avgInputTokens",
          "avgOutputTokens",
          "taskType",
          "qualityRequirement",
          "repeatedPrefixPercent",
          "deferrable24hPercent",
          "explicitFields",
          "inferredFields",
          "missingFields",
          "overallConfidence",
        ],
        properties: {
          name: {
            type: ["string", "null"],
            description: "Short descriptive label for this workload.",
          },
          provider: {
            type: ["string", "null"],
            enum: [...PROVIDER_IDS, null],
          },
          modelId: {
            type: ["string", "null"],
          },
          monthlyRequests: {
            type: ["integer", "null"],
            minimum: 0,
          },
          avgInputTokens: {
            type: ["integer", "null"],
            minimum: 0,
          },
          avgOutputTokens: {
            type: ["integer", "null"],
            minimum: 0,
          },
          taskType: {
            type: ["string", "null"],
            enum: [...TASK_TYPES, null],
          },
          qualityRequirement: {
            type: ["string", "null"],
            enum: [...QUALITY_REQUIREMENTS, null],
          },
          repeatedPrefixPercent: {
            type: ["number", "null"],
            minimum: 0,
            maximum: 100,
          },
          deferrable24hPercent: {
            type: ["number", "null"],
            minimum: 0,
            maximum: 100,
          },
          notes: {
            type: ["string", "null"],
          },
          explicitFields: {
            type: "array",
            items: {
              type: "string",
              enum: [...WORKLOAD_FIELD_NAMES],
            },
          },
          inferredFields: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["field", "confidence", "reason"],
              properties: {
                field: {
                  type: "string",
                  enum: [...WORKLOAD_FIELD_NAMES],
                },
                confidence: {
                  type: "string",
                  enum: ["high", "medium", "low"],
                },
                reason: {
                  type: "string",
                },
              },
            },
          },
          missingFields: {
            type: "array",
            items: {
              type: "string",
              enum: [...WORKLOAD_FIELD_NAMES],
            },
          },
          overallConfidence: {
            type: "string",
            enum: ["high", "medium", "low"],
          },
        },
      },
    },
  },
} as const;
