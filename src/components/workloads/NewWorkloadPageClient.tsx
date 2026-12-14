"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Sparkles,
} from "lucide-react";
import { ExtractionReviewPanel } from "@/components/calculator/ExtractionReviewPanel";
import {
  applyExtractionFailure,
  applyExtractionSuccess,
  approveReviewDraft,
  createInitialIntakeState,
  updateReviewDraftField,
  type IntakeState,
} from "@/components/calculator/intake-state";
import {
  createBlankManualLine,
  ManualWorkloadForm,
  type ManualWorkloadLineValues,
} from "@/components/calculator/ManualWorkloadForm";
import { NaturalLanguageIntake } from "@/components/calculator/NaturalLanguageIntake";
import {
  clearIntakeDraftStorage,
  loadIntakeDraftFromStorage,
  saveIntakeDraftToStorage,
  writeWorkspaceClientSnapshot,
} from "@/components/calculator/storage";
import { addWorkloadToList } from "@/components/calculator/workspace-state";
import {
  useIsHydrated,
  useWorkspaceStore,
} from "@/components/layout/use-spendlens-stores";
import { Button } from "@/components/ui/button";
import type {
  ExtractedWorkload,
  NaturalLanguageExtractionResult,
  Workload,
} from "@/lib/schemas";

type IntakeTab = "ai" | "manual";

interface PersistedIntakeDraft {
  activeTab: IntakeTab;
  description: string;
  extractionSummary: string | null;
  extractionAssumptions: string[];
  extractionWarnings: string[];
  reviewDrafts: IntakeState["reviewDrafts"];
  manualLines: ManualWorkloadLineValues[];
}

function getDefaultDraft(): PersistedIntakeDraft {
  return {
    activeTab: "ai",
    description: "",
    extractionSummary: null,
    extractionAssumptions: [],
    extractionWarnings: [],
    reviewDrafts: [],
    manualLines: [createBlankManualLine(1)],
  };
}

function persistDraft(
  activeTab: IntakeTab,
  intakeState: IntakeState,
  manualLines: ManualWorkloadLineValues[]
) {
  saveIntakeDraftToStorage<PersistedIntakeDraft>({
    activeTab,
    description: intakeState.description,
    extractionSummary: intakeState.extractionSummary,
    extractionAssumptions: intakeState.extractionAssumptions,
    extractionWarnings: intakeState.extractionWarnings,
    reviewDrafts: intakeState.reviewDrafts,
    manualLines,
  });
}

function NewWorkloadFormShell() {
  const router = useRouter();
  const stored = useWorkspaceStore();

  const [initialDraft] = useState<PersistedIntakeDraft>(() => {
    const loaded = loadIntakeDraftFromStorage<Partial<PersistedIntakeDraft>>(
      getDefaultDraft()
    );
    return {
      activeTab: loaded.activeTab === "manual" ? "manual" : "ai",
      description:
        typeof loaded.description === "string" ? loaded.description : "",
      extractionSummary:
        typeof loaded.extractionSummary === "string"
          ? loaded.extractionSummary
          : null,
      extractionAssumptions: Array.isArray(loaded.extractionAssumptions)
        ? loaded.extractionAssumptions
        : [],
      extractionWarnings: Array.isArray(loaded.extractionWarnings)
        ? loaded.extractionWarnings
        : [],
      reviewDrafts: Array.isArray(loaded.reviewDrafts)
        ? loaded.reviewDrafts
        : [],
      manualLines:
        Array.isArray(loaded.manualLines) && loaded.manualLines.length > 0
          ? loaded.manualLines
          : [createBlankManualLine(1)],
    };
  });

  const [activeTab, setActiveTab] = useState<IntakeTab>(initialDraft.activeTab);
  const [intakeState, setIntakeState] = useState<IntakeState>(() => ({
    ...createInitialIntakeState(),
    activeTab: initialDraft.activeTab,
    description: initialDraft.description,
    extractionSummary: initialDraft.extractionSummary,
    extractionAssumptions: initialDraft.extractionAssumptions,
    extractionWarnings: initialDraft.extractionWarnings,
    reviewDrafts: initialDraft.reviewDrafts,
  }));
  const [manualLines, setManualLines] = useState<ManualWorkloadLineValues[]>(
    initialDraft.manualLines
  );

  const [addedCountThisSession, setAddedCountThisSession] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleTabSwitch = (nextTab: IntakeTab) => {
    setActiveTab(nextTab);
    persistDraft(nextTab, intakeState, manualLines);
  };

  const handleExtract = async () => {
    setSaveError(null);
    setIntakeState((prev) => ({
      ...prev,
      isExtracting: true,
      extractionError: null,
    }));

    try {
      const response = await fetch("/api/ai/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: intakeState.description }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        data?: NaturalLanguageExtractionResult;
        message?: string;
      };

      if (!response.ok || !payload.ok || !payload.data) {
        const message =
          payload.message ||
          "AI extraction could not complete. Please switch to Manual Entry below.";
        setIntakeState((prev) => applyExtractionFailure(prev, message));
        return;
      }

      setIntakeState((prev) => {
        const next = applyExtractionSuccess(prev, payload.data!);
        persistDraft(activeTab, next, manualLines);
        return next;
      });
    } catch {
      const fallback =
        "Network error while contacting extraction service. Your description is preserved—retry or use Manual Entry.";
      setIntakeState((prev) => applyExtractionFailure(prev, fallback));
    }
  };

  const handleUpdateDraftField = <K extends keyof ExtractedWorkload>(
    draftId: string,
    field: K,
    value: ExtractedWorkload[K]
  ) => {
    setIntakeState((prev) => {
      const next = {
        ...prev,
        reviewDrafts: prev.reviewDrafts.map((item) =>
          item.draftId === draftId
            ? updateReviewDraftField(item, field, value)
            : item
        ),
      };
      persistDraft(activeTab, next, manualLines);
      return next;
    });
  };

  const handleApproveDraft = (draftId: string) => {
    setSaveError(null);
    const result = approveReviewDraft(
      { ...intakeState, workloads: stored.workloads },
      draftId
    );

    if (!result.approved) {
      setIntakeState(result.nextState);
      return;
    }

    const addedWorkload =
      result.nextState.workloads[result.nextState.workloads.length - 1];

    if (addedWorkload) {
      const outcome = addWorkloadToList(stored.workloads, addedWorkload);
      if (!outcome.ok) {
        setSaveError(outcome.error);
        return;
      }
      writeWorkspaceClientSnapshot({
        workloads: outcome.workloads,
        options: stored.options,
      });
    }

    const remainingDrafts = result.nextState.reviewDrafts.length;
    const clearedNextState: IntakeState = {
      ...result.nextState,
      workloads: [],
      description: remainingDrafts === 0 ? "" : result.nextState.description,
    };
    setIntakeState(clearedNextState);

    if (remainingDrafts === 0) {
      clearIntakeDraftStorage();
      router.push("/workloads?added=1");
      return;
    }

    persistDraft(activeTab, clearedNextState, manualLines);
    setAddedCountThisSession((c) => c + 1);
  };

  const handleDiscardDraft = (draftId: string) => {
    setIntakeState((prev) => {
      const next = {
        ...prev,
        reviewDrafts: prev.reviewDrafts.filter((d) => d.draftId !== draftId),
      };
      persistDraft(activeTab, next, manualLines);
      return next;
    });
  };

  const handleAddManualWorkloads = (newWorkloads: Workload[]) => {
    setSaveError(null);
    let workingList = stored.workloads;

    for (const wl of newWorkloads) {
      const outcome = addWorkloadToList(workingList, wl);
      if (!outcome.ok) {
        setSaveError(outcome.error);
        return;
      }
      workingList = outcome.workloads;
    }

    writeWorkspaceClientSnapshot({
      workloads: workingList,
      options: stored.options,
    });

    clearIntakeDraftStorage();
    router.push("/workloads?added=1");
  };

  const handleCancel = () => {
    clearIntakeDraftStorage();
    router.push("/workloads");
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="space-y-3 border-b border-border pb-5">
        <Link
          href="/workloads"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Workloads
        </Link>

        <div>
          <h1
            id="new-workload-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Add Workload
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Describe your LLM usage for AI-assisted Gemini extraction or enter
            one or more workload lines manually. In-progress drafts persist across
            page reloads.
          </p>
        </div>
      </div>

      {addedCountThisSession > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-600/30 bg-accent px-4 py-3 text-xs text-accent-foreground"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>{addedCountThisSession}</strong> workload
              {addedCountThisSession === 1 ? "" : "s"} saved to your workspace.{" "}
              {intakeState.reviewDrafts.length} draft
              {intakeState.reviewDrafts.length === 1 ? "" : "s"} remaining to
              review below.
            </span>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/workloads">Done — View Workloads</Link>
          </Button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {saveError}
        </div>
      )}

      {/* Intake Mode Switcher */}
      <section className="rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xs">
        <div
          role="tablist"
          aria-label="Workload entry method"
          className="mb-6 inline-flex w-full flex-col gap-1.5 rounded-xl border border-border bg-muted/60 p-1.5 sm:w-auto sm:flex-row"
        >
          <button
            type="button"
            role="tab"
            id="tab-ai-intake"
            aria-selected={activeTab === "ai"}
            onClick={() => handleTabSwitch("ai")}
            className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === "ai"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sparkles
              className={`h-4 w-4 ${activeTab === "ai" ? "text-emerald-700" : ""}`}
              aria-hidden="true"
            />
            Describe with AI (Gemini)
          </button>

          <button
            type="button"
            role="tab"
            id="tab-manual-intake"
            aria-selected={activeTab === "manual"}
            onClick={() => handleTabSwitch("manual")}
            className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === "manual"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Manual Workload Entry
          </button>
        </div>

        {activeTab === "ai" ? (
          <div role="tabpanel" aria-labelledby="tab-ai-intake" className="space-y-6">
            <NaturalLanguageIntake
              description={intakeState.description}
              isExtracting={intakeState.isExtracting}
              errorMessage={intakeState.extractionError}
              onDescriptionChange={(text) =>
                setIntakeState((prev) => {
                  const next = { ...prev, description: text };
                  persistDraft(activeTab, next, manualLines);
                  return next;
                })
              }
              onExtract={handleExtract}
              onSwitchToManual={() => handleTabSwitch("manual")}
            />

            {intakeState.reviewDrafts.length > 0 && (
              <div className="border-t border-border pt-6">
                <ExtractionReviewPanel
                  summary={intakeState.extractionSummary}
                  assumptions={intakeState.extractionAssumptions}
                  warnings={intakeState.extractionWarnings}
                  drafts={intakeState.reviewDrafts}
                  onUpdateField={handleUpdateDraftField}
                  onApproveDraft={handleApproveDraft}
                  onDiscardDraft={handleDiscardDraft}
                />
              </div>
            )}
          </div>
        ) : (
          <div role="tabpanel" aria-labelledby="tab-manual-intake">
            <ManualWorkloadForm
              initialLines={manualLines}
              onDraftLinesChange={(nextLines) => {
                setManualLines(nextLines);
                persistDraft(activeTab, intakeState, nextLines);
              }}
              onAddWorkloads={handleAddManualWorkloads}
              onCancel={handleCancel}
            />
          </div>
        )}
      </section>
    </div>
  );
}

export function NewWorkloadPageClient() {
  const hydrated = useIsHydrated();

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-4xl space-y-6" aria-label="Loading workload intake">
        <div className="h-20 animate-pulse rounded-xl border border-border bg-card" />
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      </div>
    );
  }

  return <NewWorkloadFormShell />;
}
