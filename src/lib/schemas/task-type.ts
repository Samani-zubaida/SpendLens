import { z } from "zod";

export const TASK_TYPES = [
  "classification",
  "extraction",
  "summarization",
  "coding",
  "reasoning",
  "chat_support",
  "content_generation",
] as const;

export const TaskTypeSchema = z.enum(TASK_TYPES, {
  error:
    "Unsupported task type. Choose one of: classification, extraction, summarization, coding, reasoning, chat_support, content_generation.",
});

export type TaskType = z.infer<typeof TaskTypeSchema>;

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  classification: "Classification & Routing",
  extraction: "Structured Data Extraction",
  summarization: "Summarization & Digest",
  coding: "Code Generation & Review",
  reasoning: "Complex Reasoning & Analysis",
  chat_support: "Customer Support & Chat",
  content_generation: "Content Generation",
};
