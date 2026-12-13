import { NextRequest, NextResponse } from "next/server";
import { sendReportEmail } from "@/lib/email";
import {
  RateLimitBackendError,
  checkEmailRateLimit,
  type RateLimitCheckResult,
} from "@/lib/limits";

const MAX_EMAIL_BODY_BYTES = 24 * 1024;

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
    contentLengthHeader > MAX_EMAIL_BODY_BYTES
  ) {
    return NextResponse.json(
      {
        ok: false,
        status: "failed",
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds maximum allowed size.",
      },
      { status: 413 }
    );
  }

  const clientKey = getClientIdentifier(request);
  let rateLimit: RateLimitCheckResult;
  try {
    rateLimit = await checkEmailRateLimit(clientKey);
  } catch (error) {
    const message =
      error instanceof RateLimitBackendError
        ? error.message
        : "Rate limiting service is temporarily unavailable.";
    return NextResponse.json(
      {
        ok: false,
        status: "failed",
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
        status: "failed",
        code: "RATE_LIMITED",
        message: `Too many email test requests. Please wait ${rateLimit.retryAfterSeconds}s before retrying.`,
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
    if (Buffer.byteLength(rawText, "utf8") > MAX_EMAIL_BODY_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          status: "failed",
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
        status: "failed",
        code: "INVALID_REQUEST",
        message: "Request body must be valid JSON.",
      },
      { status: 400 }
    );
  }

  const result = await sendReportEmail(body);

  const rateLimitHeaders = {
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "X-RateLimit-Reset": rateLimit.resetAtIso,
  };

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        status: "failed",
        code: result.code,
        message: result.message,
        ...(result.isSandboxTestSender !== undefined
          ? { isSandboxTestSender: result.isSandboxTestSender }
          : {}),
      },
      {
        status: result.httpStatus,
        headers: rateLimitHeaders,
      }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      status: "sent",
      messageId: result.messageId,
      recipientEmail: result.recipientEmail,
      isSandboxTestSender: result.isSandboxTestSender,
    },
    {
      status: 200,
      headers: rateLimitHeaders,
    }
  );
}
