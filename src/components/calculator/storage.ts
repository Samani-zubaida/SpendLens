import { z } from "zod";
import {
  EngineOptionsSchema,
  WORKLOAD_NUMERIC_LIMITS,
  WorkloadSchema,
  type EngineOptions,
  type Workload,
} from "@/lib/schemas";

export const WORKSPACE_STORAGE_KEY = "spendlens.workspace.v1";
export const WORKSPACE_STORAGE_VERSION = 1;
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
