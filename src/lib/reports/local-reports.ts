import { z } from "zod";

const PUBLIC_REPORT_ID_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;

export const SAVED_REPORTS_STORAGE_KEY = "spendlens.savedReports.v1";
export const SAVED_REPORTS_STORAGE_VERSION = 1;
const MAX_LOCAL_SAVED_REPORTS = 50;

export const LocalSavedReportEntrySchema = z.object({
  publicId: z.string().regex(PUBLIC_REPORT_ID_PATTERN),
  title: z.string().trim().min(1).max(160),
  createdAt: z.string().trim().min(1),
  reportPath: z.string().trim().min(1),
  reportUrl: z.string().trim().url().nullable(),
  calculationDate: z.string().trim().min(1),
  workloadCount: z.number().int().min(1),
  resolvedWorkloadCount: z.number().int().min(0),
  totalCurrentMonthlySpend: z.number().nonnegative(),
  totalOptimizedMonthlySpend: z.number().nonnegative(),
  totalMonthlySavings: z.number().nonnegative(),
  savingsPercentage: z.number().min(0).max(100),
  hasIncompletePricing: z.boolean(),
  emailStatus: z.enum(["sent", "failed", "pending"]),
});

export type LocalSavedReportEntry = z.infer<
  typeof LocalSavedReportEntrySchema
>;

const SavedReportsSnapshotSchema = z.object({
  version: z.literal(SAVED_REPORTS_STORAGE_VERSION),
  reports: z.array(LocalSavedReportEntrySchema).max(MAX_LOCAL_SAVED_REPORTS),
});

export interface LoadedSavedReportsState {
  reports: LocalSavedReportEntry[];
  warning: string | null;
}

const SERVER_SAVED_REPORTS_SNAPSHOT: LoadedSavedReportsState = Object.freeze({
  reports: [],
  warning: null,
});

export function parseStoredSavedReports(
  raw: string | null
): LoadedSavedReportsState {
  if (raw === null || raw.trim() === "") {
    return { reports: [], warning: null };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return {
      reports: [],
      warning:
        "Saved report history in browser storage was corrupted and could not be restored.",
    };
  }

  const validated = SavedReportsSnapshotSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      reports: [],
      warning:
        "Saved report history used an unsupported format and was reset safely.",
    };
  }

  return {
    reports: validated.data.reports,
    warning: null,
  };
}

let cachedRaw: string | null | undefined;
let cachedSnapshot: LoadedSavedReportsState = SERVER_SAVED_REPORTS_SNAPSHOT;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function getSavedReportsServerSnapshot(): LoadedSavedReportsState {
  return SERVER_SAVED_REPORTS_SNAPSHOT;
}

export function getSavedReportsClientSnapshot(): LoadedSavedReportsState {
  if (typeof window === "undefined") {
    return SERVER_SAVED_REPORTS_SNAPSHOT;
  }

  try {
    const raw = window.localStorage.getItem(SAVED_REPORTS_STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedSnapshot = parseStoredSavedReports(raw);
    }
    return cachedSnapshot;
  } catch {
    return cachedSnapshot;
  }
}

export function subscribeSavedReportsStore(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === null || event.key === SAVED_REPORTS_STORAGE_KEY) {
      cachedRaw = undefined;
      notifyListeners();
    }
  };

  window.addEventListener("storage", handleStorageEvent);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorageEvent);
  };
}

export function loadSavedReportsFromStorage(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): LoadedSavedReportsState {
  if (!storage) {
    return { reports: [], warning: null };
  }

  try {
    return parseStoredSavedReports(storage.getItem(SAVED_REPORTS_STORAGE_KEY));
  } catch {
    return {
      reports: [],
      warning: "Browser storage is unavailable.",
    };
  }
}

/**
 * Records a non-PII public summary of a server-persisted report into local history
 * so `/dashboard` and `/reports` can link directly to previously saved snapshots.
 */
export function recordSavedReport(
  entry: LocalSavedReportEntry,
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : null
): boolean {
  const validatedEntry = LocalSavedReportEntrySchema.safeParse(entry);
  if (!validatedEntry.success) {
    return false;
  }

  const current = storage
    ? loadSavedReportsFromStorage(storage).reports
    : cachedSnapshot.reports;

  const deduped = [
    validatedEntry.data,
    ...current.filter(
      (item) => item.publicId !== validatedEntry.data.publicId
    ),
  ].slice(0, MAX_LOCAL_SAVED_REPORTS);

  const payload = {
    version: SAVED_REPORTS_STORAGE_VERSION,
    reports: deduped,
  };

  const validatedPayload = SavedReportsSnapshotSchema.safeParse(payload);
  if (!validatedPayload.success) {
    return false;
  }

  cachedSnapshot = {
    reports: validatedPayload.data.reports,
    warning: null,
  };

  if (storage) {
    try {
      const serialized = JSON.stringify(validatedPayload.data);
      storage.setItem(SAVED_REPORTS_STORAGE_KEY, serialized);
      cachedRaw = serialized;
    } catch {
      // Keep in-memory copy even if storage quota is unavailable
    }
  }

  notifyListeners();
  return true;
}

export function clearSavedReportsStorage(): void {
  cachedRaw = null;
  cachedSnapshot = SERVER_SAVED_REPORTS_SNAPSHOT;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SAVED_REPORTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyListeners();
}
