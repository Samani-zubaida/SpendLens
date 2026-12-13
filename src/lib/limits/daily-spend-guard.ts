import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getModelById } from "@/data/model-pricing";
import { getServerSupabaseClient, getSupabaseEnvStatus } from "@/lib/db/supabase";
import { addUsd, calculateTokenCostUsd, subtractUsd } from "@/lib/engine/money";

export type BudgetReservationStatus =
  | "reserved"
  | "reconciled"
  | "released"
  | "failed_conservatively_billed";

export interface DailySpendStatus {
  dateUtc: string;
  spentUsd: number;
  capUsd: number;
  remainingUsd: number;
  limitReached: boolean;
}

export interface BudgetReservationOutcome {
  allowed: boolean;
  requestId: string;
  status: DailySpendStatus;
}

export interface ReserveBudgetInput {
  requestId: string;
  dateUtc: string;
  modelId: string;
  reservedUsd: number;
  capUsd: number;
  metadata?: Record<string, unknown>;
}

export interface ReconcileBudgetInput {
  requestId: string;
  status: Exclude<BudgetReservationStatus, "reserved">;
  actualCostUsd: number;
  inputTokens: number | null;
  outputTokens: number | null;
  usageMetadata?: Record<string, unknown>;
  capUsd: number;
}

export interface DailySpendStore {
  getSpentUsd(dateUtc: string): Promise<number> | number;
  addSpendUsd(dateUtc: string, amountUsd: number): Promise<number> | number;
  reserveBudget(
    input: ReserveBudgetInput
  ): Promise<{ allowed: boolean; committedUsd: number }> | {
    allowed: boolean;
    committedUsd: number;
  };
  reconcileBudget(
    input: ReconcileBudgetInput
  ): Promise<{ committedUsd: number }> | { committedUsd: number };
  reset(): Promise<void> | void;
}

export class BudgetBackendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetBackendError";
  }
}

interface InMemoryUsageRecord {
  requestId: string;
  dateUtc: string;
  modelId: string;
  reservedUsd: number;
  actualCostUsd: number | null;
  status: BudgetReservationStatus;
  inputTokens: number | null;
  outputTokens: number | null;
  metadata: Record<string, unknown>;
}

/**
 * Concurrency-safe in-memory daily LLM spend & reservation store used in
 * automated tests and fallback environments without Supabase.
 */
export class InMemoryDailySpendStore implements DailySpendStore {
  private readonly recordsById = new Map<string, InMemoryUsageRecord>();

  private computeCommittedUsd(dateUtc: string): number {
    let total = 0;
    for (const record of this.recordsById.values()) {
      if (record.dateUtc !== dateUtc) continue;
      if (record.status === "reserved") {
        total = addUsd(total, record.reservedUsd);
      } else if (
        record.status === "reconciled" ||
        record.status === "failed_conservatively_billed"
      ) {
        total = addUsd(total, record.actualCostUsd ?? record.reservedUsd);
      }
    }
    return total;
  }

  getSpentUsd(dateUtc: string): number {
    return this.computeCommittedUsd(dateUtc);
  }

  addSpendUsd(dateUtc: string, amountUsd: number): number {
    const id = `direct-${crypto.randomUUID()}`;
    const safeAmount = Math.max(0, amountUsd);
    this.recordsById.set(id, {
      requestId: id,
      dateUtc,
      modelId: "manual-seed",
      reservedUsd: safeAmount,
      actualCostUsd: safeAmount,
      status: "reconciled",
      inputTokens: null,
      outputTokens: null,
      metadata: { billingMode: "direct_seed" },
    });
    return this.computeCommittedUsd(dateUtc);
  }

  reserveBudget(input: ReserveBudgetInput): {
    allowed: boolean;
    committedUsd: number;
  } {
    const committed = this.computeCommittedUsd(input.dateUtc);
    const reserved = Math.max(0, input.reservedUsd);
    const projected = addUsd(committed, reserved);

    if (committed >= input.capUsd || projected > input.capUsd) {
      return {
        allowed: false,
        committedUsd: committed,
      };
    }

    this.recordsById.set(input.requestId, {
      requestId: input.requestId,
      dateUtc: input.dateUtc,
      modelId: input.modelId,
      reservedUsd: reserved,
      actualCostUsd: null,
      status: "reserved",
      inputTokens: null,
      outputTokens: null,
      metadata: input.metadata ?? {},
    });

    return {
      allowed: true,
      committedUsd: projected,
    };
  }

  reconcileBudget(input: ReconcileBudgetInput): { committedUsd: number } {
    const record = this.recordsById.get(input.requestId);
    if (!record) {
      throw new BudgetBackendError(
        `Budget reservation ${input.requestId} not found.`
      );
    }

    record.status = input.status;
    record.actualCostUsd = Math.max(0, input.actualCostUsd);
    record.inputTokens = input.inputTokens;
    record.outputTokens = input.outputTokens;
    record.metadata = {
      ...record.metadata,
      ...(input.usageMetadata ?? {}),
    };

    return {
      committedUsd: this.computeCommittedUsd(record.dateUtc),
    };
  }

  getRecordForTesting(requestId: string): InMemoryUsageRecord | undefined {
    return this.recordsById.get(requestId);
  }

  reset(): void {
    this.recordsById.clear();
  }
}

interface BudgetRpcRow {
  allowed?: boolean;
  committed_usd: number | string;
  cap_usd: number | string;
  remaining_usd: number | string;
}

/**
 * Persistent, atomic PostgreSQL Gemini daily budget guard backed by Supabase
 * `reserve_gemini_budget`, `reconcile_gemini_budget`, and
 * `get_gemini_daily_budget_status` RPCs (`FOR UPDATE` row serialization).
 */
export class SupabaseDailySpendStore implements DailySpendStore {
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

  async getSpentUsd(dateUtc: string): Promise<number> {
    const client = this.getClient();
    const capUsd = getDailySpendCapUsd();
    const { data, error } = await client.rpc("get_gemini_daily_budget_status", {
      p_usage_date: dateUtc,
      p_daily_cap_usd: capUsd,
    });

    if (error) {
      throw new BudgetBackendError(
        "Failed to read persistent Gemini daily budget status."
      );
    }

    const row = Array.isArray(data)
      ? (data[0] as BudgetRpcRow | undefined)
      : (data as BudgetRpcRow | null);

    return Number(row?.committed_usd ?? 0);
  }

  async addSpendUsd(dateUtc: string, amountUsd: number): Promise<number> {
    const requestId = `direct-${crypto.randomUUID()}`;
    const safeAmount = Math.max(0, amountUsd);
    const capUsd = Math.max(getDailySpendCapUsd(), safeAmount + 1);
    await this.reserveBudget({
      requestId,
      dateUtc,
      modelId: "manual-seed",
      reservedUsd: safeAmount,
      capUsd,
      metadata: { billingMode: "direct_seed" },
    });
    const reconciled = await this.reconcileBudget({
      requestId,
      status: "reconciled",
      actualCostUsd: safeAmount,
      inputTokens: null,
      outputTokens: null,
      usageMetadata: { billingMode: "direct_seed" },
      capUsd,
    });
    return reconciled.committedUsd;
  }

  async reserveBudget(input: ReserveBudgetInput): Promise<{
    allowed: boolean;
    committedUsd: number;
  }> {
    const client = this.getClient();
    const { data, error } = await client.rpc("reserve_gemini_budget", {
      p_request_id: input.requestId,
      p_usage_date: input.dateUtc,
      p_model_id: input.modelId,
      p_reserved_usd: Math.max(0, input.reservedUsd),
      p_daily_cap_usd: input.capUsd,
      p_metadata: input.metadata ?? {},
    });

    if (error) {
      throw new BudgetBackendError(
        "Failed to reserve persistent Gemini daily budget. Verify Supabase migrations are applied."
      );
    }

    const row = Array.isArray(data)
      ? (data[0] as BudgetRpcRow | undefined)
      : (data as BudgetRpcRow | null);

    if (!row || typeof row.allowed !== "boolean") {
      throw new BudgetBackendError(
        "Persistent Gemini budget reservation returned an unexpected payload."
      );
    }

    return {
      allowed: row.allowed,
      committedUsd: Number(row.committed_usd ?? 0),
    };
  }

  async reconcileBudget(
    input: ReconcileBudgetInput
  ): Promise<{ committedUsd: number }> {
    const client = this.getClient();
    const { data, error } = await client.rpc("reconcile_gemini_budget", {
      p_request_id: input.requestId,
      p_status: input.status,
      p_actual_cost_usd: Math.max(0, input.actualCostUsd),
      p_input_tokens: input.inputTokens,
      p_output_tokens: input.outputTokens,
      p_usage_metadata: input.usageMetadata ?? {},
      p_daily_cap_usd: input.capUsd,
    });

    if (error) {
      throw new BudgetBackendError(
        "Failed to reconcile persistent Gemini usage cost."
      );
    }

    const row = Array.isArray(data)
      ? (data[0] as BudgetRpcRow | undefined)
      : (data as BudgetRpcRow | null);

    return {
      committedUsd: Number(row?.committed_usd ?? 0),
    };
  }

  async reset(): Promise<void> {
    // Persistent usage rows are never cleared outside controlled DB maintenance
  }
}

const DEFAULT_DAILY_SPEND_CAP_USD = 5.0;

// Conservative fallback rates if GEMINI_MODEL is configured outside MODEL_PRICING_CATALOG
const CONSERVATIVE_FALLBACK_INPUT_PER_1M = 4.0;
const CONSERVATIVE_FALLBACK_OUTPUT_PER_1M = 20.0;

const fallbackInMemorySpendStore = new InMemoryDailySpendStore();
const defaultSupabaseSpendStore = new SupabaseDailySpendStore();
let customSpendStoreOverride: DailySpendStore | null = null;

function resolveActiveSpendStore(): DailySpendStore {
  if (customSpendStoreOverride) {
    return customSpendStoreOverride;
  }

  if (process.env.NODE_ENV === "test") {
    return fallbackInMemorySpendStore;
  }

  if (typeof window === "undefined" && getSupabaseEnvStatus().configured) {
    return defaultSupabaseSpendStore;
  }

  return fallbackInMemorySpendStore;
}

export function setDailySpendStore(store: DailySpendStore | null): void {
  customSpendStoreOverride = store;
}

export function getUtcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getDailySpendCapUsd(): number {
  const raw = Number(process.env.LLM_DAILY_SPEND_CAP_USD);
  if (Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  return DEFAULT_DAILY_SPEND_CAP_USD;
}

export function estimateGeminiCallCostUsd(params: {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
}): number {
  const catalogModel = getModelById("google", params.modelId);
  const inputRate =
    catalogModel?.inputPricePer1M ?? CONSERVATIVE_FALLBACK_INPUT_PER_1M;
  const outputRate =
    catalogModel?.outputPricePer1M ?? CONSERVATIVE_FALLBACK_OUTPUT_PER_1M;

  return addUsd(
    calculateTokenCostUsd(Math.max(0, params.inputTokens), inputRate),
    calculateTokenCostUsd(Math.max(0, params.outputTokens), outputRate)
  );
}

function buildStatus(
  dateUtc: string,
  spentUsd: number,
  capUsd: number
): DailySpendStatus {
  const remainingUsd = Math.max(0, subtractUsd(capUsd, spentUsd));
  return {
    dateUtc,
    spentUsd,
    capUsd,
    remainingUsd,
    limitReached: spentUsd >= capUsd,
  };
}

export async function getDailySpendStatus(
  now = new Date(),
  capOverrideUsd?: number
): Promise<DailySpendStatus> {
  const dateUtc = getUtcDateKey(now);
  const capUsd = capOverrideUsd ?? getDailySpendCapUsd();
  const spentUsd = await resolveActiveSpendStore().getSpentUsd(dateUtc);
  return buildStatus(dateUtc, spentUsd, capUsd);
}

export async function canExecuteGeminiCall(params?: {
  now?: Date;
  capOverrideUsd?: number;
  reservedCostUsd?: number;
}): Promise<{ allowed: boolean; status: DailySpendStatus }> {
  const status = await getDailySpendStatus(
    params?.now,
    params?.capOverrideUsd
  );
  const reserved = Math.max(0, params?.reservedCostUsd ?? 0);
  const projected = addUsd(status.spentUsd, reserved);
  const allowed = !status.limitReached && projected <= status.capUsd;

  return { allowed, status };
}

export async function reserveGeminiBudget(params: {
  modelId: string;
  reservedCostUsd: number;
  requestId?: string;
  now?: Date;
  capOverrideUsd?: number;
  metadata?: Record<string, unknown>;
}): Promise<BudgetReservationOutcome> {
  const dateUtc = getUtcDateKey(params.now);
  const capUsd = params.capOverrideUsd ?? getDailySpendCapUsd();
  const requestId = params.requestId ?? crypto.randomUUID();

  const outcome = await resolveActiveSpendStore().reserveBudget({
    requestId,
    dateUtc,
    modelId: params.modelId,
    reservedUsd: Math.max(0, params.reservedCostUsd),
    capUsd,
    metadata: params.metadata,
  });

  return {
    allowed: outcome.allowed,
    requestId,
    status: buildStatus(dateUtc, outcome.committedUsd, capUsd),
  };
}

export async function reconcileGeminiBudget(params: {
  requestId: string;
  status: Exclude<BudgetReservationStatus, "reserved">;
  actualCostUsd: number;
  inputTokens: number | null;
  outputTokens: number | null;
  usageMetadata?: Record<string, unknown>;
  now?: Date;
  capOverrideUsd?: number;
}): Promise<DailySpendStatus> {
  const dateUtc = getUtcDateKey(params.now);
  const capUsd = params.capOverrideUsd ?? getDailySpendCapUsd();

  const result = await resolveActiveSpendStore().reconcileBudget({
    requestId: params.requestId,
    status: params.status,
    actualCostUsd: Math.max(0, params.actualCostUsd),
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    usageMetadata: params.usageMetadata,
    capUsd,
  });

  return buildStatus(dateUtc, result.committedUsd, capUsd);
}

export async function recordGeminiSpendUsd(
  amountUsd: number,
  now = new Date(),
  capOverrideUsd?: number
): Promise<DailySpendStatus> {
  const dateUtc = getUtcDateKey(now);
  const capUsd = capOverrideUsd ?? getDailySpendCapUsd();
  const spentUsd = await resolveActiveSpendStore().addSpendUsd(
    dateUtc,
    amountUsd
  );
  return buildStatus(dateUtc, spentUsd, capUsd);
}

export async function resetDailySpendForTesting(): Promise<void> {
  fallbackInMemorySpendStore.reset();
  if (customSpendStoreOverride) {
    await customSpendStoreOverride.reset();
  }
}
