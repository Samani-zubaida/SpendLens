import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type SupabaseConfigFailureCode =
  | "SUPABASE_NOT_CONFIGURED"
  | "SUPABASE_CONNECTION_FAILED";

export class SupabaseClientConfigError extends Error {
  readonly code: SupabaseConfigFailureCode;

  constructor(code: SupabaseConfigFailureCode, message: string) {
    super(message);
    this.name = "SupabaseClientConfigError";
    this.code = code;
  }
}

export interface SupabaseEnvStatus {
  configured: boolean;
  hasUrl: boolean;
  hasPublishableKey: boolean;
  hasSecretKey: boolean;
  missingKeys: string[];
}

function assertServerSideOnly(context: string): void {
  if (typeof window !== "undefined") {
    throw new Error(
      `${context} must only run on the server and never in browser code.`
    );
  }
}

/**
 * Reports whether required Supabase environment variables are present without
 * ever reading or returning secret values.
 */
export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  assertServerSideOnly("getSupabaseEnvStatus");

  const hasUrl = Boolean(process.env.SUPABASE_URL?.trim());
  const hasPublishableKey = Boolean(
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim()
  );
  const hasSecretKey = Boolean(process.env.SUPABASE_SECRET_KEY?.trim());

  const missingKeys: string[] = [];
  if (!hasUrl) missingKeys.push("SUPABASE_URL");
  if (!hasPublishableKey) missingKeys.push("SUPABASE_PUBLISHABLE_KEY");
  if (!hasSecretKey) missingKeys.push("SUPABASE_SECRET_KEY");

  return {
    configured: hasUrl && hasSecretKey,
    hasUrl,
    hasPublishableKey,
    hasSecretKey,
    missingKeys,
  };
}

let cachedServerClient: SupabaseClient | null = null;
let cachedSignature = "";

/**
 * Returns a server-only Supabase client authenticated with `SUPABASE_SECRET_KEY`.
 * Never uses `NEXT_PUBLIC_*` secret keys and never creates a browser session.
 */
export function getServerSupabaseClient(): SupabaseClient {
  assertServerSideOnly("getServerSupabaseClient");

  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!url || !secretKey) {
    const missing = [
      ...(!url ? ["SUPABASE_URL"] : []),
      ...(!secretKey ? ["SUPABASE_SECRET_KEY"] : []),
    ];
    throw new SupabaseClientConfigError(
      "SUPABASE_NOT_CONFIGURED",
      `Supabase is not configured on the server. Missing environment variable(s): ${missing.join(", ")}.`
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new SupabaseClientConfigError(
      "SUPABASE_NOT_CONFIGURED",
      "SUPABASE_URL is not a valid URL."
    );
  }

  const signature = `${parsedUrl.origin}|${secretKey.length}`;
  if (cachedServerClient && cachedSignature === signature) {
    return cachedServerClient;
  }

  cachedServerClient = createClient(parsedUrl.origin, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedSignature = signature;

  return cachedServerClient;
}

export function resetServerSupabaseClientForTesting(): void {
  cachedServerClient = null;
  cachedSignature = "";
}

/**
 * Verifies server connectivity to Supabase PostgREST without printing or
 * returning any credentials.
 */
export async function verifySupabaseConnection(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; statusCode: number }
  | { ok: false; code: SupabaseConfigFailureCode; message: string }
> {
  assertServerSideOnly("verifySupabaseConnection");

  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!url || !secretKey) {
    return {
      ok: false,
      code: "SUPABASE_NOT_CONFIGURED",
      message: "SUPABASE_URL or SUPABASE_SECRET_KEY is not configured.",
    };
  }

  let endpoint: string;
  try {
    endpoint = `${new URL(url).origin}/rest/v1/`;
  } catch {
    return {
      ok: false,
      code: "SUPABASE_NOT_CONFIGURED",
      message: "SUPABASE_URL is not a valid URL.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options?.timeoutMs ?? 8000
  );
  const fetcher = options?.fetchImpl ?? fetch;

  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        code: "SUPABASE_CONNECTION_FAILED",
        message: `Supabase health check failed with HTTP ${response.status}.`,
      };
    }

    return {
      ok: true,
      statusCode: response.status,
    };
  } catch {
    return {
      ok: false,
      code: "SUPABASE_CONNECTION_FAILED",
      message: "Unable to reach Supabase REST endpoint.",
    };
  } finally {
    clearTimeout(timer);
  }
}
