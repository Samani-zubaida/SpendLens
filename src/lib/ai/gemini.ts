import { GoogleGenAI } from "@google/genai";
import {
  EXTRACTION_SYSTEM_INSTRUCTION,
  GEMINI_EXTRACTION_JSON_SCHEMA,
  buildExtractionUserPrompt,
} from "./extraction-prompt";

export const DEFAULT_GEMINI_EXTRACTION_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 15_000;

export type GeminiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "TIMEOUT"
  | "UPSTREAM_RATE_LIMIT"
  | "UPSTREAM_ERROR";

export class GeminiClientError extends Error {
  readonly code: GeminiErrorCode;

  constructor(code: GeminiErrorCode, message: string) {
    super(message);
    this.name = "GeminiClientError";
    this.code = code;
  }
}

export interface GeminiRawExtractionResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usageMetadataPresent?: boolean;
}

export interface GeminiContentGenerator {
  generateJson(params: {
    model: string;
    systemInstruction: string;
    prompt: string;
    jsonSchema: unknown;
    timeoutMs: number;
  }): Promise<GeminiRawExtractionResponse>;
}

export function getConfiguredGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_GEMINI_EXTRACTION_MODEL;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 0);
}

function classifySdkError(error: unknown): GeminiClientError {
  if (error instanceof GeminiClientError) {
    return error;
  }

  const errObj =
    typeof error === "object" && error !== null
      ? (error as { name?: string; status?: number; message?: string })
      : null;

  if (errObj?.name === "AbortError") {
    return new GeminiClientError(
      "TIMEOUT",
      "The AI extraction request timed out. You can try again or enter your workload manually."
    );
  }

  const msg = errObj?.message?.toLowerCase() ?? "";
  if (
    errObj?.status === 429 ||
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted")
  ) {
    return new GeminiClientError(
      "UPSTREAM_RATE_LIMIT",
      "The Gemini API is currently rate-limited. Please wait a moment or continue with manual entry."
    );
  }

  return new GeminiClientError(
    "UPSTREAM_ERROR",
    "AI extraction is temporarily unavailable. Please use manual workload entry."
  );
}

export function createOfficialGeminiGenerator(apiKey: string): GeminiContentGenerator {
  const ai = new GoogleGenAI({ apiKey });

  return {
    async generateJson({
      model,
      systemInstruction,
      prompt,
      jsonSchema,
      timeoutMs,
    }): Promise<GeminiRawExtractionResponse> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema: jsonSchema,
            temperature: 0,
            abortSignal: controller.signal,
          },
        });

        const text = response.text ?? "";
        const usage = response.usageMetadata;
        const usageMetadataPresent = Boolean(
          usage &&
            (usage.promptTokenCount !== undefined ||
              usage.candidatesTokenCount !== undefined ||
              usage.thoughtsTokenCount !== undefined)
        );
        const inputTokens = usage?.promptTokenCount ?? 0;
        const outputTokens =
          (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);

        return {
          text,
          model,
          inputTokens,
          outputTokens,
          usageMetadataPresent,
        };
      } catch (error) {
        throw classifySdkError(error);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

let customGeneratorForTesting: GeminiContentGenerator | null = null;

export function setGeminiGeneratorForTesting(
  generator: GeminiContentGenerator | null
): void {
  customGeneratorForTesting = generator;
}

export async function generateWorkloadExtractionJson(
  description: string,
  options?: { timeoutMs?: number; generator?: GeminiContentGenerator }
): Promise<GeminiRawExtractionResponse> {
  const model = getConfiguredGeminiModel();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let generator = options?.generator ?? customGeneratorForTesting;

  if (!generator) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new GeminiClientError(
        "AI_NOT_CONFIGURED",
        "Gemini API key is not configured on the server. Manual workload entry remains available."
      );
    }
    generator = createOfficialGeminiGenerator(apiKey);
  }

  return generator.generateJson({
    model,
    systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
    prompt: buildExtractionUserPrompt(description),
    jsonSchema: GEMINI_EXTRACTION_JSON_SCHEMA,
    timeoutMs,
  });
}
