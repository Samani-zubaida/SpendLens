import { NextRequest, NextResponse } from "next/server";
import {
  RateLimitBackendError,
  checkReportRateLimit,
  type RateLimitCheckResult,
} from "@/lib/limits";
import { saveAndEmailReport } from "@/lib/reports";

const MAX_REPORT_BODY_BYTES = 128 * 1024;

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
  const contentLengthHeader = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(contentLengthHeader) &&
    contentLengthHeader > MAX_REPORT_BODY_BYTES
  ) {
    return NextResponse.json(
      {
        ok: false,
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds maximum allowed size.",
      },
      { status: 413 }
    );
  }

  const clientKey = getClientIdentifier(request);
  let rateLimit: RateLimitCheckResult;
  try {
    rateLimit = await checkReportRateLimit(clientKey);
  } catch (error) {
    const message =
      error instanceof RateLimitBackendError
        ? error.message
        : "Rate limiting service is temporarily unavailable.";
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMIT_BACKEND_UNAVAILABLE",
        message,
      },
      { status: 503 }
    );
  }

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: `Too many report save requests. Please wait ${rateLimit.retryAfterSeconds}s and try again.`,
      },
      {
        status: 429,
        headers: {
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
    if (Buffer.byteLength(rawText, "utf8") > MAX_REPORT_BODY_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          message: "Request body exceeds maximum allowed size.",
        },
        { status: 413 }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_REQUEST",
        message: "Request body must be valid JSON.",
      },
      { status: 400 }
    );
  }

  const outcome = await saveAndEmailReport(body);

  const rateLimitHeaders = {
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "X-RateLimit-Reset": rateLimit.resetAtIso,
  };

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: outcome.code,
        message: outcome.message,
        ...(outcome.fieldErrors ? { fieldErrors: outcome.fieldErrors } : {}),
      },
      {
        status: outcome.httpStatus,
        headers: rateLimitHeaders,
      }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      deduplicated: outcome.deduplicated,
      reportSaved: outcome.reportSaved,
      leadSaved: outcome.leadSaved,
      report: outcome.report,
      email: outcome.email,
    },
    {
      status: outcome.httpStatus,
      headers: rateLimitHeaders,
    }
  );
}
