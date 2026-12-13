import { z } from "zod";

const EmailAddressSchema = z.string().trim().email();

export const DEFAULT_EMAIL_FROM_NAME = "SpendLens";
export const GMAIL_SMTP_HOST = "smtp.gmail.com";
export const GMAIL_SMTP_PORT = 465;

export type EmailConfigFailureCode =
  | "EMAIL_NOT_CONFIGURED"
  | "INVALID_SENDER_CONFIG";

export type GmailServerConfigResult =
  | {
      ok: true;
      user: string;
      appPassword: string;
      fromName: string;
      from: string;
    }
  | {
      ok: false;
      code: EmailConfigFailureCode;
      message: string;
    };

function assertServerSideOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "SpendLens email configuration cannot be accessed in browser/client code."
    );
  }
}

/**
 * Sanitizes an optional sender display name against CRLF or angle-bracket
 * header injection, falling back to `SpendLens` when blank or omitted.
 */
export function sanitizeEmailFromName(rawName: string | undefined): string {
  if (!rawName) {
    return DEFAULT_EMAIL_FROM_NAME;
  }

  const cleaned = rawName
    .replace(/[\r\n<>"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned.length > 0 ? cleaned : DEFAULT_EMAIL_FROM_NAME;
}

/**
 * Formats `"Display Name <user@gmail.com>"` using the authenticated `GMAIL_USER`.
 */
export function formatAuthenticatedSender(
  gmailUser: string,
  fromName: string = DEFAULT_EMAIL_FROM_NAME
): string {
  const safeName = sanitizeEmailFromName(fromName);
  return `${safeName} <${gmailUser.trim()}>`;
}

/**
 * Reads `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and optional `EMAIL_FROM_NAME`
 * strictly on the server. Never accepts client-supplied sender addresses and
 * never exposes credentials.
 */
export function getGmailServerConfig(): GmailServerConfigResult {
  assertServerSideOnly();

  const rawUser = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.trim();

  if (!rawUser || !appPassword) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      message:
        "Email delivery is unavailable because GMAIL_USER or GMAIL_APP_PASSWORD is not configured on the server.",
    };
  }

  const parsedUser = EmailAddressSchema.safeParse(rawUser);
  if (!parsedUser.success) {
    return {
      ok: false,
      code: "INVALID_SENDER_CONFIG",
      message:
        "GMAIL_USER is not a valid email address. Configure GMAIL_USER with your Gmail address on the server.",
    };
  }

  const fromName = sanitizeEmailFromName(process.env.EMAIL_FROM_NAME);
  const user = parsedUser.data;

  return {
    ok: true,
    user,
    appPassword,
    fromName,
    from: formatAuthenticatedSender(user, fromName),
  };
}

/**
 * Returns non-secret configuration readiness for server diagnostics.
 */
export function getPublicEmailConfigStatus(): {
  configured: boolean;
  provider: "gmail_smtp";
} {
  assertServerSideOnly();
  const cfg = getGmailServerConfig();
  return {
    configured: cfg.ok,
    provider: "gmail_smtp",
  };
}
