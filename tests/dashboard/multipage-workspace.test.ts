import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildWorkspaceSignature,
  CALCULATION_STORAGE_VERSION,
  clearCalculationStorage,
  createDefaultEngineOptions,
  parseStoredCalculation,
} from "@/components/calculator/storage";
import { buildDashboardViewModel } from "@/components/dashboard/dashboard-selectors";
import { calculateOptimizedPortfolio } from "@/lib/engine";
import {
  clearSavedReportsStorage,
  loadSavedReportsFromStorage,
  parseStoredSavedReports,
  recordSavedReport,
} from "@/lib/reports/local-reports";
import type { Workload } from "@/lib/schemas";

const WORKLOAD_A: Workload = {
  id: "wl-multi-1",
  name: "Support Chat",
  provider: "openai",
  modelId: "gpt-6.2-sol",
  monthlyRequests: 100_000,
  avgInputTokens: 1_500,
  avgOutputTokens: 400,
  taskType: "chat",
  qualityRequirement: "good_enough_is_fine",
  repeatedPrefixPercent: 40,
  deferrable24hPercent: 25,
};

const WORKLOAD_B: Workload = {
  id: "wl-multi-2",
  name: "Code Assistant",
  provider: "anthropic",
  modelId: "claude-opus-5-5",
  monthlyRequests: 25_000,
  avgInputTokens: 4_000,
  avgOutputTokens: 800,
  taskType: "code_generation",
  qualityRequirement: "must_stay_frontier",
  repeatedPrefixPercent: 0,
  deferrable24hPercent: 0,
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

afterEach(() => {
  clearCalculationStorage();
  clearSavedReportsStorage();
});

describe("Multi-page workspace state, selectors, and non-PII report history", () => {
  it("computes deterministic costByModel and costDistribution chart datasets from engine output", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [WORKLOAD_A, WORKLOAD_B],
      options,
    });

    const view = buildDashboardViewModel(summary);

    expect(view.charts.costByModel).toHaveLength(2);
    const totalShare = view.charts.costByModel.reduce(
      (sum, entry) => sum + entry.sharePercent,
      0
    );
    expect(totalShare).toBeCloseTo(100, 0);

    expect(view.charts.costDistribution).toHaveLength(2);
    const providerLabels = view.charts.costDistribution.map((d) => d.label);
    expect(providerLabels).toContain("OpenAI");
    expect(providerLabels).toContain("Anthropic");

    const distTotal = view.charts.costDistribution.reduce(
      (sum, d) => sum + d.amount,
      0
    );
    expect(distTotal).toBeCloseTo(summary.totalCurrentMonthlySpend, 2);
  });

  it("validates stored calculation snapshots and detects staleness via workspace signatures", () => {
    const options = createDefaultEngineOptions("2026-12-13");
    const summary = calculateOptimizedPortfolio({
      workloads: [WORKLOAD_A],
      options,
    });

    const sig1 = buildWorkspaceSignature([WORKLOAD_A], options);
    const sig2 = buildWorkspaceSignature([WORKLOAD_A, WORKLOAD_B], options);
    expect(sig1).not.toBe(sig2);

    const validSerialized = JSON.stringify({
      version: CALCULATION_STORAGE_VERSION,
      calculatedAt: "2026-12-14T10:00:00.000Z",
      inputSignature: sig1,
      summary,
    });

    const parsed = parseStoredCalculation(validSerialized);
    expect(parsed.warning).toBeNull();
    expect(parsed.snapshot?.inputSignature).toBe(sig1);
    expect(parsed.snapshot?.summary.totalCurrentMonthlySpend).toBe(
      summary.totalCurrentMonthlySpend
    );

    const corrupted = parseStoredCalculation("{bad-json");
    expect(corrupted.snapshot).toBeNull();
    expect(corrupted.warning).toContain("corrupted");

    const invalidFormat = parseStoredCalculation(
      JSON.stringify({ version: 99, inputSignature: "abc" })
    );
    expect(invalidFormat.snapshot).toBeNull();
    expect(invalidFormat.warning).toContain("invalid format");
  });

  it("records non-PII saved report summaries cleanly and deduplicates by publicId", () => {
    const memoryStorage = createMemoryStorage();

    const first = recordSavedReport(
      {
        publicId: "ReportPublicId_01",
        title: "Q4 Spend Audit",
        createdAt: "2026-12-14T12:00:00.000Z",
        reportPath: "/report/ReportPublicId_01",
        reportUrl: "https://spend-lens-woad.vercel.app/report/ReportPublicId_01",
        calculationDate: "2026-12-13",
        workloadCount: 2,
        resolvedWorkloadCount: 2,
        totalCurrentMonthlySpend: 1200,
        totalOptimizedMonthlySpend: 600,
        totalMonthlySavings: 600,
        savingsPercentage: 50,
        hasIncompletePricing: false,
        emailStatus: "sent",
      },
      memoryStorage
    );
    expect(first).toBe(true);

    // Re-recording the same publicId updates rather than duplicating
    recordSavedReport(
      {
        publicId: "ReportPublicId_01",
        title: "Q4 Spend Audit",
        createdAt: "2026-12-14T12:00:00.000Z",
        reportPath: "/report/ReportPublicId_01",
        reportUrl: "https://spend-lens-woad.vercel.app/report/ReportPublicId_01",
        calculationDate: "2026-12-13",
        workloadCount: 2,
        resolvedWorkloadCount: 2,
        totalCurrentMonthlySpend: 1200,
        totalOptimizedMonthlySpend: 600,
        totalMonthlySavings: 600,
        savingsPercentage: 50,
        hasIncompletePricing: false,
        emailStatus: "failed",
      },
      memoryStorage
    );

    const snapshot = loadSavedReportsFromStorage(memoryStorage);
    expect(snapshot.reports).toHaveLength(1);
    expect(snapshot.reports[0]?.emailStatus).toBe("failed");

    const corrupted = parseStoredSavedReports("{not-json");
    expect(corrupted.reports).toEqual([]);
    expect(corrupted.warning).toContain("corrupted");
  });

  it("keeps all new multi-page client components free of server-only secrets", () => {
    const newClientFiles = [
      "src/components/layout/AppShell.tsx",
      "src/components/dashboard/OverviewDashboard.tsx",
      "src/components/workloads/WorkloadsPageClient.tsx",
      "src/components/workloads/NewWorkloadPageClient.tsx",
      "src/components/analysis/CostAnalysisClient.tsx",
      "src/components/reports/ReportsPageClient.tsx",
      "src/components/report/PublicReportCharts.tsx",
    ];

    for (const rel of newClientFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(content).not.toContain("SUPABASE_SECRET_KEY");
      expect(content).not.toContain("GMAIL_APP_PASSWORD");
      expect(content).not.toContain("GMAIL_USER");
      expect(content).not.toContain("GEMINI_API_KEY");
    }
  });
});
