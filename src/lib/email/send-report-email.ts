import { Resend } from "resend";
import { z } from "zod";
import { getResendServerConfig, type EmailConfigFailureCode } from "./config";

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
  | "RECIPIENT_RESTRICTED"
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
      isSandboxTestSender: boolean;
    }
  | {
      ok: false;
      status: "failed";
      code: EmailFailureCode;
      httpStatus: number;
      message: string;
      isSandboxTestSender?: boolean;
    };

export interface EmailSendTransport {
  send(payload: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{
    data: { id: string } | null;
    error: {
      name?: string;
      statusCode: number | null;
      message: string;
    } | null;
  }>;
}

let overrideTransportForTesting: EmailSendTransport | null = null;

export function setEmailTransportForTesting(
  transport: EmailSendTransport | null
): void {
  overrideTransportForTesting = transport;
}

function createSdkTransport(apiKey: string): EmailSendTransport {
  const resend = new Resend(apiKey);
  return {
    async send(payload) {
      const response = await resend.emails.send(payload);
      if (response.error) {
        return {
          data: null,
          error: {
            name: response.error.name,
            statusCode: response.error.statusCode,
            message: response.error.message,
          },
        };
      }
      return {
        data: response.data ? { id: response.data.id } : null,
        error: null,
      };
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
  isSandboxTestSender: boolean;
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

  const sandboxBannerText = input.isSandboxTestSender
    ? "Development/test mode: sent via Resend onboarding@resend.dev. Sending to arbitrary recipients requires a verified custom domain."
    : "";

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
    : `<p style="font-size:14px;color:#374151;">This is a test transactional email confirming that your SpendLens Resend server integration is active.</p>`;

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
      ${
        sandboxBannerText
          ? `<p style="margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">${escapeHtml(sandboxBannerText)}</p>`
          : ""
      }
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
          "This is a test transactional email confirming that your SpendLens Resend server integration is active.",
        ]),
    ...(input.reportUrl ? ["", `View Report: ${input.reportUrl}`] : []),
    ...(sandboxBannerText ? ["", sandboxBannerText] : []),
  ];

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}

export function classifyResendApiError(
  error: {
    name?: string;
    statusCode: number | null;
    message: string;
  },
  isSandboxTestSender: boolean
): {
  code: EmailFailureCode;
  httpStatus: number;
  message: string;
} {
  const lowerMsg = error.message.toLowerCase();
  const statusCode = error.statusCode;

  if (
    statusCode === 403 ||
    lowerMsg.includes("only send testing emails to your own email address") ||
    lowerMsg.includes("verify a domain") ||
    lowerMsg.includes("domain is not verified")
  ) {
    return {
      code: "RECIPIENT_RESTRICTED",
      httpStatus: 403,
      message: isSandboxTestSender
        ? "Resend blocked delivery because development mode (onboarding@resend.dev) can only send to the email address registered with your Resend account. Test with your Resend account email, or verify a custom domain in Resend and update RESEND_FROM_EMAIL to send to arbitrary users."
        : "Resend rejected the sender or recipient domain (403). Confirm your sending domain is verified in Resend before emailing arbitrary recipients.",
    };
  }

  if (
    statusCode === 401 ||
    lowerMsg.includes("api key") ||
    lowerMsg.includes("unauthorized")
  ) {
    return {
      code: "EMAIL_AUTH_FAILED",
      httpStatus: 502,
      message:
        "Resend authentication failed on the server. Check RESEND_API_KEY configuration.",
    };
  }

  if (statusCode === 429 || error.name === "rate_limit_exceeded") {
    return {
      code: "UPSTREAM_RATE_LIMIT",
      httpStatus: 429,
      message:
        "Resend rate limit reached. Wait a moment and try sending the email again.",
    };
  }

  if (
    statusCode === 400 ||
    statusCode === 422 ||
    error.name === "validation_error" ||
    error.name === "invalid_from_address"
  ) {
    return {
      code: "EMAIL_REJECTED",
      httpStatus: 422,
      message: `Resend rejected the email request: ${error.message}`,
    };
  }

  return {
    code: "EMAIL_DELIVERY_FAILED",
    httpStatus: 502,
    message:
      "Resend could not deliver the email right now. Your report data remains unaffected.",
  };
}

/**
 * Server-only transactional report email sender.
 * Never returns ok/sent when Resend returns an error or omits an email ID.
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

  const config = getResendServerConfig();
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
    isSandboxTestSender: config.isSandboxTestSender,
  });

  const transport =
    dependencies?.transport ??
    overrideTransportForTesting ??
    createSdkTransport(config.apiKey);

  try {
    const response = await transport.send({
      from: config.from,
      to: parsedInput.data.recipientEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });

    if (response.error) {
      const classified = classifyResendApiError(
        response.error,
        config.isSandboxTestSender
      );
      return {
        ok: false,
        status: "failed",
        code: classified.code,
        httpStatus: classified.httpStatus,
        message: classified.message,
        isSandboxTestSender: config.isSandboxTestSender,
      };
    }

    if (!response.data?.id) {
      return {
        ok: false,
        status: "failed",
        code: "EMAIL_DELIVERY_FAILED",
        httpStatus: 502,
        message:
          "Resend did not return an email delivery ID, so delivery could not be confirmed.",
        isSandboxTestSender: config.isSandboxTestSender,
      };
    }

    return {
      ok: true,
      status: "sent",
      messageId: response.data.id,
      from: config.from,
      recipientEmail: parsedInput.data.recipientEmail,
      isSandboxTestSender: config.isSandboxTestSender,
    };
  } catch {
    return {
      ok: false,
      status: "failed",
      code: "EMAIL_DELIVERY_FAILED",
      httpStatus: 502,
      message:
        "Network or service error while communicating with Resend. Email was not sent.",
      isSandboxTestSender: config.isSandboxTestSender,
    };
  }
}
