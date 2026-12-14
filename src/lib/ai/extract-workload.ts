import crypto from "node:crypto";
import {
  BudgetBackendError,
  estimateGeminiCallCostUsd,
  reconcileGeminiBudget,
  reserveGeminiBudget,
} from "@/lib/limits";
import {
  ExtractRequestSchema,
  NaturalLanguageExtractionResultSchema,
  type NaturalLanguageExtractionResult,
} from "@/lib/schemas";
import {
  GeminiClientError,
  generateWorkloadExtractionJson,
  getConfiguredGeminiModel,
  isGeminiConfigured,
  sanitizeDiagnosticMessage,
  type GeminiContentGenerator,
  type GeminiErrorCode,
} from "./gemini";

export type ExtractionFailureCode =
  | "INVALID_REQUEST"
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH_ERROR"
  | "UNSUPPORTED_MODEL"
  | "DAILY_SPEND_LIMIT_REACHED"
  | "BUDGET_BACKEND_UNAVAILABLE"
  | "TIMEOUT"
  | "UPSTREAM_RATE_LIMIT"
  | "UPSTREAM_BAD_REQUEST"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_ERROR"
  | "INVALID_AI_OUTPUT";

export type ExtractWorkloadResponse =
  | {
      ok: true;
      data: NaturalLanguageExtractionResult;
      meta: {
        requestId: string;
        model: string;
        estimatedCallCostUsd: number;
        dailySpentUsd: number;
        dailyCapUsd: number;
        remainingDailyBudgetUsd: number;
      };
    }
  | {
      ok: false;
      code: ExtractionFailureCode;
      status: number;
      message: string;
      requestId?: string;
      fieldErrors?: Partial<Record<string, string>>;
    };

// Conservative pre-flight reservation & fallback token counts when usageMetadata
// is absent from an upstream response so the $5/day cap cannot be exceeded.
const PREFLIGHT_RESERVED_INPUT_TOKENS = 2_000;
const PREFLIGHT_RESERVED_OUTPUT_TOKENS = 1_500;
const FALLBACK_RECORDED_INPUT_TOKENS = 1_500;
const FALLBACK_RECORDED_OUTPUT_TOKENS = 1_000;

interface ExtractionDiagnosticLog {
  event: "ai_extract_failed";
  requestId: string;
  model: string;
  errorCategory: string;
  errorCode: ExtractionFailureCode;
  httpStatus: number;
  providerStatus?: number;
  providerCode?: string;
  responseId?: string;
  finishReason?: string;
  blockReason?: string;
  issuePaths?: string[];
  sanitizedDetail?: string;
}

function logExtractionDiagnostic(entry: ExtractionDiagnosticLog): void {
  const payload = Object.fromEntries(
    Object.entries(entry).filter(([, value]) => value !== undefined)
  );
  console.error("[SpendLens][ai-extract]", JSON.stringify(payload));
}

function mapGeminiErrorCodeToHttpStatus(code: GeminiErrorCode): number {
  switch (code) {
    case "AI_NOT_CONFIGURED":
    case "AI_AUTH_ERROR":
    case "UNSUPPORTED_MODEL":
    case "UPSTREAM_RATE_LIMIT":
    case "UPSTREAM_UNAVAILABLE":
      return 503;
    case "TIMEOUT":
      return 504;
    case "UPSTREAM_BAD_REQUEST":
    case "UPSTREAM_ERROR":
    default:
      return 502;
  }
}

export async function extractWorkloadsFromDescription(
  rawBody: unknown,
  options?: {
    requestId?: string;
    now?: Date;
    timeoutMs?: number;
    generator?: GeminiContentGenerator;
    bypassConfigCheck?: boolean;
  }
): Promise<ExtractWorkloadResponse> {
  const requestId = options?.requestId ?? crypto.randomUUID();

  const requestParsed = ExtractRequestSchema.safeParse(rawBody);
  if (!requestParsed.success) {
    const fieldErrors: Partial<Record<string, string>> = {};
    for (const issue of requestParsed.error.issues) {
      const key = issue.path[0]?.toString() || "_form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      code: "INVALID_REQUEST",
      status: 400,
      requestId,
      message:
        requestParsed.error.issues[0]?.message ??
        "Invalid workload description.",
      fieldErrors,
    };
  }

  const modelId = getConfiguredGeminiModel();

  if (
    !options?.bypassConfigCheck &&
    !options?.generator &&
    !isGeminiConfigured()
  ) {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId,
      model: modelId,
      errorCategory: "gemini_not_configured",
      errorCode: "AI_NOT_CONFIGURED",
      httpStatus: 503,
    });
    return {
      ok: false,
      code: "AI_NOT_CONFIGURED",
      status: 503,
      requestId,
      message:
        "Natural-language AI extraction is unavailable because GEMINI_API_KEY is not configured. Please use manual workload entry.",
    };
  }

  const reservedCostUsd = estimateGeminiCallCostUsd({
    modelId,
    inputTokens: PREFLIGHT_RESERVED_INPUT_TOKENS,
    outputTokens: PREFLIGHT_RESERVED_OUTPUT_TOKENS,
  });

  let reservation;
  try {
    reservation = await reserveGeminiBudget({
      requestId,
      modelId,
      reservedCostUsd,
      now: options?.now,
      metadata: {
        descriptionChars: requestParsed.data.description.length,
        preflightInputTokens: PREFLIGHT_RESERVED_INPUT_TOKENS,
        preflightOutputTokens: PREFLIGHT_RESERVED_OUTPUT_TOKENS,
      },
    });
  } catch (err) {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId,
      model: modelId,
      errorCategory:
        err instanceof BudgetBackendError
          ? "budget_backend_error"
          : "budget_unexpected_error",
      errorCode: "BUDGET_BACKEND_UNAVAILABLE",
      httpStatus: 503,
      sanitizedDetail:
        err instanceof Error ? sanitizeDiagnosticMessage(err.message) : undefined,
    });
    if (err instanceof BudgetBackendError) {
      return {
        ok: false,
        code: "BUDGET_BACKEND_UNAVAILABLE",
        status: 503,
        requestId,
        message:
          "AI extraction budget guard is temporarily unavailable. Please use manual workload entry.",
      };
    }
    return {
      ok: false,
      code: "BUDGET_BACKEND_UNAVAILABLE",
      status: 503,
      requestId,
      message:
        "Unable to verify daily AI extraction budget. Please use manual workload entry.",
    };
  }

  if (!reservation.allowed) {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId,
      model: modelId,
      errorCategory: "daily_budget_cap_reached",
      errorCode: "DAILY_SPEND_LIMIT_REACHED",
      httpStatus: 429,
    });
    return {
      ok: false,
      code: "DAILY_SPEND_LIMIT_REACHED",
      status: 429,
      requestId,
      message: `Daily AI extraction budget ($${reservation.status.capUsd.toFixed(2)}/day) has been reached. Please enter your workload manually.`,
    };
  }

  let rawResponse;
  try {
    rawResponse = await generateWorkloadExtractionJson(
      requestParsed.data.description,
      {
        timeoutMs: options?.timeoutMs,
        generator: options?.generator,
      }
    );
  } catch (error) {
    const isUnbilledFailure =
      error instanceof GeminiClientError &&
      (error.code === "AI_NOT_CONFIGURED" ||
        error.code === "AI_AUTH_ERROR" ||
        error.code === "UNSUPPORTED_MODEL" ||
        error.code === "UPSTREAM_RATE_LIMIT" ||
        error.code === "UPSTREAM_BAD_REQUEST");

    const errorCode: ExtractionFailureCode =
      error instanceof GeminiClientError ? error.code : "UPSTREAM_ERROR";
    const errorCategory =
      error instanceof GeminiClientError
        ? error.diagnostics.category
        : "gemini_unexpected_error";
    const providerStatus =
      error instanceof GeminiClientError
        ? error.diagnostics.providerStatus
        : undefined;
    const providerCode =
      error instanceof GeminiClientError
        ? error.diagnostics.providerCode
        : undefined;
    const sanitizedDetail =
      error instanceof GeminiClientError
        ? error.diagnostics.sanitizedDetail
        : error instanceof Error
          ? sanitizeDiagnosticMessage(error.message)
          : undefined;
    const httpStatus =
      error instanceof GeminiClientError
        ? mapGeminiErrorCodeToHttpStatus(error.code)
        : 502;

    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId: reservation.requestId,
      model: modelId,
      errorCategory,
      errorCode,
      httpStatus,
      providerStatus,
      providerCode,
      sanitizedDetail,
    });

    try {
      await reconcileGeminiBudget({
        requestId: reservation.requestId,
        status: isUnbilledFailure ? "released" : "failed_conservatively_billed",
        actualCostUsd: isUnbilledFailure ? 0 : reservedCostUsd,
        inputTokens: null,
        outputTokens: null,
        now: options?.now,
        usageMetadata: {
          billingMode: isUnbilledFailure
            ? "released_unbilled_failure"
            : "failed_conservatively_billed",
          errorCode,
          errorCategory,
          ...(providerStatus !== undefined ? { providerStatus } : {}),
          ...(providerCode ? { providerCode } : {}),
        },
      });
    } catch {
      // Never mask the upstream Gemini failure reason if reconciliation throws
    }

    if (error instanceof GeminiClientError) {
      return {
        ok: false,
        code: error.code,
        status: httpStatus,
        requestId: reservation.requestId,
        message: error.message,
      };
    }

    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      status: 502,
      requestId: reservation.requestId,
      message:
        "AI extraction failed unexpectedly. Please enter your workload manually.",
    };
  }

  const hasExplicitUsageMetadata =
    rawResponse.usageMetadataPresent !== false &&
    (rawResponse.inputTokens > 0 || rawResponse.outputTokens > 0);

  const billedInputTokens = hasExplicitUsageMetadata
    ? rawResponse.inputTokens
    : FALLBACK_RECORDED_INPUT_TOKENS;
  const billedOutputTokens = hasExplicitUsageMetadata
    ? rawResponse.outputTokens
    : FALLBACK_RECORDED_OUTPUT_TOKENS;

  // Never silently record missing usage metadata as $0.00 cost
  const actualCallCostUsd = estimateGeminiCallCostUsd({
    modelId: rawResponse.model,
    inputTokens: billedInputTokens,
    outputTokens: billedOutputTokens,
  });

  const updatedBudget = await reconcileGeminiBudget({
    requestId: reservation.requestId,
    status: "reconciled",
    actualCostUsd: actualCallCostUsd,
    inputTokens: hasExplicitUsageMetadata ? rawResponse.inputTokens : null,
    outputTokens: hasExplicitUsageMetadata ? rawResponse.outputTokens : null,
    now: options?.now,
    usageMetadata: {
      billingMode: hasExplicitUsageMetadata
        ? "verified_usage_metadata"
        : "conservative_fallback_missing_usage",
      usageMetadataPresent: hasExplicitUsageMetadata,
      billedInputTokens,
      billedOutputTokens,
      ...(rawResponse.responseId ? { responseId: rawResponse.responseId } : {}),
      ...(rawResponse.finishReason
        ? { finishReason: rawResponse.finishReason }
        : {}),
    },
  });

  if (!rawResponse.text || rawResponse.text.trim().length === 0) {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId: reservation.requestId,
      model: rawResponse.model,
      errorCategory: rawResponse.blockReason
        ? "gemini_blocked_response"
        : "gemini_empty_response",
      errorCode: "INVALID_AI_OUTPUT",
      httpStatus: 502,
      responseId: rawResponse.responseId,
      finishReason: rawResponse.finishReason,
      blockReason: rawResponse.blockReason,
    });
    return {
      ok: false,
      code: "INVALID_AI_OUTPUT",
      status: 502,
      requestId: reservation.requestId,
      message: rawResponse.blockReason
        ? "The AI could not process that description due to response filtering. Please rephrase it or enter the workload manually."
        : "The AI returned an empty response. Please try again or enter the workload manually.",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawResponse.text);
  } catch {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId: reservation.requestId,
      model: rawResponse.model,
      errorCategory: "gemini_malformed_json",
      errorCode: "INVALID_AI_OUTPUT",
      httpStatus: 502,
      responseId: rawResponse.responseId,
      finishReason: rawResponse.finishReason,
      sanitizedDetail: `rawLength=${rawResponse.text.length}`,
    });
    return {
      ok: false,
      code: "INVALID_AI_OUTPUT",
      status: 502,
      requestId: reservation.requestId,
      message:
        "The AI returned malformed JSON. Please refine your description or enter the workload manually.",
    };
  }

  const validated = NaturalLanguageExtractionResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    logExtractionDiagnostic({
      event: "ai_extract_failed",
      requestId: reservation.requestId,
      model: rawResponse.model,
      errorCategory: "gemini_schema_validation_failed",
      errorCode: "INVALID_AI_OUTPUT",
      httpStatus: 502,
      responseId: rawResponse.responseId,
      finishReason: rawResponse.finishReason,
      issuePaths: validated.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".") || "_root"}: ${issue.code}`),
      sanitizedDetail: sanitizeDiagnosticMessage(
        validated.error.issues[0]?.message ?? "Schema validation failed."
      ),
    });
    return {
      ok: false,
      code: "INVALID_AI_OUTPUT",
      status: 502,
      requestId: reservation.requestId,
      message:
        "The AI extraction output did not pass schema validation. Please refine your description or enter the workload manually.",
    };
  }

  return {
    ok: true,
    data: validated.data,
    meta: {
      requestId: reservation.requestId,
      model: rawResponse.model,
      estimatedCallCostUsd: actualCallCostUsd,
      dailySpentUsd: updatedBudget.spentUsd,
      dailyCapUsd: updatedBudget.capUsd,
      remainingDailyBudgetUsd: updatedBudget.remainingUsd,
    },
  };
}
