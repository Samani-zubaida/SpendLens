import { GoogleGenAI } from "@google/genai";
import {
  EXTRACTION_SYSTEM_INSTRUCTION,
  GEMINI_EXTRACTION_JSON_SCHEMA,
  buildExtractionUserPrompt,
} from "./extraction-prompt";

export const DEFAULT_GEMINI_EXTRACTION_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 15_000;
const TRANSIENT_RETRY_DELAY_MS = 350;
const MIN_REMAINING_TIME_FOR_RETRY_MS = 3_000;

export type GeminiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH_ERROR"
  | "UNSUPPORTED_MODEL"
  | "TIMEOUT"
  | "UPSTREAM_RATE_LIMIT"
  | "UPSTREAM_BAD_REQUEST"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_ERROR";

export type GeminiErrorCategory =
  | "gemini_not_configured"
  | "gemini_auth_error"
  | "gemini_unsupported_model"
  | "gemini_rate_limit"
  | "gemini_timeout"
  | "gemini_bad_request"
  | "gemini_upstream_unavailable"
  | "gemini_network_error"
  | "gemini_upstream_error";

export interface GeminiErrorDiagnostics {
  category: GeminiErrorCategory;
  providerStatus?: number;
  providerCode?: string;
  sanitizedDetail?: string;
}

export class GeminiClientError extends Error {
  readonly code: GeminiErrorCode;
  readonly diagnostics: GeminiErrorDiagnostics;

  constructor(
    code: GeminiErrorCode,
    message: string,
    diagnostics?: Partial<GeminiErrorDiagnostics>
  ) {
    super(message);
    this.name = "GeminiClientError";
    this.code = code;
    this.diagnostics = {
      category: diagnostics?.category ?? defaultCategoryForCode(code),
      ...(diagnostics?.providerStatus !== undefined
        ? { providerStatus: diagnostics.providerStatus }
        : {}),
      ...(diagnostics?.providerCode
        ? { providerCode: diagnostics.providerCode }
        : {}),
      ...(diagnostics?.sanitizedDetail
        ? { sanitizedDetail: diagnostics.sanitizedDetail }
        : {}),
    };
  }
}

function defaultCategoryForCode(code: GeminiErrorCode): GeminiErrorCategory {
  switch (code) {
    case "AI_NOT_CONFIGURED":
      return "gemini_not_configured";
    case "AI_AUTH_ERROR":
      return "gemini_auth_error";
    case "UNSUPPORTED_MODEL":
      return "gemini_unsupported_model";
    case "TIMEOUT":
      return "gemini_timeout";
    case "UPSTREAM_RATE_LIMIT":
      return "gemini_rate_limit";
    case "UPSTREAM_BAD_REQUEST":
      return "gemini_bad_request";
    case "UPSTREAM_UNAVAILABLE":
      return "gemini_upstream_unavailable";
    case "UPSTREAM_ERROR":
    default:
      return "gemini_upstream_error";
  }
}

export interface GeminiRawExtractionResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usageMetadataPresent?: boolean;
  responseId?: string;
  finishReason?: string;
  blockReason?: string;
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

/**
 * Scrubs potential API keys, bearer tokens, or query secrets from diagnostic strings
 * before logging or persisting metadata.
 */
export function sanitizeDiagnosticMessage(raw: string): string {
  const cleaned = raw
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, "[REDACTED_KEY]")
    .replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(x-goog-api-key["':\s=]+)[^\s"',}]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= 240) {
    return cleaned;
  }
  return `${cleaned.slice(0, 237)}...`;
}

interface ParsedApiErrorPayload {
  providerStatus?: number;
  providerCode?: string;
  providerMessage?: string;
}

function parseGoogleApiErrorPayload(rawMessage: string): ParsedApiErrorPayload {
  const trimmed = rawMessage.trim();
  if (!trimmed.startsWith("{")) {
    return {};
  }

  try {
    const parsed = JSON.parse(trimmed) as {
      error?: {
        code?: unknown;
        status?: unknown;
        message?: unknown;
      };
    };
    const errNode = parsed?.error;
    if (!errNode || typeof errNode !== "object") {
      return {};
    }
    return {
      ...(typeof errNode.code === "number"
        ? { providerStatus: errNode.code }
        : {}),
      ...(typeof errNode.status === "string"
        ? { providerCode: errNode.status }
        : {}),
      ...(typeof errNode.message === "string"
        ? { providerMessage: errNode.message }
        : {}),
    };
  } catch {
    return {};
  }
}

export function classifySdkError(error: unknown): GeminiClientError {
  if (error instanceof GeminiClientError) {
    return error;
  }

  const errObj =
    typeof error === "object" && error !== null
      ? (error as {
          name?: string;
          status?: number;
          code?: string;
          message?: string;
          cause?: { name?: string; code?: string; message?: string };
        })
      : null;

  const rawMessage =
    typeof errObj?.message === "string"
      ? errObj.message
      : typeof error === "string"
        ? error
        : "";
  const parsedPayload = parseGoogleApiErrorPayload(rawMessage);
  const providerStatus =
    typeof errObj?.status === "number"
      ? errObj.status
      : parsedPayload.providerStatus;
  const providerCode =
    parsedPayload.providerCode ??
    (typeof errObj?.code === "string" ? errObj.code : undefined);
  const effectiveMessage = parsedPayload.providerMessage ?? rawMessage;
  const causeCode =
    typeof errObj?.cause?.code === "string" ? errObj.cause.code : undefined;
  const sanitizedDetail = effectiveMessage
    ? sanitizeDiagnosticMessage(effectiveMessage)
    : errObj?.name || undefined;

  const lowerMsg = effectiveMessage.toLowerCase();
  const normalizedCode = (providerCode ?? causeCode ?? "").toUpperCase();

  if (
    errObj?.name === "AbortError" ||
    errObj?.name === "TimeoutError" ||
    errObj?.cause?.name === "TimeoutError" ||
    normalizedCode === "ETIMEDOUT" ||
    normalizedCode === "UND_ERR_CONNECT_TIMEOUT" ||
    normalizedCode === "UND_ERR_HEADERS_TIMEOUT" ||
    normalizedCode === "UND_ERR_BODY_TIMEOUT" ||
    normalizedCode === "DEADLINE_EXCEEDED" ||
    providerStatus === 408 ||
    providerStatus === 504 ||
    lowerMsg.includes("timed out") ||
    lowerMsg.includes("timeout")
  ) {
    return new GeminiClientError(
      "TIMEOUT",
      "The AI extraction request timed out. You can try again or enter your workload manually.",
      {
        category: "gemini_timeout",
        providerStatus,
        providerCode: providerCode ?? causeCode,
        sanitizedDetail,
      }
    );
  }

  if (
    providerStatus === 401 ||
    providerStatus === 403 ||
    normalizedCode === "UNAUTHENTICATED" ||
    normalizedCode === "PERMISSION_DENIED" ||
    lowerMsg.includes("api key not valid") ||
    lowerMsg.includes("api_key_invalid") ||
    lowerMsg.includes("permission_denied") ||
    lowerMsg.includes("unauthenticated")
  ) {
    return new GeminiClientError(
      "AI_AUTH_ERROR",
      "AI extraction authentication failed on the server. Please verify the Gemini API configuration or use manual workload entry.",
      {
        category: "gemini_auth_error",
        providerStatus,
        providerCode,
        sanitizedDetail,
      }
    );
  }

  if (
    providerStatus === 404 ||
    normalizedCode === "NOT_FOUND" ||
    (lowerMsg.includes("model") &&
      (lowerMsg.includes("not found") ||
        lowerMsg.includes("not supported") ||
        lowerMsg.includes("does not exist")))
  ) {
    return new GeminiClientError(
      "UNSUPPORTED_MODEL",
      "The configured Gemini model is unavailable or unsupported for structured extraction. Please use manual workload entry.",
      {
        category: "gemini_unsupported_model",
        providerStatus,
        providerCode,
        sanitizedDetail,
      }
    );
  }

  if (
    providerStatus === 429 ||
    normalizedCode === "RESOURCE_EXHAUSTED" ||
    lowerMsg.includes("429") ||
    lowerMsg.includes("rate limit") ||
    lowerMsg.includes("quota") ||
    lowerMsg.includes("resource_exhausted")
  ) {
    return new GeminiClientError(
      "UPSTREAM_RATE_LIMIT",
      "The Gemini API is currently rate-limited or out of quota. Please wait a moment or continue with manual entry.",
      {
        category: "gemini_rate_limit",
        providerStatus,
        providerCode,
        sanitizedDetail,
      }
    );
  }

  if (
    providerStatus === 400 ||
    normalizedCode === "INVALID_ARGUMENT" ||
    normalizedCode === "FAILED_PRECONDITION"
  ) {
    return new GeminiClientError(
      "UPSTREAM_BAD_REQUEST",
      "The Gemini API rejected the extraction request parameters. Please simplify your description or enter your workload manually.",
      {
        category: "gemini_bad_request",
        providerStatus,
        providerCode,
        sanitizedDetail,
      }
    );
  }

  if (
    providerStatus === 500 ||
    providerStatus === 502 ||
    providerStatus === 503 ||
    providerStatus === 529 ||
    normalizedCode === "UNAVAILABLE" ||
    normalizedCode === "INTERNAL" ||
    lowerMsg.includes("overloaded") ||
    lowerMsg.includes("high demand") ||
    lowerMsg.includes("service unavailable")
  ) {
    return new GeminiClientError(
      "UPSTREAM_UNAVAILABLE",
      "The Gemini service is temporarily busy or unavailable. Please try again in a moment or use manual workload entry.",
      {
        category: "gemini_upstream_unavailable",
        providerStatus,
        providerCode,
        sanitizedDetail,
      }
    );
  }

  if (
    ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EPIPE"].includes(
      normalizedCode
    ) ||
    lowerMsg.includes("fetch failed") ||
    lowerMsg.includes("network")
  ) {
    return new GeminiClientError(
      "UPSTREAM_UNAVAILABLE",
      "Unable to reach the Gemini service due to a transient network error. Please try again or use manual workload entry.",
      {
        category: "gemini_network_error",
        providerStatus,
        providerCode: providerCode ?? causeCode,
        sanitizedDetail,
      }
    );
  }

  return new GeminiClientError(
    "UPSTREAM_ERROR",
    "AI extraction failed unexpectedly at the upstream service. Please use manual workload entry.",
    {
      category: "gemini_upstream_error",
      providerStatus,
      providerCode: providerCode ?? causeCode,
      sanitizedDetail,
    }
  );
}

function waitWithAbortSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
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
      const startedAtMs = Date.now();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const attemptGenerate = () =>
        ai.models.generateContent({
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

      try {
        let response;
        try {
          response = await attemptGenerate();
        } catch (firstError) {
          const classified = classifySdkError(firstError);
          const remainingMs = timeoutMs - (Date.now() - startedAtMs);
          if (
            classified.code === "UPSTREAM_UNAVAILABLE" &&
            !controller.signal.aborted &&
            remainingMs > MIN_REMAINING_TIME_FOR_RETRY_MS
          ) {
            await waitWithAbortSignal(TRANSIENT_RETRY_DELAY_MS, controller.signal);
            response = await attemptGenerate();
          } else {
            throw classified;
          }
        }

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
          ...(response.responseId ? { responseId: response.responseId } : {}),
          ...(response.candidates?.[0]?.finishReason
            ? { finishReason: String(response.candidates[0].finishReason) }
            : {}),
          ...(response.promptFeedback?.blockReason
            ? { blockReason: String(response.promptFeedback.blockReason) }
            : {}),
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
