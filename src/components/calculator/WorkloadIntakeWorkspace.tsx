"use client";

import React, { useState, useSyncExternalStore } from "react";
import { AlertTriangle, FileText, Sparkles, X } from "lucide-react";
import { ResultsDashboard } from "@/components/dashboard/ResultsDashboard";
import { Button } from "@/components/ui/button";
import type {
  EngineOptions,
  ExtractedWorkload,
  NaturalLanguageExtractionResult,
  Workload,
} from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import { ExtractionReviewPanel } from "./ExtractionReviewPanel";
import { ManualWorkloadForm } from "./ManualWorkloadForm";
import { NaturalLanguageIntake } from "./NaturalLanguageIntake";
import { OptimizationSettingsPanel } from "./OptimizationSettingsPanel";
import { WorkloadListSection } from "./WorkloadListSection";
import {
  applyExtractionFailure,
  applyExtractionSuccess,
  approveReviewDraft,
  createInitialIntakeState,
  updateReviewDraftField,
} from "./intake-state";
import {
  clearWorkspaceStorage,
  getWorkspaceClientSnapshot,
  getWorkspaceServerSnapshot,
  subscribeWorkspaceStore,
  writeWorkspaceClientSnapshot,
} from "./storage";
import {
  addWorkloadToList,
  removeWorkloadAtIndex,
  runSavingsCalculation,
  updateWorkloadAtIndex,
} from "./workspace-state";

export function WorkloadIntakeWorkspace() {
  const stored = useSyncExternalStore(
    subscribeWorkspaceStore,
    getWorkspaceClientSnapshot,
    getWorkspaceServerSnapshot
  );

  const [intakeState, setIntakeState] = useState(createInitialIntakeState);
  const [announcement, setAnnouncement] = useState("");
  const [dismissedStorageWarning, setDismissedStorageWarning] = useState(false);

  const [calculationSummary, setCalculationSummary] =
    useState<PortfolioOptimizationSummary | null>(null);
  const [calculationError, setCalculationError] = useState<string | null>(null);
  const [isResultStale, setIsResultStale] = useState(false);

  const handleExtract = async () => {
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
          "AI extraction could not complete. Please continue using manual workload entry.";
        setIntakeState((prev) => applyExtractionFailure(prev, message));
        setAnnouncement(message);
        return;
      }

      setIntakeState((prev) => applyExtractionSuccess(prev, payload.data!));
      setAnnouncement(
        `Extracted ${payload.data.workloads.length} draft workload(s). Review and edit fields before adding.`
      );
    } catch {
      const fallback =
        "Network error while contacting extraction service. Your description is preserved—please try again or switch to manual entry.";
      setIntakeState((prev) => applyExtractionFailure(prev, fallback));
      setAnnouncement(fallback);
    }
  };

  const handleUpdateDraftField = <K extends keyof ExtractedWorkload>(
    draftId: string,
    field: K,
    value: ExtractedWorkload[K]
  ) => {
    setIntakeState((prev) => ({
      ...prev,
      reviewDrafts: prev.reviewDrafts.map((item) =>
        item.draftId === draftId
          ? updateReviewDraftField(item, field, value)
          : item
      ),
    }));
  };

  const handleApproveDraft = (draftId: string) => {
    const result = approveReviewDraft(
      { ...intakeState, workloads: stored.workloads },
      draftId
    );

    if (!result.approved) {
      setIntakeState(result.nextState);
      setAnnouncement(
        "Please fill or correct highlighted required fields before adding."
      );
      return;
    }

    const addedWorkload =
      result.nextState.workloads[result.nextState.workloads.length - 1];
    if (addedWorkload) {
      const addOutcome = addWorkloadToList(stored.workloads, addedWorkload);
      if (!addOutcome.ok) {
        setCalculationError(addOutcome.error);
        setAnnouncement(addOutcome.error);
        return;
      }
      writeWorkspaceClientSnapshot({
        workloads: addOutcome.workloads,
        options: stored.options,
      });
      setIsResultStale(calculationSummary !== null);
    }

    setIntakeState({
      ...result.nextState,
      workloads: [],
    });
    setAnnouncement("Reviewed workload validated and added to your list.");
  };

  const handleDiscardDraft = (draftId: string) => {
    setIntakeState((prev) => ({
      ...prev,
      reviewDrafts: prev.reviewDrafts.filter((d) => d.draftId !== draftId),
    }));
    setAnnouncement("Draft discarded.");
  };

  const handleAddManualWorkload = (workload: Workload) => {
    const outcome = addWorkloadToList(stored.workloads, workload);
    if (!outcome.ok) {
      setCalculationError(outcome.error);
      setAnnouncement(outcome.error);
      return;
    }

    writeWorkspaceClientSnapshot({
      workloads: outcome.workloads,
      options: stored.options,
    });
    setCalculationError(null);
    if (calculationSummary !== null) {
      setIsResultStale(true);
    }
    setAnnouncement("Manual workload added to your list.");
  };

  const handleUpdateWorkload = (index: number, updated: Workload): boolean => {
    const outcome = updateWorkloadAtIndex(stored.workloads, index, updated);
    if (!outcome.ok) {
      setAnnouncement(outcome.error);
      return false;
    }

    writeWorkspaceClientSnapshot({
      workloads: outcome.workloads,
      options: stored.options,
    });
    if (calculationSummary !== null) {
      setIsResultStale(true);
    }
    setAnnouncement("Workload updated.");
    return true;
  };

  const handleRemoveWorkload = (index: number) => {
    const nextWorkloads = removeWorkloadAtIndex(stored.workloads, index);
    writeWorkspaceClientSnapshot({
      workloads: nextWorkloads,
      options: stored.options,
    });

    if (nextWorkloads.length === 0) {
      setCalculationSummary(null);
      setCalculationError(null);
      setIsResultStale(false);
    } else if (calculationSummary !== null) {
      setIsResultStale(true);
    }

    setAnnouncement("Workload removed from your list.");
  };

  const handleOptionsChange = (nextOptions: EngineOptions) => {
    writeWorkspaceClientSnapshot({
      workloads: stored.workloads,
      options: nextOptions,
    });
    if (calculationSummary !== null) {
      setIsResultStale(true);
    }
  };

  const handleCalculateSavings = () => {
    const outcome = runSavingsCalculation(stored.workloads, stored.options);
    if (!outcome.ok) {
      setCalculationError(outcome.error);
      setAnnouncement(outcome.error);
      return;
    }

    setCalculationSummary(outcome.summary);
    setCalculationError(null);
    setIsResultStale(false);
    setAnnouncement(
      `Calculated deterministic savings across ${outcome.summary.workloads.length} workload(s).`
    );
  };

  const handleDismissStorageWarning = () => {
    setDismissedStorageWarning(true);
    clearWorkspaceStorage();
    writeWorkspaceClientSnapshot({
      workloads: stored.workloads,
      options: stored.options,
    });
  };

  return (
    <div className="space-y-8">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {stored.warning && !dismissedStorageWarning && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <p>{stored.warning}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleDismissStorageWarning}
            aria-label="Dismiss storage recovery notice"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-6 text-card-foreground">
        <div
          role="tablist"
          aria-label="Workload intake method"
          className="mb-6 flex flex-wrap gap-2 border-b border-border pb-4"
        >
          <Button
            type="button"
            role="tab"
            aria-selected={intakeState.activeTab === "ai"}
            variant={intakeState.activeTab === "ai" ? "default" : "outline"}
            onClick={() =>
              setIntakeState((prev) => ({ ...prev, activeTab: "ai" }))
            }
            className="min-h-11 gap-2"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Describe with AI (Gemini)
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={intakeState.activeTab === "manual"}
            variant={intakeState.activeTab === "manual" ? "default" : "outline"}
            onClick={() =>
              setIntakeState((prev) => ({ ...prev, activeTab: "manual" }))
            }
            className="min-h-11 gap-2"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Manual Workload Entry
          </Button>
        </div>

        {intakeState.activeTab === "ai" ? (
          <NaturalLanguageIntake
            description={intakeState.description}
            isExtracting={intakeState.isExtracting}
            errorMessage={intakeState.extractionError}
            onDescriptionChange={(description) =>
              setIntakeState((prev) => ({ ...prev, description }))
            }
            onExtract={handleExtract}
            onSwitchToManual={() =>
              setIntakeState((prev) => ({ ...prev, activeTab: "manual" }))
            }
          />
        ) : (
          <ManualWorkloadForm onAddWorkload={handleAddManualWorkload} />
        )}
      </div>

      <ExtractionReviewPanel
        summary={intakeState.extractionSummary}
        assumptions={intakeState.extractionAssumptions}
        warnings={intakeState.extractionWarnings}
        drafts={intakeState.reviewDrafts}
        onUpdateField={handleUpdateDraftField}
        onApproveDraft={handleApproveDraft}
        onDiscardDraft={handleDiscardDraft}
      />

      <WorkloadListSection
        workloads={stored.workloads}
        onUpdateWorkload={handleUpdateWorkload}
        onRemoveWorkload={handleRemoveWorkload}
      />

      <OptimizationSettingsPanel
        workloads={stored.workloads}
        options={stored.options}
        hasCalculatedOnce={calculationSummary !== null}
        isResultStale={isResultStale}
        onOptionsChange={handleOptionsChange}
        onCalculateSavings={handleCalculateSavings}
      />

      <ResultsDashboard
        summary={calculationSummary}
        workloads={stored.workloads}
        options={stored.options}
        error={calculationError}
        isStale={isResultStale}
        workloadCount={stored.workloads.length}
      />
    </div>
  );
}
