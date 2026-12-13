import nodemailer from "nodemailer";
import { z } from "zod";
import {
  GMAIL_SMTP_HOST,
  GMAIL_SMTP_PORT,
  getGmailServerConfig,
  type EmailConfigFailureCode,
} from "./config";

export const EmailReportSummarySnapshotSchema = z.object({
  calculationDate: z.string().trim().min(1),
  workloadCount: z.number().int().min(1),
  totalCurrentMonthlySpend: z.number().nonnegative(),
  totalOptimizedMonthlySpend: z.number().nonnegative(),
  totalMonthlySavings: z.number().nonnegative(),
  totalAnnualSavings: z.number().nonnegative(),
  savingsPercentage: z.number().min(0).max(100),
  hasIncompletePricing: z.boolean().default(false),
  hasIncompleteCachingCalculations: z.boolean().default(false),
});

export type EmailReportSummarySnapshot = z.infer<
  typeof EmailReportSummarySnapshotSchema
>;

export const SendReportEmailInputSchema = z.object({
  recipientEmail: z
    .string({
      error: "Recipient email address is required.",
    })
    .trim()
    .email("Enter a valid email address."),
  recipientName: z.string().trim().min(1).max(120).optional(),
  reportUrl: z.string().trim().url().optional(),
  summary: EmailReportSummarySnapshotSchema.optional(),
});

export type SendReportEmailInput = z.input<typeof SendReportEmailInputSchema>;

export type EmailFailureCode =
  | EmailConfigFailureCode
  | "INVALID_REQUEST"
  | "EMAIL_AUTH_FAILED"
  | "UPSTREAM_RATE_LIMIT"
  | "EMAIL_REJECTED"
  | "EMAIL_DELIVERY_FAILED";

export type SendReportEmailResult =
  | {
      ok: true;
      status: "sent";
      messageId: string;
      from: string;
      recipientEmail: string;
    }
  | {
      ok: false;
      status: "failed";
      code: EmailFailureCode;
      httpStatus: number;
      message: string;
    };

export interface SmtpSendPayload {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SmtpSendResponse {
  messageId?: string;
  rejected?: Array<string | { address?: string }>;
}

export interface EmailSendTransport {
  send(payload: SmtpSendPayload): Promise<SmtpSendResponse>;
}

let overrideTransportForTesting: EmailSendTransport | null = null;

export function setEmailTransportForTesting(
  transport: EmailSendTransport | null
): void {
  overrideTransportForTesting = transport;
}

/**
 * Creates a short-lived, non-pooled Nodemailer SMTP transport over TLS (port 465)
 * for Vercel serverless execution. Closes the socket immediately after sending.
 */
function createGmailSmtpTransport(params: {
  user: string;
  appPassword: string;
}): EmailSendTransport {
  return {
    async send(payload) {
      const transporter = nodemailer.createTransport({
        host: GMAIL_SMTP_HOST,
        port: GMAIL_SMTP_PORT,
        secure: true,
        pool: false,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        auth: {
          user: params.user,
          pass: params.appPassword,
        },
      });

      try {
        const info = await transporter.sendMail({
          from: payload.from,
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
        });

        return {
          messageId: info.messageId,
          rejected: info.rejected,
        };
      } finally {
        transporter.close();
      }
    },
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatUsdForEmail(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2,
    maximumFractionDigits: Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2,
  }).format(amount);
}

export function buildReportEmailContent(input: {
  recipientName?: string;
  reportUrl?: string;
  summary?: EmailReportSummarySnapshot;
}): {
  subject: string;
  html: string;
  text: string;
} {
  const greeting = input.recipientName
    ? `Hi ${input.recipientName},`
    : "Hello,";

  const subject = input.summary
    ? `SpendLens Cost Intelligence Report — Est. ${formatUsdForEmail(input.summary.totalMonthlySavings)}/mo Savings`
    : "SpendLens Cost Intelligence — Test Report Email";

  const summaryHtml = input.summary
    ? `
      <table style="border-collapse:collapse;width:100%;max-width:520px;margin:16px 0;font-size:14px;">
        <tbody>
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#4b5563;">Workloads Analyzed</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${input.summary.workloadCount}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#4b5563;">Current Monthly Spend</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${escapeHtml(formatUsdForEmail(input.summary.totalCurrentMonthlySpend))}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#4b5563;">Optimized Monthly Spend</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${escapeHtml(formatUsdForEmail(input.summary.totalOptimizedMonthlySpend))}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#4b5563;">Estimated Monthly Savings</td>
            <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#047857;">${escapeHtml(formatUsdForEmail(input.summary.totalMonthlySavings))} (${input.summary.savingsPercentage.toFixed(1)}%)</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#4b5563;">Estimated Annual Savings</td>
            <td style="padding:8px 0;text-align:right;font-weight:700;">${escapeHtml(formatUsdForEmail(input.summary.totalAnnualSavings))}</td>
          </tr>
        </tbody>
      </table>
      ${
        input.summary.hasIncompletePricing ||
        input.summary.hasIncompleteCachingCalculations
          ? `<p style="font-size:12px;color:#92400e;background:#fef3c7;padding:10px 12px;border-radius:6px;">Note: This snapshot includes unresolved pricing or incomplete caching inputs; figures reflect confirmed components only.</p>`
          : ""
      }
      <p style="font-size:12px;color:#6b7280;">Pricing reference date: ${escapeHtml(input.summary.calculationDate)}</p>
    `
    : `<p style="font-size:14px;color:#374151;">This is a test transactional email confirming that your SpendLens Gmail SMTP integration is active.</p>`;

  const reportLinkHtml = input.reportUrl
    ? `<p style="margin:20px 0;"><a href="${escapeHtml(input.reportUrl)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600;">View Full SpendLens Report</a></p>`
    : "";

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.5;color:#111827;max-width:600px;margin:0 auto;padding:24px;">
      <p style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;margin:0 0 8px;">SpendLens by Meterline</p>
      <h1 style="font-size:20px;margin:0 0 16px;">LLM Cost Intelligence Report</h1>
      <p style="font-size:14px;color:#111827;">${escapeHtml(greeting)}</p>
      ${summaryHtml}
      ${reportLinkHtml}
      <p style="margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">Estimates are computed deterministically from supplied workload parameters and verified model pricing.</p>
    </div>
  `.trim();

  const textLines = [
    "SpendLens by Meterline — LLM Cost Intelligence Report",
    "",
    greeting,
    "",
    ...(input.summary
      ? [
          `Workloads Analyzed: ${input.summary.workloadCount}`,
          `Current Monthly Spend: ${formatUsdForEmail(input.summary.totalCurrentMonthlySpend)}`,
          `Optimized Monthly Spend: ${formatUsdForEmail(input.summary.totalOptimizedMonthlySpend)}`,
          `Estimated Monthly Savings: ${formatUsdForEmail(input.summary.totalMonthlySavings)} (${input.summary.savingsPercentage.toFixed(1)}%)`,
          `Estimated Annual Savings: ${formatUsdForEmail(input.summary.totalAnnualSavings)}`,
          `Pricing Reference Date: ${input.summary.calculationDate}`,
        ]
      : [
          "This is a test transactional email confirming that your SpendLens Gmail SMTP integration is active.",
        ]),
    ...(input.reportUrl ? ["", `View Report: ${input.reportUrl}`] : []),
    "",
    "Estimates are computed deterministically from supplied workload parameters and verified model pricing.",
  ];

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}

export function classifySmtpError(error: unknown): {
  code: EmailFailureCode;
  httpStatus: number;
  message: string;
} {
  const errObj =
    typeof error === "object" && error !== null
      ? (error as {
          code?: string;
          responseCode?: number;
          message?: string;
        })
      : null;

  const errCode = (errObj?.code ?? "").toUpperCase();
  const responseCode =
    typeof errObj?.responseCode === "number" ? errObj.responseCode : null;
  const lowerMsg = (errObj?.message ?? "").toLowerCase();

  if (
    errCode === "EAUTH" ||
    responseCode === 535 ||
    responseCode === 534 ||
    lowerMsg.includes("invalid login") ||
    lowerMsg.includes("username and password not accepted") ||
    lowerMsg.includes("application-specific password required")
  ) {
    return {
      code: "EMAIL_AUTH_FAILED",
      httpStatus: 502,
      message:
        "Gmail SMTP authentication failed on the server. Verify GMAIL_USER and GMAIL_APP_PASSWORD configuration.",
    };
  }

  if (
    responseCode === 421 ||
    responseCode === 454 ||
    lowerMsg.includes("daily user sending limit") ||
    lowerMsg.includes("too many login attempts") ||
    lowerMsg.includes("try again later")
  ) {
    return {
      code: "UPSTREAM_RATE_LIMIT",
      httpStatus: 429,
      message:
        "Gmail SMTP sending limit reached temporarily. Wait a moment before retrying.",
    };
  }

  if (
    errCode === "EENVELOPE" ||
    errCode === "ERECIPIENT" ||
    responseCode === 550 ||
    responseCode === 553 ||
    responseCode === 501 ||
    lowerMsg.includes("no recipients defined") ||
    lowerMsg.includes("recipient address rejected") ||
    lowerMsg.includes("invalid recipient")
  ) {
    return {
      code: "EMAIL_REJECTED",
      httpStatus: 422,
      message:
        "Gmail SMTP rejected the recipient email address. Confirm the address is valid and deliverable.",
    };
  }

  return {
    code: "EMAIL_DELIVERY_FAILED",
    httpStatus: 502,
    message:
      "Gmail SMTP could not deliver the email right now. Your report data remains unaffected.",
  };
}

/**
 * Server-only transactional report email sender powered by Gmail SMTP + Nodemailer.
 * Always sends from the authenticated `GMAIL_USER` and never leaks SMTP credentials.
 */
export async function sendReportEmail(
  rawInput: unknown,
  dependencies?: {
    transport?: EmailSendTransport;
  }
): Promise<SendReportEmailResult> {
  if (typeof window !== "undefined") {
    throw new Error("sendReportEmail must only run on the server.");
  }

  const parsedInput = SendReportEmailInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return {
      ok: false,
      status: "failed",
      code: "INVALID_REQUEST",
      httpStatus: 400,
      message:
        parsedInput.error.issues[0]?.message ??
        "Invalid email request parameters.",
    };
  }

  const config = getGmailServerConfig();
  if (!config.ok) {
    return {
      ok: false,
      status: "failed",
      code: config.code,
      httpStatus: 503,
      message: config.message,
    };
  }

  const content = buildReportEmailContent({
    recipientName: parsedInput.data.recipientName,
    reportUrl: parsedInput.data.reportUrl,
    summary: parsedInput.data.summary,
  });

  const transport =
    dependencies?.transport ??
    overrideTransportForTesting ??
    createGmailSmtpTransport({
      user: config.user,
      appPassword: config.appPassword,
    });

  try {
    const response = await transport.send({
      from: config.from,
      to: parsedInput.data.recipientEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });

    if (response.rejected && response.rejected.length > 0) {
      return {
        ok: false,
        status: "failed",
        code: "EMAIL_REJECTED",
        httpStatus: 422,
        message:
          "Gmail SMTP rejected the recipient email address. Confirm the address is valid and deliverable.",
      };
    }

    const messageId = response.messageId?.trim();
    if (!messageId) {
      return {
        ok: false,
        status: "failed",
        code: "EMAIL_DELIVERY_FAILED",
        httpStatus: 502,
        message:
          "Gmail SMTP did not return a message delivery ID, so delivery could not be confirmed.",
      };
    }

    return {
      ok: true,
      status: "sent",
      messageId,
      from: config.from,
      recipientEmail: parsedInput.data.recipientEmail,
    };
  } catch (err) {
    const classified = classifySmtpError(err);
    return {
      ok: false,
      status: "failed",
      code: classified.code,
      httpStatus: classified.httpStatus,
      message: classified.message,
    };
  }
}
