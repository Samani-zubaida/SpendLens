import { NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/email/test/route";
import {
  DEFAULT_EMAIL_FROM_NAME,
  GMAIL_SMTP_HOST,
  GMAIL_SMTP_PORT,
  getGmailServerConfig,
  getPublicEmailConfigStatus,
  persistReportAndDispatchEmail,
  sanitizeEmailFromName,
  sendReportEmail,
  setEmailTransportForTesting,
  type EmailSendTransport,
} from "@/lib/email";
import { resetRateLimiterForTesting } from "@/lib/limits";

const originalEnv = { ...process.env };

afterEach(async () => {
  setEmailTransportForTesting(null);
  vi.restoreAllMocks();
  await resetRateLimiterForTesting();
  process.env = { ...originalEnv };
});

describe("Gmail SMTP / Nodemailer server email integration", () => {
  it("reads GMAIL_USER, GMAIL_APP_PASSWORD, and optional EMAIL_FROM_NAME strictly server-side", () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password-secret";
    delete process.env.EMAIL_FROM_NAME;

    const defaultCfg = getGmailServerConfig();
    expect(defaultCfg.ok).toBe(true);
    if (defaultCfg.ok) {
      expect(defaultCfg.fromName).toBe(DEFAULT_EMAIL_FROM_NAME);
      expect(defaultCfg.from).toBe("SpendLens <spendlens-sender@gmail.com>");
    }

    process.env.EMAIL_FROM_NAME = "SpendLens\r\n<Meterline>";
    expect(sanitizeEmailFromName(process.env.EMAIL_FROM_NAME)).toBe(
      "SpendLens Meterline"
    );

    const customCfg = getGmailServerConfig();
    expect(customCfg.ok).toBe(true);
    if (customCfg.ok) {
      expect(customCfg.from).toBe(
        "SpendLens Meterline <spendlens-sender@gmail.com>"
      );
    }

    expect(getPublicEmailConfigStatus()).toEqual({
      configured: true,
      provider: "gmail_smtp",
    });

    delete process.env.GMAIL_APP_PASSWORD;
    const missingCfg = getGmailServerConfig();
    expect(missingCfg.ok).toBe(false);
    if (!missingCfg.ok) {
      expect(missingCfg.code).toBe("EMAIL_NOT_CONFIGURED");
    }
  });

  it("blocks browser execution if email helpers are invoked inside a window context", async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {};
    try {
      expect(() => getGmailServerConfig()).toThrow("browser/client");
      await expect(
        sendReportEmail({ recipientEmail: "recipient@example.com" })
      ).rejects.toThrow("server");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it("configures short-lived TLS SMTP transport (port 465, pool: false) and ignores arbitrary client sender addresses", async () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "super-secret-app-password";
    process.env.EMAIL_FROM_NAME = "SpendLens";

    const closeSpy = vi.fn();
    const sendMailSpy = vi.fn(async (mailOptions: Record<string, unknown>) => {
      expect(mailOptions.from).toBe("SpendLens <spendlens-sender@gmail.com>");
      expect(mailOptions.to).toBe("any-recipient@external-domain.org");
      expect(mailOptions.html).toContain(
        "https://spendlens.meterline.dev/report/AbCdEf123456_xyz"
      );
      expect(mailOptions.text).toContain(
        "https://spendlens.meterline.dev/report/AbCdEf123456_xyz"
      );
      return {
        messageId: "<msg-123@smtp.gmail.com>",
        rejected: [],
      };
    });

    const createTransportSpy = vi
      .spyOn(nodemailer, "createTransport")
      .mockReturnValue({
        sendMail: sendMailSpy,
        close: closeSpy,
      } as unknown as ReturnType<typeof nodemailer.createTransport>);

    const result = await sendReportEmail({
      recipientEmail: "any-recipient@external-domain.org",
      recipientName: "Jordan",
      // Malicious attempt to spoof sender must be ignored
      from: "attacker@spoofed.example",
      reportUrl: "https://spendlens.meterline.dev/report/AbCdEf123456_xyz",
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
    });

    expect(createTransportSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        host: GMAIL_SMTP_HOST,
        port: GMAIL_SMTP_PORT,
        secure: true,
        pool: false,
        auth: {
          user: "spendlens-sender@gmail.com",
          pass: "super-secret-app-password",
        },
      })
    );
    expect(sendMailSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: true,
      status: "sent",
      messageId: "<msg-123@smtp.gmail.com>",
      from: "SpendLens <spendlens-sender@gmail.com>",
      recipientEmail: "any-recipient@external-domain.org",
    });
  });

  it("handles Gmail SMTP authentication failures (EAUTH/535) without leaking credentials", async () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "secret-password-never-leak";

    const mockTransport: EmailSendTransport = {
      async send() {
        const err = new Error(
          "535-5.7.8 Username and Password not accepted for secret-password-never-leak"
        ) as Error & { code: string; responseCode: number };
        err.code = "EAUTH";
        err.responseCode = 535;
        throw err;
      },
    };

    const result = await sendReportEmail(
      { recipientEmail: "recipient@company.com" },
      { transport: mockTransport }
    );

    expect(result.ok).toBe(false);
    expect(result.status).toBe("failed");
    if (!result.ok) {
      expect(result.code).toBe("EMAIL_AUTH_FAILED");
      expect(result.httpStatus).toBe(502);
      expect(result.message).not.toContain("secret-password-never-leak");
      expect(result.message).not.toContain("spendlens-sender@gmail.com");
    }
  });

  it("rejects invalid recipient addresses cleanly and maps SMTP recipient rejections", async () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password";

    // 1. Zod validation rejects invalid email syntax before SMTP is ever opened
    let smtpCalled = false;
    const badSyntax = await sendReportEmail(
      { recipientEmail: "not-a-valid-email" },
      {
        transport: {
          async send() {
            smtpCalled = true;
            return { messageId: "never" };
          },
        },
      }
    );
    expect(smtpCalled).toBe(false);
    expect(badSyntax.ok).toBe(false);
    if (!badSyntax.ok) {
      expect(badSyntax.code).toBe("INVALID_REQUEST");
      expect(badSyntax.httpStatus).toBe(400);
    }

    // 2. Non-empty rejected array from Nodemailer fails delivery cleanly
    const rejectedResp = await sendReportEmail(
      { recipientEmail: "bounce@invalid-domain.example" },
      {
        transport: {
          async send() {
            return {
              messageId: "<ignored>",
              rejected: ["bounce@invalid-domain.example"],
            };
          },
        },
      }
    );
    expect(rejectedResp.ok).toBe(false);
    if (!rejectedResp.ok) {
      expect(rejectedResp.code).toBe("EMAIL_REJECTED");
      expect(rejectedResp.httpStatus).toBe(422);
    }

    // 3. SMTP 550 envelope rejection error
    const smtp550 = await sendReportEmail(
      { recipientEmail: "bounce@invalid-domain.example" },
      {
        transport: {
          async send() {
            const err = new Error("550 Recipient address rejected") as Error & {
              code: string;
              responseCode: number;
            };
            err.code = "EENVELOPE";
            err.responseCode = 550;
            throw err;
          },
        },
      }
    );
    expect(smtp550.ok).toBe(false);
    if (!smtp550.ok) {
      expect(smtp550.code).toBe("EMAIL_REJECTED");
      expect(smtp550.httpStatus).toBe(422);
    }
  });

  it("maps SMTP timeouts and missing message IDs as failed without throwing", async () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password";

    const missingId = await sendReportEmail(
      { recipientEmail: "user@example.com" },
      {
        transport: {
          async send() {
            return { messageId: "", rejected: [] };
          },
        },
      }
    );
    expect(missingId.ok).toBe(false);
    expect(missingId.status).toBe("failed");

    const timeoutErr = await sendReportEmail(
      { recipientEmail: "user@example.com" },
      {
        transport: {
          async send() {
            const err = new Error("Connection timeout") as Error & {
              code: string;
            };
            err.code = "ETIMEDOUT";
            throw err;
          },
        },
      }
    );
    expect(timeoutErr.ok).toBe(false);
    if (!timeoutErr.ok) {
      expect(timeoutErr.code).toBe("EMAIL_DELIVERY_FAILED");
      expect(timeoutErr.httpStatus).toBe(502);
    }
  });

  it("keeps saved report intact when Gmail SMTP delivery fails or throws", async () => {
    let savedRecord: { id: string; publicId: string } | null = null;

    const failedOutcome = await persistReportAndDispatchEmail({
      saveReport: async () => {
        savedRecord = { id: "rep_gmail_01", publicId: "pub_gmail_123" };
        return savedRecord;
      },
      emailInput: { recipientEmail: "user@example.com" },
      sendEmailFn: async () => ({
        ok: false,
        status: "failed",
        code: "EMAIL_AUTH_FAILED",
        httpStatus: 502,
        message: "Gmail SMTP auth failed.",
      }),
    });

    expect(failedOutcome.reportSaved).toBe(true);
    expect(failedOutcome.report).toEqual({
      id: "rep_gmail_01",
      publicId: "pub_gmail_123",
    });
    expect(failedOutcome.email.ok).toBe(false);
    expect(failedOutcome.email.status).toBe("failed");

    const thrownOutcome = await persistReportAndDispatchEmail({
      saveReport: async () => ({ id: "rep_gmail_02" }),
      emailInput: { recipientEmail: "user@example.com" },
      sendEmailFn: async () => {
        throw new Error("Socket closed");
      },
    });
    expect(thrownOutcome.reportSaved).toBe(true);
    expect(thrownOutcome.email.ok).toBe(false);
  });

  it("enforces validation, SMTP error mapping, and rate limiting on POST /api/email/test", async () => {
    process.env.GMAIL_USER = "spendlens-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password";
    process.env.EMAIL_RATE_LIMIT_MAX = "2";
    process.env.EMAIL_RATE_LIMIT_WINDOW_MS = "60000";

    setEmailTransportForTesting({
      async send() {
        const err = new Error("535 invalid login") as Error & {
          code: string;
          responseCode: number;
        };
        err.code = "EAUTH";
        err.responseCode = 535;
        throw err;
      },
    });

    const makeReq = (body: unknown) =>
      new NextRequest("http://localhost:3000/api/email/test", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.105",
        },
        body: JSON.stringify(body),
      });

    // 1st request: SMTP auth error returns 502 with failed status
    const res1 = await POST(makeReq({ recipientEmail: "user@example.com" }));
    expect(res1.status).toBe(502);
    const json1 = (await res1.json()) as {
      ok: boolean;
      status: string;
      code: string;
    };
    expect(json1.ok).toBe(false);
    expect(json1.status).toBe("failed");
    expect(json1.code).toBe("EMAIL_AUTH_FAILED");

    // 2nd request: succeeds
    setEmailTransportForTesting({
      async send() {
        return { messageId: "<smtp-ok-2@gmail.com>", rejected: [] };
      },
    });
    const res2 = await POST(makeReq({ recipientEmail: "any-user@company.org" }));
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as {
      ok: boolean;
      status: string;
      messageId: string;
    };
    expect(json2.ok).toBe(true);
    expect(json2.status).toBe("sent");
    expect(json2.messageId).toBe("<smtp-ok-2@gmail.com>");

    // 3rd request within window hits rate limit
    const res3 = await POST(makeReq({ recipientEmail: "any-user@company.org" }));
    expect(res3.status).toBe(429);
  });
});
