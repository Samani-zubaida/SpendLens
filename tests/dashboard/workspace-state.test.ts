import { describe, expect, it } from "vitest";
import {
  WORKSPACE_STORAGE_KEY,
  WORKSPACE_STORAGE_VERSION,
  clearIntakeDraftStorage,
  createDefaultEngineOptions,
  loadIntakeDraftFromStorage,
  loadWorkspaceFromStorage,
  parseStoredWorkspace,
  saveIntakeDraftToStorage,
  saveWorkspaceToStorage,
} from "@/components/calculator/storage";
import {
  addWorkloadToList,
  inspectCachingConfigurationGaps,
  removeWorkloadAtIndex,
  runSavingsCalculation,
  updateWorkloadAtIndex,
} from "@/components/calculator/workspace-state";
import type { Workload } from "@/lib/schemas";

const BASE_WORKLOAD: Workload = {
  id: "wl-1",
  name: "Support Bot",
  provider: "openai",
  modelId: "gpt-6.2-sol",
  monthlyRequests: 100_000,
  avgInputTokens: 2_000,
  avgOutputTokens: 500,
  taskType: "chat",
  qualityRequirement: "good_enough_is_fine",
  repeatedPrefixPercent: 40,
  deferrable24hPercent: 20,
};

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("Phase 5 workload list & localStorage persistence", () => {
  it("adds, updates, and deletes workloads with Zod validation", () => {
    const added = addWorkloadToList([], BASE_WORKLOAD);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.workloads).toHaveLength(1);

    const updated = updateWorkloadAtIndex(added.workloads, 0, {
      ...added.workloads[0]!,
      name: "Updated Support Bot",
      monthlyRequests: 250_000,
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.workloads[0]?.name).toBe("Updated Support Bot");
    expect(updated.workloads[0]?.monthlyRequests).toBe(250_000);
    expect(updated.workloads[0]?.provider).toBe("anthropic");

    const invalidUpdate = updateWorkloadAtIndex(updated.workloads, 0, {
      ...updated.workloads[0]!,
      monthlyRequests: -10,
    });
    expect(invalidUpdate.ok).toBe(false);

    const removed = removeWorkloadAtIndex(updated.workloads, 0);
    expect(removed).toHaveLength(0);
  });

  it("persists and restores valid workloads and optimization settings via localStorage", () => {
    const memoryStorage = createMemoryStorage();
    const options = createDefaultEngineOptions("2026-12-13");
    options.applyModelRouting = true;
    options.routing.defaultSplitPercent = 25;
    options.caching.cacheWriteShareOfRepeatedPrefix = 0.05;
    options.committedCapacity.discountRate = 0.2;

    const saved = saveWorkspaceToStorage(
      { workloads: [BASE_WORKLOAD], options },
      memoryStorage
    );
    expect(saved).toBe(true);

    const restored = loadWorkspaceFromStorage(memoryStorage, "2026-12-13");
    expect(restored.warning).toBeNull();
    expect(restored.workloads).toHaveLength(1);
    expect(restored.workloads[0]?.modelId).toBe("gpt-6.2-sol");
    expect(restored.options.routing.defaultSplitPercent).toBe(25);
    expect(restored.options.caching.cacheWriteShareOfRepeatedPrefix).toBe(0.05);
  });

  it("safely recovers from corrupted JSON, outdated format, or invalid stored workloads", () => {
    const corrupted = parseStoredWorkspace("{not-valid-json", "2026-12-13");
    expect(corrupted.workloads).toEqual([]);
    expect(corrupted.warning).toContain("corrupted");

    const outdated = parseStoredWorkspace(
      JSON.stringify({ version: WORKSPACE_STORAGE_VERSION + 99, workloads: [] }),
      "2026-12-13"
    );
    expect(outdated.workloads).toEqual([]);
    expect(outdated.warning).toContain("outdated");

    const invalidPayload = parseStoredWorkspace(
      JSON.stringify({
        version: WORKSPACE_STORAGE_VERSION,
        workloads: [{ ...BASE_WORKLOAD, modelId: "non-existent-model" }],
        options: createDefaultEngineOptions("2026-12-13"),
      }),
      "2026-12-13"
    );
    expect(invalidPayload.workloads).toEqual([]);
    expect(invalidPayload.warning).toContain("validation");

    const brokenStorage: Pick<Storage, "getItem"> = {
      getItem() {
        throw new Error("SecurityError: storage disabled");
      },
    };
    const unavailable = loadWorkspaceFromStorage(brokenStorage, "2026-12-13");
    expect(unavailable.workloads).toEqual([]);
    expect(unavailable.warning).toContain("unavailable");
  });

  it("detects explicit caching write/storage configuration gaps without guessing defaults", () => {
    const options = createDefaultEngineOptions("2026-12-13");

    const anthropicWorkload: Workload = {
      ...BASE_WORKLOAD,
      id: "wl-anth",
      name: "Claude Review",
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
      repeatedPrefixPercent: 50,
    };

    const geminiFlashWorkload: Workload = {
      ...BASE_WORKLOAD,
      id: "wl-gem",
      name: "Flash Classifier",
      provider: "google",
      modelId: "gemini-3.8-flash",
      repeatedPrefixPercent: 50,
    };

    const gapsBefore = inspectCachingConfigurationGaps(
      [anthropicWorkload, geminiFlashWorkload],
      options
    );
    expect(gapsBefore.needsCacheWriteShare).toHaveLength(1);
    expect(gapsBefore.needsCacheWriteShare[0]?.workloadName).toBe(
      "Claude Review"
    );
    expect(gapsBefore.needsCacheStorageHours).toHaveLength(1);
    expect(gapsBefore.needsCacheStorageHours[0]?.workloadName).toBe(
      "Flash Classifier"
    );

    const configuredOptions = {
      ...options,
      caching: {
        cacheWriteShareOfRepeatedPrefix: 0.05,
        cacheStorageHoursPerMonth: 120,
      },
    };
    const gapsAfter = inspectCachingConfigurationGaps(
      [anthropicWorkload, geminiFlashWorkload],
      configuredOptions
    );
    expect(gapsAfter.needsCacheWriteShare).toHaveLength(0);
    expect(gapsAfter.needsCacheStorageHours).toHaveLength(0);
  });

  it("runs deterministic engine only via explicit runSavingsCalculation and handles empty/error states", () => {
    const options = createDefaultEngineOptions("2026-12-13");

    const emptyOutcome = runSavingsCalculation([], options);
    expect(emptyOutcome.ok).toBe(false);
    if (!emptyOutcome.ok) {
      expect(emptyOutcome.error.toLowerCase()).toContain("at least one");
    }

    const validOutcome = runSavingsCalculation([BASE_WORKLOAD], options);
    expect(validOutcome.ok).toBe(true);
    if (validOutcome.ok) {
      expect(validOutcome.summary.workloads).toHaveLength(1);
      expect(validOutcome.summary.totalCurrentMonthlySpend).toBeGreaterThan(0);
    }

    const invalidOptionsOutcome = runSavingsCalculation([BASE_WORKLOAD], {
      ...options,
      calculationDate: "not-a-date",
    });
    expect(invalidOptionsOutcome.ok).toBe(false);
  });

  it("ignores storage key mismatch when saveWorkspaceToStorage returns false on invalid payload", () => {
    const storage = createMemoryStorage();
    const ok = saveWorkspaceToStorage(
      {
        workloads: [{ ...BASE_WORKLOAD, monthlyRequests: 0 }],
        options: createDefaultEngineOptions("2026-12-13"),
      },
      storage
    );
    expect(ok).toBe(false);
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
  });

  it("persists multi-line manual drafts and AI extraction drafts across simulated page reloads and clears cleanly", () => {
    const storage = createMemoryStorage();
    const draftPayload = {
      activeTab: "manual" as const,
      description: "Support bot + nightly digest",
      manualLines: [
        {
          lineId: "line-1",
          name: "Customer Chatbot",
          provider: "openai",
          modelId: "gpt-6.2-sol",
          monthlyRequests: "100000",
          avgInputTokens: "1200",
          avgOutputTokens: "300",
          taskType: "chat",
          qualityRequirement: "good_enough_is_fine",
          repeatedPrefixPercent: "30",
          deferrable24hPercent: "0",
          notes: "",
        },
        {
          lineId: "line-2",
          name: "Nightly Summarisation",
          provider: "together",
          modelId: "Qwen/Qwen3.5-9B",
          monthlyRequests: "40000",
          avgInputTokens: "3000",
          avgOutputTokens: "400",
          taskType: "summarization",
          qualityRequirement: "cheapest_that_works",
          repeatedPrefixPercent: "0",
          deferrable24hPercent: "100",
          notes: "",
        },
      ],
    };

    const initialFallback: typeof draftPayload = {
      activeTab: "manual",
      description: "",
      manualLines: [],
    };

    expect(saveIntakeDraftToStorage(draftPayload, storage)).toBe(true);
    const restored = loadIntakeDraftFromStorage(initialFallback, storage);
    expect(restored.activeTab).toBe("manual");
    expect(restored.manualLines).toHaveLength(2);
    expect(restored.manualLines[1]?.provider).toBe("together");
    expect(restored.manualLines[1]?.qualityRequirement).toBe("cheapest_that_works");

    clearIntakeDraftStorage(storage);
    const afterClear = loadIntakeDraftFromStorage(initialFallback, storage);
    expect(afterClear.manualLines).toHaveLength(0);
  });
});
