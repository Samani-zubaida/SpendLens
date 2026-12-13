import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerSupabaseClient, getSupabaseEnvStatus } from "@/lib/db/supabase";

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtIso: string;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number
  ): Promise<RateLimitCheckResult> | RateLimitCheckResult;
  reset(): Promise<void> | void;
}

export class RateLimitBackendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitBackendError";
  }
}

interface BucketState {
  timestamps: number[];
}

/**
 * In-memory sliding-window rate limiter used in automated tests or when
 * Supabase is not yet configured.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, BucketState>();

  consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number
  ): RateLimitCheckResult {
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key)?.timestamps ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldestInWindow = active[0] ?? nowMs;
      const resetMs = oldestInWindow + windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetMs - nowMs) / 1000)
      );
      this.buckets.set(key, { timestamps: active });
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        resetAtIso: new Date(resetMs).toISOString(),
        retryAfterSeconds,
      };
    }

    const updated = [...active, nowMs];
    this.buckets.set(key, { timestamps: updated });

    return {
      allowed: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - updated.length),
      resetAtIso: new Date(nowMs + windowMs).toISOString(),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

interface ConsumeRateLimitRpcRow {
  allowed: boolean;
  request_count: number;
  remaining: number;
  reset_at: string;
  retry_after_seconds: number;
}

/**
 * Atomic, multi-instance Supabase PostgreSQL rate limiter backed by the
 * `consume_rate_limit` RPC (`SELECT ... FOR UPDATE`).
 */
export class SupabaseRateLimitStore implements RateLimitStore {
  private readonly getClient: () => SupabaseClient;

  constructor(clientOrFactory?: SupabaseClient | (() => SupabaseClient)) {
    if (!clientOrFactory) {
      this.getClient = () => getServerSupabaseClient();
    } else if (typeof clientOrFactory === "function") {
      this.getClient = clientOrFactory;
    } else {
      this.getClient = () => clientOrFactory;
    }
  }

  async consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number
  ): Promise<RateLimitCheckResult> {
    const client = this.getClient();
    const nowIso = new Date(nowMs).toISOString();

    const { data, error } = await client.rpc("consume_rate_limit", {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
      p_now: nowIso,
    });

    if (error) {
      throw new RateLimitBackendError(
        "Rate limiter persistence check failed. Verify Supabase migrations are applied."
      );
    }

    const row = Array.isArray(data)
      ? (data[0] as ConsumeRateLimitRpcRow | undefined)
      : (data as ConsumeRateLimitRpcRow | null);

    if (!row || typeof row.allowed !== "boolean") {
      throw new RateLimitBackendError(
        "Rate limiter persistence returned an unexpected payload."
      );
    }

    return {
      allowed: row.allowed,
      limit: maxRequests,
      remaining: Math.max(0, Number(row.remaining ?? 0)),
      resetAtIso: new Date(row.reset_at).toISOString(),
      retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds ?? 0)),
    };
  }

  async reset(): Promise<void> {
    // Persistent rate limit rows are never wiped blindly outside test helpers
  }
}

const DEFAULT_MAX_REQUESTS = 10;
const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_EMAIL_MAX_REQUESTS = 5;
const DEFAULT_EMAIL_WINDOW_MS = 60_000;
const DEFAULT_REPORT_MAX_REQUESTS = 10;
const DEFAULT_REPORT_WINDOW_MS = 60_000;

const fallbackInMemoryStore = new InMemoryRateLimitStore();
const defaultSupabaseStore = new SupabaseRateLimitStore();
let customStoreOverride: RateLimitStore | null = null;

function resolveActiveRateLimitStore(): RateLimitStore {
  if (customStoreOverride) {
    return customStoreOverride;
  }

  // Keep automated Vitest suites isolated from external Supabase unless explicitly opted in
  if (process.env.NODE_ENV === "test") {
    return fallbackInMemoryStore;
  }

  if (typeof window === "undefined" && getSupabaseEnvStatus().configured) {
    return defaultSupabaseStore;
  }

  return fallbackInMemoryStore;
}

export function setRateLimitStore(store: RateLimitStore | null): void {
  customStoreOverride = store;
}

export function getRateLimitConfigFromEnv(): {
  maxRequests: number;
  windowMs: number;
} {
  const rawMax = Number(process.env.AI_EXTRACT_RATE_LIMIT_MAX);
  const rawWindow = Number(process.env.AI_EXTRACT_RATE_LIMIT_WINDOW_MS);

  return {
    maxRequests:
      Number.isFinite(rawMax) && rawMax >= 1
        ? Math.floor(rawMax)
        : DEFAULT_MAX_REQUESTS,
    windowMs:
      Number.isFinite(rawWindow) && rawWindow >= 1000
        ? Math.floor(rawWindow)
        : DEFAULT_WINDOW_MS,
  };
}

export async function checkExtractRateLimit(
  clientKey: string,
  options?: { maxRequests?: number; windowMs?: number; nowMs?: number }
): Promise<RateLimitCheckResult> {
  const envCfg = getRateLimitConfigFromEnv();
  const maxRequests = options?.maxRequests ?? envCfg.maxRequests;
  const windowMs = options?.windowMs ?? envCfg.windowMs;
  const nowMs = options?.nowMs ?? Date.now();

  return resolveActiveRateLimitStore().consume(
    `extract:${clientKey}`,
    maxRequests,
    windowMs,
    nowMs
  );
}

export async function checkEmailRateLimit(
  clientKey: string,
  options?: { maxRequests?: number; windowMs?: number; nowMs?: number }
): Promise<RateLimitCheckResult> {
  const rawMax = Number(process.env.EMAIL_RATE_LIMIT_MAX);
  const rawWindow = Number(process.env.EMAIL_RATE_LIMIT_WINDOW_MS);

  const maxRequests =
    options?.maxRequests ??
    (Number.isFinite(rawMax) && rawMax >= 1
      ? Math.floor(rawMax)
      : DEFAULT_EMAIL_MAX_REQUESTS);
  const windowMs =
    options?.windowMs ??
    (Number.isFinite(rawWindow) && rawWindow >= 1000
      ? Math.floor(rawWindow)
      : DEFAULT_EMAIL_WINDOW_MS);
  const nowMs = options?.nowMs ?? Date.now();

  return resolveActiveRateLimitStore().consume(
    `email:${clientKey}`,
    maxRequests,
    windowMs,
    nowMs
  );
}

export async function checkReportRateLimit(
  clientKey: string,
  options?: { maxRequests?: number; windowMs?: number; nowMs?: number }
): Promise<RateLimitCheckResult> {
  const rawMax = Number(process.env.REPORT_SAVE_RATE_LIMIT_MAX);
  const rawWindow = Number(process.env.REPORT_SAVE_RATE_LIMIT_WINDOW_MS);

  const maxRequests =
    options?.maxRequests ??
    (Number.isFinite(rawMax) && rawMax >= 1
      ? Math.floor(rawMax)
      : DEFAULT_REPORT_MAX_REQUESTS);
  const windowMs =
    options?.windowMs ??
    (Number.isFinite(rawWindow) && rawWindow >= 1000
      ? Math.floor(rawWindow)
      : DEFAULT_REPORT_WINDOW_MS);
  const nowMs = options?.nowMs ?? Date.now();

  return resolveActiveRateLimitStore().consume(
    `reports:${clientKey}`,
    maxRequests,
    windowMs,
    nowMs
  );
}

export async function resetRateLimiterForTesting(): Promise<void> {
  fallbackInMemoryStore.reset();
  if (customStoreOverride) {
    await customStoreOverride.reset();
  }
}
