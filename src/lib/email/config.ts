import { z } from "zod";

const EmailAddressSchema = z.string().trim().email();

export type EmailConfigFailureCode =
  | "EMAIL_NOT_CONFIGURED"
  | "INVALID_SENDER_CONFIG";

export type ResendServerConfigResult =
  | {
      ok: true;
      apiKey: string;
      from: string;
      fromEmail: string;
      isSandboxTestSender: boolean;
    }
  | {
      ok: false;
      code: EmailConfigFailureCode;
      message: string;
    };

export interface ParsedSenderAddress {
  from: string;
  email: string;
  isSandboxTestSender: boolean;
}

function assertServerSideOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "SpendLens email configuration cannot be accessed in browser/client code."
    );
  }
}

/**
 * Parses `RESEND_FROM_EMAIL`, supporting either `"Display Name <email@domain>"`
 * or `"email@domain"`. Never invents a fallback sender address if unset.
 */
export function parseConfiguredSenderAddress(
  rawSender: string | undefined
): ParsedSenderAddress | null {
  if (!rawSender) {
    return null;
  }

  const trimmed = rawSender.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Strip surrounding quotes if present in raw env entries
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1).trim()
      : trimmed;

  if (unquoted.length === 0) {
    return null;
  }

  const bracketMatch = /^([^<>]+)<\s*([^<>\s]+)\s*>$/.exec(unquoted);
  if (bracketMatch) {
    const displayName = bracketMatch[1]?.trim();
    const candidateEmail = bracketMatch[2]?.trim();
    const parsedEmail = EmailAddressSchema.safeParse(candidateEmail);
    if (!displayName || !parsedEmail.success) {
      return null;
    }
    const normalizedEmail = parsedEmail.data.toLowerCase();
    return {
      from: `${displayName} <${parsedEmail.data}>`,
      email: normalizedEmail,
      isSandboxTestSender: isResendTestDomainEmail(normalizedEmail),
    };
  }

  const plainEmail = EmailAddressSchema.safeParse(unquoted);
  if (!plainEmail.success) {
    return null;
  }

  const normalizedEmail = plainEmail.data.toLowerCase();
  return {
    from: plainEmail.data,
    email: normalizedEmail,
    isSandboxTestSender: isResendTestDomainEmail(normalizedEmail),
  };
}

export function isResendTestDomainEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower === "onboarding@resend.dev" || lower.endsWith("@resend.dev");
}

/**
 * Reads RESEND_API_KEY and RESEND_FROM_EMAIL strictly on the server.
 * Does not synthesize a sender address if RESEND_FROM_EMAIL is omitted.
 */
export function getResendServerConfig(): ResendServerConfigResult {
  assertServerSideOnly();

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      message:
        "Email delivery is unavailable because RESEND_API_KEY is not configured on the server.",
    };
  }

  const rawFrom = process.env.RESEND_FROM_EMAIL?.trim();
  if (!rawFrom) {
    return {
      ok: false,
      code: "INVALID_SENDER_CONFIG",
      message:
        'RESEND_FROM_EMAIL is not configured. Set RESEND_FROM_EMAIL="SpendLens <onboarding@resend.dev>" for Resend test mode or use your verified custom domain.',
    };
  }

  const parsedSender = parseConfiguredSenderAddress(rawFrom);
  if (!parsedSender) {
    return {
      ok: false,
      code: "INVALID_SENDER_CONFIG",
      message:
        'RESEND_FROM_EMAIL has an invalid format. Expected "SpendLens <onboarding@resend.dev>" or a valid sender address on a verified domain.',
    };
  }

  return {
    ok: true,
    apiKey,
    from: parsedSender.from,
    fromEmail: parsedSender.email,
    isSandboxTestSender: parsedSender.isSandboxTestSender,
  };
}

/**
 * Returns non-secret sender mode metadata safe for UI display.
 */
export function getPublicEmailSenderStatus(): {
  configured: boolean;
  senderConfigured: boolean;
  isSandboxTestSender: boolean;
  mode: "development_sandbox" | "custom_domain" | "unconfigured";
} {
  assertServerSideOnly();

  const apiKeyPresent = Boolean(process.env.RESEND_API_KEY?.trim());
  const parsedSender = parseConfiguredSenderAddress(
    process.env.RESEND_FROM_EMAIL
  );

  const mode = !parsedSender
    ? "unconfigured"
    : parsedSender.isSandboxTestSender
      ? "development_sandbox"
      : "custom_domain";

  return {
    configured: apiKeyPresent && parsedSender !== null,
    senderConfigured: parsedSender !== null,
    isSandboxTestSender: parsedSender?.isSandboxTestSender ?? false,
    mode,
  };
}
