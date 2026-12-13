import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/email/test/route";
import {
  getResendServerConfig,
  parseConfiguredSenderAddress,
  persistReportAndDispatchEmail,
  sendReportEmail,
  setEmailTransportForTesting,
  type EmailSendTransport,
} from "@/lib/email";
import { resetRateLimiterForTesting } from "@/lib/limits";

const originalEnv = { ...process.env };

afterEach(async () => {
  setEmailTransportForTesting(null);
  await resetRateLimiterForTesting();
  process.env = { ...originalEnv };
});

describe("Resend development/test configuration and server-only safety", () => {
  it("parses SpendLens <onboarding@resend.dev> as sandbox test sender and switches cleanly to custom domain", () => {
    const sandbox = parseConfiguredSenderAddress(
      "SpendLens <onboarding@resend.dev>"
    );
    expect(sandbox).toEqual({
      from: "SpendLens <onboarding@resend.dev>",
      email: "onboarding@resend.dev",
      isSandboxTestSender: true,
    });

    const custom = parseConfiguredSenderAddress(
      "SpendLens by Meterline <reports@meterline.example>"
    );
    expect(custom).toEqual({
      from: "SpendLens by Meterline <reports@meterline.example>",
      email: "reports@meterline.example",
      isSandboxTestSender: false,
    });
  });

  it("never invents a fallback sender address when RESEND_FROM_EMAIL is missing", () => {
    process.env.RESEND_API_KEY = "re_test_dummy_key";
    delete process.env.RESEND_FROM_EMAIL;

    const cfg = getResendServerConfig();
    expect(cfg.ok).toBe(false);
    if (!cfg.ok) {
      expect(cfg.code).toBe("INVALID_SENDER_CONFIG");
      expect(cfg.message).toContain("RESEND_FROM_EMAIL");
    }
  });

  it("rejects browser execution if imported in a window context", async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {};
    try {
      expect(() => getResendServerConfig()).toThrow("browser/client");
      await expect(
        sendReportEmail({ recipientEmail: "owner@example.com" })
      ).rejects.toThrow("server");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it("sends successfully to the Resend-registered test email when Resend returns an email ID", async () => {
    process.env.RESEND_API_KEY = "re_test_dummy_key";
    process.env.RESEND_FROM_EMAIL = "SpendLens <onboarding@resend.dev>";

    const receivedPayloads: Array<{
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
    }> = [];

    const mockTransport: EmailSendTransport = {
      async send(payload) {
        receivedPayloads.push(payload);
        return { data: { id: "email_123456" }, error: null };
      },
    };

    const result = await sendReportEmail(
      {
        recipientEmail: "account-owner@example.com",
        recipientName: "Zubaida",
        summary: {
          calculationDate: "2026-12-13",
          workloadCount: 2,
          totalCurrentMonthlySpend: 1200,
          totalOptimizedMonthlySpend: 600,
          totalMonthlySavings: 600,
          totalAnnualSavings: 7200,
          savingsPercentage: 50,
          hasIncompletePricing: false,
          hasIncompleteCachingCalculations: false,
        },
      },
      { transport: mockTransport }
    );

    expect(result).toEqual({
      ok: true,
      status: "sent",
      messageId: "email_123456",
      from: "SpendLens <onboarding@resend.dev>",
      recipientEmail: "account-owner@example.com",
      isSandboxTestSender: true,
    });
    expect(receivedPayloads[0]?.from).toBe("SpendLens <onboarding@resend.dev>");
    expect(receivedPayloads[0]?.to).toBe("account-owner@example.com");
    expect(receivedPayloads[0]?.text).toContain(
      "requires a verified custom domain"
    );
  });

  it("handles Resend 403 recipient restriction in test mode and never reports sent", async () => {
    process.env.RESEND_API_KEY = "re_test_dummy_key";
    process.env.RESEND_FROM_EMAIL = "SpendLens <onboarding@resend.dev>";

    const mockTransport: EmailSendTransport = {
      async send() {
        return {
          data: null,
          error: {
            name: "validation_error",
            statusCode: 403,
            message:
              "You can only send testing emails to your own email address (owner@example.com). To send emails to other recipients, please verify a domain at resend.com/domains.",
          },
        };
      },
    };

    const result = await sendReportEmail(
      { recipientEmail: "other-user@example.com" },
      { transport: mockTransport }
    );

    expect(result.ok).toBe(false);
    expect(result.status).toBe("failed");
    if (!result.ok) {
      expect(result.code).toBe("RECIPIENT_RESTRICTED");
      expect(result.httpStatus).toBe(403);
      expect(result.message).toContain("onboarding@resend.dev");
      expect(result.message).toContain("verify a custom domain");
      expect(result.message).not.toContain("re_test_dummy_key");
    }
  });

  it("handles missing data.id or thrown transport error as failed without claiming success", async () => {
    process.env.RESEND_API_KEY = "re_test_dummy_key";
    process.env.RESEND_FROM_EMAIL = "SpendLens <onboarding@resend.dev>";

    const missingIdResult = await sendReportEmail(
      { recipientEmail: "owner@example.com" },
      {
        transport: {
          async send() {
            return { data: null, error: null };
          },
        },
      }
    );
    expect(missingIdResult.ok).toBe(false);
    expect(missingIdResult.status).toBe("failed");

    const thrownResult = await sendReportEmail(
      { recipientEmail: "owner@example.com" },
      {
        transport: {
          async send() {
            throw new Error("ECONNRESET");
          },
        },
      }
    );
    expect(thrownResult.ok).toBe(false);
    expect(thrownResult.status).toBe("failed");
  });

  it("preserves a successfully saved report even when Resend delivery fails or throws", async () => {
    let savedRecord: { id: string; publicId: string } | null = null;

    const outcome = await persistReportAndDispatchEmail({
      saveReport: async () => {
        savedRecord = { id: "rep_01", publicId: "pub_abc123" };
        return savedRecord;
      },
      emailInput: {
        recipientEmail: "external@example.com",
      },
      sendEmailFn: async () => ({
        ok: false,
        status: "failed",
        code: "RECIPIENT_RESTRICTED",
        httpStatus: 403,
        message: "Recipient restricted in onboarding@resend.dev mode.",
      }),
    });

    expect(outcome.reportSaved).toBe(true);
    expect(outcome.report).toEqual({ id: "rep_01", publicId: "pub_abc123" });
    expect(savedRecord).toEqual({ id: "rep_01", publicId: "pub_abc123" });
    expect(outcome.email.ok).toBe(false);
    expect(outcome.email.status).toBe("failed");

    const thrownOutcome = await persistReportAndDispatchEmail({
      saveReport: async () => ({ id: "rep_02" }),
      emailInput: { recipientEmail: "external@example.com" },
      sendEmailFn: async () => {
        throw new Error("Upstream failure");
      },
    });
    expect(thrownOutcome.reportSaved).toBe(true);
    expect(thrownOutcome.report).toEqual({ id: "rep_02" });
    expect(thrownOutcome.email.ok).toBe(false);
    expect(thrownOutcome.email.status).toBe("failed");
  });

  it("enforces server validation, Resend error status codes, and rate limits on POST /api/email/test", async () => {
    process.env.RESEND_API_KEY = "re_test_dummy_key";
    process.env.RESEND_FROM_EMAIL = "SpendLens <onboarding@resend.dev>";
    process.env.EMAIL_RATE_LIMIT_MAX = "2";
    process.env.EMAIL_RATE_LIMIT_WINDOW_MS = "60000";

    setEmailTransportForTesting({
      async send() {
        return {
          data: null,
          error: {
            name: "validation_error",
            statusCode: 403,
            message:
              "You can only send testing emails to your own email address.",
          },
        };
      },
    });

    const makeReq = (body: unknown) =>
      new NextRequest("http://localhost:3000/api/email/test", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.99",
        },
        body: JSON.stringify(body),
      });

    // 1st request: Resend 403 recipient restriction surfaced cleanly
    const res1 = await POST(
      makeReq({ recipientEmail: "someone-else@example.com" })
    );
    expect(res1.status).toBe(403);
    const json1 = (await res1.json()) as {
      ok: boolean;
      status: string;
      code: string;
      message: string;
    };
    expect(json1.ok).toBe(false);
    expect(json1.status).toBe("failed");
    expect(json1.code).toBe("RECIPIENT_RESTRICTED");

    // 2nd request: succeeds with Resend ID
    setEmailTransportForTesting({
      async send() {
        return { data: { id: "email_ok_2" }, error: null };
      },
    });
    const res2 = await POST(makeReq({ recipientEmail: "owner@example.com" }));
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as {
      ok: boolean;
      status: string;
      messageId: string;
    };
    expect(json2.ok).toBe(true);
    expect(json2.status).toBe("sent");
    expect(json2.messageId).toBe("email_ok_2");

    // 3rd request within window hits rate limit
    const res3 = await POST(makeReq({ recipientEmail: "owner@example.com" }));
    expect(res3.status).toBe(429);
  });
});
