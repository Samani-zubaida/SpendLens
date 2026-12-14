import { z } from "zod";

/**
 * Six canonical LLM workload task types required by SpendLens.
 */
export const TASK_TYPES = [
  "chat",
  "classification_extraction",
  "summarization",
  "code_generation",
  "rag_qa",
  "agentic_multistep",
] as const;

export const TaskTypeEnumSchema = z.enum(TASK_TYPES, {
  error:
    "Unsupported task type. Choose one of: chat, classification_extraction, summarization, code_generation, rag_qa, agentic_multistep.",
});

export type TaskType = z.infer<typeof TaskTypeEnumSchema>;

const LEGACY_TASK_TYPE_MAP: Record<string, TaskType> = {
  chat: "chat",
  chat_support: "chat",
  content_generation: "chat",
  "customer support": "chat",
  "customer support & chat": "chat",
  classification: "classification_extraction",
  extraction: "classification_extraction",
  classification_extraction: "classification_extraction",
  "classification / extraction": "classification_extraction",
  summarization: "summarization",
  summarisation: "summarization",
  coding: "code_generation",
  code_generation: "code_generation",
  "code generation": "code_generation",
  rag: "rag_qa",
  qa: "rag_qa",
  rag_qa: "rag_qa",
  "rag / q&a": "rag_qa",
  reasoning: "agentic_multistep",
  agentic: "agentic_multistep",
  agentic_multistep: "agentic_multistep",
  "agentic / multi-step": "agentic_multistep",
};

export function normalizeTaskTypeInput(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  return LEGACY_TASK_TYPE_MAP[key] ?? value;
}

export const TaskTypeSchema = z.preprocess(
  normalizeTaskTypeInput,
  TaskTypeEnumSchema
);

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  chat: "Chat",
  classification_extraction: "Classification / Extraction",
  summarization: "Summarisation",
  code_generation: "Code Generation",
  rag_qa: "RAG / Q&A",
  agentic_multistep: "Agentic / Multi-step",
};
