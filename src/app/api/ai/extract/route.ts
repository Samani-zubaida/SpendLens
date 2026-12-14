import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  extractWorkloadsFromDescription,
  sanitizeDiagnosticMessage,
} from "@/lib/ai";
import {
  RateLimitBackendError,
  checkExtractRateLimit,
  type RateLimitCheckResult,
} from "@/lib/limits";

const MAX_EXTRACT_BODY_BYTES = 32 * 1024;

function getClientIdentifier(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "local-client";
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const contentLengthHeader = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(contentLengthHeader) &&
    contentLengthHeader > MAX_EXTRACT_BODY_BYTES
  ) {
    return NextResponse.json(
      {
        ok: false,
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds maximum allowed size.",
        requestId,
      },
      { status: 413, headers: { "X-Request-Id": requestId } }
    );
  }

  const clientKey = getClientIdentifier(request);
  let rateLimit: RateLimitCheckResult;
  try {
    rateLimit = await checkExtractRateLimit(clientKey);
  } catch (error) {
    console.error(
      "[SpendLens][ai-extract]",
      JSON.stringify({
        event: "ai_extract_rate_limit_backend_failed",
        requestId,
        errorCategory:
          error instanceof RateLimitBackendError
            ? "rate_limit_backend_error"
            : "rate_limit_unexpected_error",
        httpStatus: 503,
        sanitizedDetail:
          error instanceof Error
            ? sanitizeDiagnosticMessage(error.message)
            : undefined,
      })
    );
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMIT_BACKEND_UNAVAILABLE",
        message:
          "Rate limiting service is temporarily unavailable. Please use manual workload entry.",
        requestId,
      },
      { status: 503, headers: { "X-Request-Id": requestId } }
    );
  }

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: `Too many extraction requests. Please wait ${rateLimit.retryAfterSeconds}s or use manual workload entry.`,
        requestId,
      },
      {
        status: 429,
        headers: {
          "X-Request-Id": requestId,
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": rateLimit.resetAtIso,
        },
      }
    );
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_EXTRACT_BODY_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body exceeds maximum allowed size.",
          requestId,
        },
        { status: 413, headers: { "X-Request-Id": requestId } }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_REQUEST",
        message: "Request body must be valid JSON.",
        requestId,
      },
      { status: 400, headers: { "X-Request-Id": requestId } }
    );
  }

  const result = await extractWorkloadsFromDescription(body, { requestId });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: result.code,
        message: result.message,
        requestId: result.requestId ?? requestId,
        ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}),
      },
      {
        status: result.status,
        headers: {
          "X-Request-Id": result.requestId ?? requestId,
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
          "X-RateLimit-Reset": rateLimit.resetAtIso,
        },
      }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      data: result.data,
      meta: result.meta,
    },
    {
      status: 200,
      headers: {
        "X-Request-Id": result.meta.requestId,
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
        "X-RateLimit-Reset": rateLimit.resetAtIso,
      },
    }
  );
}
