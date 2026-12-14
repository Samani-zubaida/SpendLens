import { z } from "zod";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import {
  EngineOptionsSchema,
  WORKLOAD_NUMERIC_LIMITS,
  WorkloadSchema,
  type EngineOptions,
  type Workload,
} from "@/lib/schemas";

export const WORKSPACE_STORAGE_KEY = "spendlens.workspace.v1";
export const WORKSPACE_STORAGE_VERSION = 1;
export const CALCULATION_STORAGE_KEY = "spendlens.calculation.v1";
export const CALCULATION_STORAGE_VERSION = 1;
export const INTAKE_DRAFT_STORAGE_KEY = "spendlens.intakeDraft.v1";
export const DEFAULT_CALCULATION_DATE = "2026-12-13";

export const WorkspaceSnapshotSchema = z.object({
  version: z.literal(WORKSPACE_STORAGE_VERSION),
  savedAt: z.string().optional(),
  workloads: z
    .array(WorkloadSchema)
    .max(WORKLOAD_NUMERIC_LIMITS.maxWorkloadsPerCollection),
  options: EngineOptionsSchema,
});

export type WorkspaceSnapshot = z.infer<typeof WorkspaceSnapshotSchema>;

export interface LoadedWorkspaceState {
  workloads: Workload[];
  options: EngineOptions;
  warning: string | null;
}

export function createDefaultEngineOptions(
  calculationDate: string = DEFAULT_CALCULATION_DATE
): EngineOptions {
  return EngineOptionsSchema.parse({
    calculationDate,
  });
}

const SERVER_SNAPSHOT: LoadedWorkspaceState = Object.freeze({
  workloads: [],
  options: createDefaultEngineOptions(DEFAULT_CALCULATION_DATE),
  warning: null,
});

export function parseStoredWorkspace(
  raw: string | null,
  fallbackDate: string = DEFAULT_CALCULATION_DATE
): LoadedWorkspaceState {
  const defaultOptions = createDefaultEngineOptions(fallbackDate);

  if (raw === null || raw.trim() === "") {
    return {
      workloads: [],
      options: defaultOptions,
      warning: null,
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return {
      workloads: [],
      options: defaultOptions,
      warning:
        "Saved workspace data was corrupted and could not be restored. Starting with a clean workspace.",
    };
  }

  if (
    typeof parsedJson === "object" &&
    parsedJson !== null &&
    "version" in parsedJson &&
    (parsedJson as { version?: unknown }).version !== WORKSPACE_STORAGE_VERSION
  ) {
    return {
      workloads: [],
      options: defaultOptions,
      warning:
        "Saved workspace data used an outdated format and could not be restored. Starting with a clean workspace.",
    };
  }

  const validated = WorkspaceSnapshotSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      workloads: [],
      options: defaultOptions,
      warning:
        "Saved workspace data failed validation (for example, an unsupported model or invalid settings) and was reset safely.",
    };
  }

  return {
    workloads: validated.data.workloads,
    options: validated.data.options,
    warning: null,
  };
}

export function loadWorkspaceFromStorage(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null,
  fallbackDate: string = DEFAULT_CALCULATION_DATE
): LoadedWorkspaceState {
  if (!storage) {
    return {
      workloads: [],
      options: createDefaultEngineOptions(fallbackDate),
      warning: null,
    };
  }

  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    return parseStoredWorkspace(raw, fallbackDate);
  } catch {
    return {
      workloads: [],
      options: createDefaultEngineOptions(fallbackDate),
      warning:
        "Browser storage is unavailable. Your workloads will remain active for this session only.",
    };
  }
}

export function saveWorkspaceToStorage(
  state: {
    workloads: Workload[];
    options: EngineOptions;
  },
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): boolean {
  if (!storage) {
    return false;
  }

  const candidate: WorkspaceSnapshot = {
    version: WORKSPACE_STORAGE_VERSION,
    savedAt: new Date().toISOString(),
    workloads: state.workloads,
    options: state.options,
  };

  const validated = WorkspaceSnapshotSchema.safeParse(candidate);
  if (!validated.success) {
    return false;
  }

  try {
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(validated.data));
    return true;
  } catch {
    return false;
  }
}

export function clearWorkspaceStorage(
  storage: Pick<Storage, "removeItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): void {
  if (!storage) return;
  try {
    storage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted environments
  }
}

// Referentially stable client store for useSyncExternalStore
let cachedRaw: string | null | undefined;
let cachedSnapshot: LoadedWorkspaceState = SERVER_SNAPSHOT;
const storeListeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of storeListeners) {
    listener();
  }
}

export function getWorkspaceServerSnapshot(): LoadedWorkspaceState {
  return SERVER_SNAPSHOT;
}

export function getWorkspaceClientSnapshot(): LoadedWorkspaceState {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }

  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedSnapshot = parseStoredWorkspace(raw, DEFAULT_CALCULATION_DATE);
    }
    return cachedSnapshot;
  } catch {
    return cachedSnapshot;
  }
}

export function writeWorkspaceClientSnapshot(state: {
  workloads: Workload[];
  options: EngineOptions;
}): void {
  const candidate: WorkspaceSnapshot = {
    version: WORKSPACE_STORAGE_VERSION,
    savedAt:
      typeof window !== "undefined" ? new Date().toISOString() : undefined,
    workloads: state.workloads,
    options: state.options,
  };

  const validated = WorkspaceSnapshotSchema.safeParse(candidate);
  if (!validated.success) {
    return;
  }

  cachedSnapshot = {
    workloads: validated.data.workloads,
    options: validated.data.options,
    warning: null,
  };

  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(validated.data);
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, serialized);
      cachedRaw = serialized;
    } catch {
      // Retain in-memory snapshot if storage quota or permissions fail
    }
  }

  notifyListeners();
}

export function subscribeWorkspaceStore(listener: () => void): () => void {
  storeListeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      storeListeners.delete(listener);
    };
  }

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === null || event.key === WORKSPACE_STORAGE_KEY) {
      cachedRaw = undefined;
      notifyListeners();
    }
  };

  window.addEventListener("storage", handleStorageEvent);
  return () => {
    storeListeners.delete(listener);
    window.removeEventListener("storage", handleStorageEvent);
  };
}

export interface StoredCalculationSnapshot {
  version: number;
  calculatedAt: string;
  inputSignature: string;
  summary: PortfolioOptimizationSummary;
}

export interface LoadedCalculationState {
  snapshot: StoredCalculationSnapshot | null;
  warning: string | null;
}

const SERVER_CALCULATION_SNAPSHOT: LoadedCalculationState = Object.freeze({
  snapshot: null,
  warning: null,
});

export function buildWorkspaceSignature(
  workloads: Workload[],
  options: EngineOptions
): string {
  return JSON.stringify({ workloads, options });
}

export function parseStoredCalculation(
  raw: string | null
): LoadedCalculationState {
  if (raw === null || raw.trim() === "") {
    return { snapshot: null, warning: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      snapshot: null,
      warning: "Saved cost calculation snapshot was corrupted and cleared.",
    };
  }

  const candidate =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;

  const summaryObj =
    candidate &&
    typeof candidate.summary === "object" &&
    candidate.summary !== null
      ? (candidate.summary as Record<string, unknown>)
      : null;

  if (
    !candidate ||
    !summaryObj ||
    candidate.version !== CALCULATION_STORAGE_VERSION ||
    typeof candidate.inputSignature !== "string" ||
    typeof candidate.calculatedAt !== "string" ||
    !Array.isArray(summaryObj.workloads)
  ) {
    return {
      snapshot: null,
      warning:
        "Saved cost calculation snapshot used an invalid format and was reset.",
    };
  }

  return {
    snapshot: parsed as StoredCalculationSnapshot,
    warning: null,
  };
}

let cachedCalcRaw: string | null | undefined;
let cachedCalcSnapshot: LoadedCalculationState = SERVER_CALCULATION_SNAPSHOT;
const calcListeners = new Set<() => void>();

function notifyCalcListeners() {
  for (const listener of calcListeners) {
    listener();
  }
}

export function getCalculationServerSnapshot(): LoadedCalculationState {
  return SERVER_CALCULATION_SNAPSHOT;
}

export function getCalculationClientSnapshot(): LoadedCalculationState {
  if (typeof window === "undefined") {
    return SERVER_CALCULATION_SNAPSHOT;
  }

  try {
    const raw = window.localStorage.getItem(CALCULATION_STORAGE_KEY);
    if (raw !== cachedCalcRaw) {
      cachedCalcRaw = raw;
      cachedCalcSnapshot = parseStoredCalculation(raw);
    }
    return cachedCalcSnapshot;
  } catch {
    return cachedCalcSnapshot;
  }
}

export function writeCalculationClientSnapshot(params: {
  workloads: Workload[];
  options: EngineOptions;
  summary: PortfolioOptimizationSummary;
}): void {
  const snapshot: StoredCalculationSnapshot = {
    version: CALCULATION_STORAGE_VERSION,
    calculatedAt: new Date().toISOString(),
    inputSignature: buildWorkspaceSignature(params.workloads, params.options),
    summary: params.summary,
  };

  cachedCalcSnapshot = {
    snapshot,
    warning: null,
  };

  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(snapshot);
      window.localStorage.setItem(CALCULATION_STORAGE_KEY, serialized);
      cachedCalcRaw = serialized;
    } catch {
      // Retain in-memory snapshot if storage quota or permissions fail
    }
  }

  notifyCalcListeners();
}

export function clearCalculationStorage(): void {
  cachedCalcRaw = null;
  cachedCalcSnapshot = SERVER_CALCULATION_SNAPSHOT;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CALCULATION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyCalcListeners();
}

export function subscribeCalculationStore(listener: () => void): () => void {
  calcListeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      calcListeners.delete(listener);
    };
  }

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === null || event.key === CALCULATION_STORAGE_KEY) {
      cachedCalcRaw = undefined;
      notifyCalcListeners();
    }
  };

  window.addEventListener("storage", handleStorageEvent);
  return () => {
    calcListeners.delete(listener);
    window.removeEventListener("storage", handleStorageEvent);
  };
}

export function loadIntakeDraftFromStorage<T>(
  fallback: T,
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(INTAKE_DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveIntakeDraftToStorage<T>(
  draftState: T,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(INTAKE_DRAFT_STORAGE_KEY, JSON.stringify(draftState));
    return true;
  } catch {
    return false;
  }
}

export function clearIntakeDraftStorage(
  storage: Pick<Storage, "removeItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): void {
  if (!storage) return;
  try {
    storage.removeItem(INTAKE_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
