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
  type GeminiContentGenerator,
} from "./gemini";

export type ExtractionFailureCode =
  | "INVALID_REQUEST"
  | "AI_NOT_CONFIGURED"
  | "DAILY_SPEND_LIMIT_REACHED"
  | "BUDGET_BACKEND_UNAVAILABLE"
  | "TIMEOUT"
  | "UPSTREAM_RATE_LIMIT"
  | "UPSTREAM_ERROR"
  | "INVALID_AI_OUTPUT";

export type ExtractWorkloadResponse =
  | {
      ok: true;
      data: NaturalLanguageExtractionResult;
      meta: {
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
      fieldErrors?: Partial<Record<string, string>>;
    };

// Conservative pre-flight reservation & fallback token counts when usageMetadata
// is absent from an upstream response so the $5/day cap cannot be exceeded.
const PREFLIGHT_RESERVED_INPUT_TOKENS = 2_000;
const PREFLIGHT_RESERVED_OUTPUT_TOKENS = 1_500;
const FALLBACK_RECORDED_INPUT_TOKENS = 1_500;
const FALLBACK_RECORDED_OUTPUT_TOKENS = 1_000;

export async function extractWorkloadsFromDescription(
  rawBody: unknown,
  options?: {
    now?: Date;
    timeoutMs?: number;
    generator?: GeminiContentGenerator;
    bypassConfigCheck?: boolean;
  }
): Promise<ExtractWorkloadResponse> {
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
      message:
        requestParsed.error.issues[0]?.message ??
        "Invalid workload description.",
      fieldErrors,
    };
  }

  if (
    !options?.bypassConfigCheck &&
    !options?.generator &&
    !isGeminiConfigured()
  ) {
    return {
      ok: false,
      code: "AI_NOT_CONFIGURED",
      status: 503,
      message:
        "Natural-language AI extraction is unavailable because GEMINI_API_KEY is not configured. Please use manual workload entry.",
    };
  }

  const modelId = getConfiguredGeminiModel();
  const reservedCostUsd = estimateGeminiCallCostUsd({
    modelId,
    inputTokens: PREFLIGHT_RESERVED_INPUT_TOKENS,
    outputTokens: PREFLIGHT_RESERVED_OUTPUT_TOKENS,
  });

  let reservation;
  try {
    reservation = await reserveGeminiBudget({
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
    if (err instanceof BudgetBackendError) {
      return {
        ok: false,
        code: "BUDGET_BACKEND_UNAVAILABLE",
        status: 503,
        message:
          "AI extraction budget guard is temporarily unavailable. Please use manual workload entry.",
      };
    }
    return {
      ok: false,
      code: "BUDGET_BACKEND_UNAVAILABLE",
      status: 503,
      message:
        "Unable to verify daily AI extraction budget. Please use manual workload entry.",
    };
  }

  if (!reservation.allowed) {
    return {
      ok: false,
      code: "DAILY_SPEND_LIMIT_REACHED",
      status: 429,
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
        error.code === "UPSTREAM_RATE_LIMIT");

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
          errorCode:
            error instanceof GeminiClientError ? error.code : "UNEXPECTED_ERROR",
        },
      });
    } catch {
      // Never mask the upstream Gemini failure reason if reconciliation throws
    }

    if (error instanceof GeminiClientError) {
      const status =
        error.code === "AI_NOT_CONFIGURED"
          ? 503
          : error.code === "TIMEOUT"
            ? 504
            : error.code === "UPSTREAM_RATE_LIMIT"
              ? 503
              : 502;
      return {
        ok: false,
        code: error.code,
        status,
        message: error.message,
      };
    }

    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      status: 502,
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
    },
  });

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawResponse.text);
  } catch {
    return {
      ok: false,
      code: "INVALID_AI_OUTPUT",
      status: 502,
      message:
        "The AI returned malformed JSON. Please refine your description or enter the workload manually.",
    };
  }

  const validated = NaturalLanguageExtractionResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      code: "INVALID_AI_OUTPUT",
      status: 502,
      message:
        "The AI extraction output did not pass schema validation. Please refine your description or enter the workload manually.",
    };
  }

  return {
    ok: true,
    data: validated.data,
    meta: {
      model: rawResponse.model,
      estimatedCallCostUsd: actualCallCostUsd,
      dailySpentUsd: updatedBudget.spentUsd,
      dailyCapUsd: updatedBudget.capUsd,
      remainingDailyBudgetUsd: updatedBudget.remainingUsd,
    },
  };
}
