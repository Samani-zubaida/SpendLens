"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Eye,
  Filter,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  writeCalculationClientSnapshot,
  writeWorkspaceClientSnapshot,
} from "@/components/calculator/storage";
import {
  removeWorkloadAtIndex,
  runSavingsCalculation,
  updateWorkloadAtIndex,
} from "@/components/calculator/workspace-state";
import { formatUsd } from "@/components/dashboard/dashboard-selectors";
import {
  useIsHydrated,
  useWorkspaceCalculationState,
} from "@/components/layout/use-spendlens-stores";
import { Button } from "@/components/ui/button";
import { getModelById, getModelsByProvider } from "@/data/model-pricing";
import {
  PROVIDER_IDS,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENTS,
  QUALITY_TIER_LABELS,
  QualityRequirementSchema,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  TaskTypeSchema,
  WorkloadSchema,
  type ProviderId,
  type QualityRequirement,
  type TaskType,
  type Workload,
} from "@/lib/schemas";

interface EditDraftValues {
  name: string;
  provider: ProviderId;
  modelId: string;
  monthlyRequests: string;
  avgInputTokens: string;
  avgOutputTokens: string;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  repeatedPrefixPercent: string;
  deferrable24hPercent: string;
  notes: string;
}

function toEditDraft(workload: Workload): EditDraftValues {
  return {
    name: workload.name ?? "",
    provider: workload.provider,
    modelId: workload.modelId,
    monthlyRequests: String(workload.monthlyRequests),
    avgInputTokens: String(workload.avgInputTokens),
    avgOutputTokens: String(workload.avgOutputTokens),
    taskType: TaskTypeSchema.catch("chat").parse(workload.taskType),
    qualityRequirement: QualityRequirementSchema.catch(
      "good_enough_is_fine"
    ).parse(workload.qualityRequirement),
    repeatedPrefixPercent: String(workload.repeatedPrefixPercent),
    deferrable24hPercent: String(workload.deferrable24hPercent),
    notes: workload.notes ?? "",
  };
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : NaN;
}

export function WorkloadsPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const formId = useId();
  const hydrated = useIsHydrated();
  const { workspace, calculation, isStale } = useWorkspaceCalculationState();

  const [searchQuery, setSearchQuery] = useState("");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [qualityFilter, setQualityFilter] = useState<string>("all");

  const [dismissedAddedBanner, setDismissedAddedBanner] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  // Dialog refs and modal state
  const viewDialogRef = useRef<HTMLDialogElement | null>(null);
  const editDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);

  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraftValues | null>(null);
  const [editErrors, setEditErrors] = useState<Partial<Record<string, string>>>(
    {}
  );
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const workloads = workspace.workloads;
  const showAddedBanner =
    searchParams?.get("added") === "1" && !dismissedAddedBanner;

  // Map workload index -> calculated baseline cost ONLY when calculation is present & current (not stale)
  const currentCostByIndex = useMemo(() => {
    if (!calculation.snapshot || isStale) {
      return null;
    }
    return calculation.snapshot.summary.workloads;
  }, [calculation.snapshot, isStale]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workloads
      .map((wl, originalIndex) => ({ workload: wl, originalIndex }))
      .filter(({ workload, originalIndex }) => {
        if (providerFilter !== "all" && workload.provider !== providerFilter) {
          return false;
        }
        if (
          qualityFilter !== "all" &&
          workload.qualityRequirement !== qualityFilter
        ) {
          return false;
        }
        if (!q) return true;
        const label = (workload.name || `Workload ${originalIndex + 1}`).toLowerCase();
        const providerLabel = PROVIDER_LABELS[workload.provider].toLowerCase();
        const modelInfo = getModelById(workload.provider, workload.modelId);
        const modelName = modelInfo?.displayName.toLowerCase() ?? "";
        return (
          label.includes(q) ||
          workload.modelId.toLowerCase().includes(q) ||
          providerLabel.includes(q) ||
          modelName.includes(q)
        );
      });
  }, [workloads, searchQuery, providerFilter, qualityFilter]);

  const openViewModal = (index: number) => {
    setViewIndex(index);
    viewDialogRef.current?.showModal();
  };

  const closeViewModal = () => {
    viewDialogRef.current?.close();
    setViewIndex(null);
  };

  const openEditModal = (index: number) => {
    const target = workloads[index];
    if (!target) return;
    setEditIndex(index);
    setEditDraft(toEditDraft(target));
    setEditErrors({});
    editDialogRef.current?.showModal();
  };

  const closeEditModal = () => {
    editDialogRef.current?.close();
    setEditIndex(null);
    setEditDraft(null);
    setEditErrors({});
  };

  const openDeleteModal = (index: number) => {
    setDeleteIndex(index);
    deleteDialogRef.current?.showModal();
  };

  const closeDeleteModal = () => {
    deleteDialogRef.current?.close();
    setDeleteIndex(null);
  };

  const handleEditField = <K extends keyof EditDraftValues>(
    field: K,
    value: EditDraftValues[K]
  ) => {
    if (!editDraft) return;
    let nextDraft: EditDraftValues = { ...editDraft, [field]: value };
    if (field === "provider") {
      const models = getModelsByProvider(value as ProviderId);
      nextDraft = {
        ...nextDraft,
        modelId: models[0]?.id ?? "",
      };
    }
    setEditDraft(nextDraft);
  };

  const handleSaveEdit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editIndex === null || !editDraft) return;

    const existing = workloads[editIndex];
    const candidate = {
      id: existing?.id,
      name: editDraft.name.trim() || undefined,
      provider: editDraft.provider,
      modelId: editDraft.modelId,
      monthlyRequests: parseOptionalNumber(editDraft.monthlyRequests),
      avgInputTokens: parseOptionalNumber(editDraft.avgInputTokens),
      avgOutputTokens: parseOptionalNumber(editDraft.avgOutputTokens),
      taskType: editDraft.taskType,
      qualityRequirement: editDraft.qualityRequirement,
      repeatedPrefixPercent:
        parseOptionalNumber(editDraft.repeatedPrefixPercent) ?? 0,
      deferrable24hPercent:
        parseOptionalNumber(editDraft.deferrable24hPercent) ?? 0,
      notes: editDraft.notes.trim() || undefined,
    };

    const parsed = WorkloadSchema.safeParse(candidate);
    if (!parsed.success) {
      const fieldErrs: Partial<Record<string, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "_form");
        if (!fieldErrs[key]) {
          fieldErrs[key] = issue.message;
        }
      }
      setEditErrors(fieldErrs);
      return;
    }

    const updated = updateWorkloadAtIndex(workloads, editIndex, parsed.data);
    if (!updated.ok) {
      setEditErrors({ _form: updated.error });
      return;
    }

    writeWorkspaceClientSnapshot({
      workloads: updated.workloads,
      options: workspace.options,
    });
    setActionBanner(
      `Updated "${parsed.data.name || `Workload ${editIndex + 1}`}".`
    );
    closeEditModal();
  };

  const handleConfirmDelete = () => {
    if (deleteIndex === null) return;
    const removedName =
      workloads[deleteIndex]?.name || `Workload ${deleteIndex + 1}`;
    const next = removeWorkloadAtIndex(workloads, deleteIndex);
    writeWorkspaceClientSnapshot({
      workloads: next,
      options: workspace.options,
    });
    setActionBanner(`Removed "${removedName}".`);
    closeDeleteModal();
  };

  const handleCalculateCosts = () => {
    if (workloads.length === 0 || isCalculating) return;
    setCalcError(null);
    setIsCalculating(true);

    const outcome = runSavingsCalculation(workloads, workspace.options);
    if (!outcome.ok) {
      setIsCalculating(false);
      setCalcError(outcome.error);
      return;
    }

    writeCalculationClientSnapshot({
      workloads,
      options: workspace.options,
      summary: outcome.summary,
    });
    router.push("/analysis");
  };

  const viewedWorkload = viewIndex !== null ? workloads[viewIndex] : null;
  const viewedBreakdown =
    viewIndex !== null && currentCostByIndex
      ? currentCostByIndex[viewIndex]
      : null;
  const deleteTarget = deleteIndex !== null ? workloads[deleteIndex] : null;

  const inputClass =
    "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  if (!hydrated) {
    return (
      <div className="space-y-6" aria-label="Loading workloads">
        <div className="h-16 animate-pulse rounded-xl border border-border bg-card" />
        <div className="h-72 animate-pulse rounded-xl border border-border bg-card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <h1
            id="workloads-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Workloads
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your AI workloads and understand their usage patterns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            asChild
            variant="outline"
            className="min-h-10 gap-2"
          >
            <Link href="/workloads/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Workload
            </Link>
          </Button>
          <Button
            type="button"
            disabled={workloads.length === 0 || isCalculating}
            onClick={handleCalculateCosts}
            className="min-h-10 gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            {isCalculating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Calculator className="h-4 w-4" aria-hidden="true" />
            )}
            Calculate Costs
          </Button>
        </div>
      </div>

      {/* Banners */}
      {showAddedBanner && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-600/30 bg-accent px-4 py-3 text-xs text-accent-foreground"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Workload added to your portfolio. Add another or run{" "}
              <strong>Calculate Costs</strong> to inspect your savings.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="xs"
              onClick={handleCalculateCosts}
              disabled={workloads.length === 0 || isCalculating}
              className="bg-emerald-700 text-white hover:bg-emerald-800"
            >
              Calculate Costs
            </Button>
            <button
              type="button"
              onClick={() => setDismissedAddedBanner(true)}
              aria-label="Dismiss notification"
              className="rounded p-1 hover:bg-emerald-700/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {actionBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-foreground"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span>{actionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            aria-label="Dismiss status message"
            className="rounded p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {workspace.warning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{workspace.warning}</span>
        </div>
      )}

      {calcError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{calcError}</span>
        </div>
      )}

      {/* Search & Filters */}
      {workloads.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <label htmlFor={`${formId}-search`} className="sr-only">
              Search workloads by name, provider, or model
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={`${formId}-search`}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by workload name or model ID..."
              className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filter:</span>
            </div>

            <label htmlFor={`${formId}-provider-filter`} className="sr-only">
              Filter by provider
            </label>
            <select
              id={`${formId}-provider-filter`}
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">All Providers</option>
              {PROVIDER_IDS.map((pid) => (
                <option key={pid} value={pid}>
                  {PROVIDER_LABELS[pid]}
                </option>
              ))}
            </select>

            <label htmlFor={`${formId}-quality-filter`} className="sr-only">
              Filter by quality requirement
            </label>
            <select
              id={`${formId}-quality-filter`}
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value)}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">All Quality Requirements</option>
              {QUALITY_REQUIREMENTS.map((tier) => (
                <option key={tier} value={tier}>
                  {QUALITY_TIER_LABELS[tier]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Workload List / Empty State */}
      {workloads.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <Layers
            className="h-10 w-10 text-muted-foreground/60"
            aria-hidden="true"
          />
          <h2 className="mt-4 text-base font-semibold text-foreground">
            No workloads configured yet
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
            Add your first LLM workload via Gemini natural-language extraction or
            manual parameters to start modeling API spend.
          </p>
          <Button
            asChild
            size="lg"
            className="mt-5 min-h-11 gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/workloads/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Your First Workload
            </Link>
          </Button>
        </section>
      ) : filteredEntries.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <p className="text-sm font-medium text-foreground">
            No workloads match your search or filters
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              setSearchQuery("");
              setProviderFilter("all");
              setQualityFilter("all");
            }}
          >
            Clear Search &amp; Filters
          </Button>
        </section>
      ) : (
        <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2
              id="workloads-table-heading"
              className="text-sm font-semibold text-foreground"
            >
              Configured Workloads ({filteredEntries.length}
              {filteredEntries.length !== workloads.length
                ? ` of ${workloads.length}`
                : ""}
              )
            </h2>
            {workloads.length > 0 && isStale && (
              <span className="text-xs font-medium text-amber-700">
                Estimated costs hidden until recalculated
              </span>
            )}
          </div>

          <div
            className="spendlens-table-container"
            role="region"
            tabIndex={0}
            aria-labelledby="workloads-table-heading"
          >
            <table className="spendlens-responsive-table text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold text-muted-foreground">
                  <th scope="col" className="py-3 pr-4">
                    Workload
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    Model
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Request Volume
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Input Tokens
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Output Tokens
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Estimated Cost
                  </th>
                  <th scope="col" className="py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredEntries.map(({ workload, originalIndex }) => {
                  const displayName =
                    workload.name || `Workload ${originalIndex + 1}`;
                  const modelCatalogEntry = getModelById(
                    workload.provider,
                    workload.modelId
                  );
                  const calcItem = currentCostByIndex?.[originalIndex];

                  return (
                    <tr
                      key={workload.id ?? `wl-row-${originalIndex}`}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <th
                        scope="row"
                        className="py-3.5 pr-4 align-middle font-semibold text-foreground"
                      >
                        <span className="block">{displayName}</span>
                        <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                          {TASK_TYPE_LABELS[workload.taskType]} •{" "}
                          {QUALITY_TIER_LABELS[workload.qualityRequirement]}
                        </span>
                      </th>

                      <td
                        data-label="Model"
                        className="py-3.5 pr-4 align-middle text-xs"
                      >
                        <span className="font-medium text-foreground">
                          {modelCatalogEntry?.displayName ?? workload.modelId}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
                          {PROVIDER_LABELS[workload.provider]} •{" "}
                          {workload.modelId}
                        </span>
                      </td>

                      <td
                        data-label="Request Volume"
                        className="py-3.5 pr-4 align-middle text-right font-medium tabular-nums"
                      >
                        {workload.monthlyRequests.toLocaleString()}
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          req/mo
                        </span>
                      </td>

                      <td
                        data-label="Input Tokens"
                        className="py-3.5 pr-4 align-middle text-right tabular-nums text-muted-foreground"
                      >
                        {workload.avgInputTokens.toLocaleString()}
                      </td>

                      <td
                        data-label="Output Tokens"
                        className="py-3.5 pr-4 align-middle text-right tabular-nums text-muted-foreground"
                      >
                        {workload.avgOutputTokens.toLocaleString()}
                      </td>

                      <td
                        data-label="Estimated Cost"
                        className="py-3.5 pr-4 align-middle text-right tabular-nums"
                      >
                        {calcItem ? (
                          calcItem.baseline.pricingResolved &&
                          calcItem.baseline.totalMonthlyCost !== null ? (
                            <span className="font-semibold text-foreground">
                              {formatUsd(calcItem.baseline.totalMonthlyCost)}
                              <span className="block text-[11px] font-normal text-muted-foreground">
                                baseline / mo
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              Unavailable
                            </span>
                          )
                        ) : (
                          <span className="inline-flex rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {isStale ? "Needs refresh" : "Not calculated"}
                          </span>
                        )}
                      </td>

                      <td
                        data-label="Actions"
                        className="py-3.5 align-middle text-right"
                      >
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            aria-label={`View ${displayName}`}
                            onClick={() => openViewModal(originalIndex)}
                            className="gap-1"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>View</span>
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            aria-label={`Edit ${displayName}`}
                            onClick={() => openEditModal(originalIndex)}
                            className="gap-1"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="destructive"
                            aria-label={`Delete ${displayName}`}
                            onClick={() => openDeleteModal(originalIndex)}
                            className="gap-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* View Workload Modal */}
      <dialog
        ref={viewDialogRef}
        aria-labelledby="view-workload-title"
        onCancel={closeViewModal}
        className="m-auto w-[min(36rem,calc(100dvw-2rem))] rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-slate-950/40"
      >
        {viewedWorkload && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2
                  id="view-workload-title"
                  className="text-lg font-semibold text-foreground"
                >
                  {viewedWorkload.name || `Workload ${(viewIndex ?? 0) + 1}`}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {PROVIDER_LABELS[viewedWorkload.provider]} •{" "}
                  <span className="font-mono">{viewedWorkload.modelId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeViewModal}
                aria-label="Close details dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Monthly Requests</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {viewedWorkload.monthlyRequests.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Tokens (In / Out)</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {viewedWorkload.avgInputTokens.toLocaleString()} /{" "}
                  {viewedWorkload.avgOutputTokens.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Task Type</dt>
                <dd className="mt-1 font-medium text-foreground">
                  {TASK_TYPE_LABELS[viewedWorkload.taskType]}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Quality Requirement</dt>
                <dd className="mt-1 font-medium text-foreground">
                  {QUALITY_TIER_LABELS[viewedWorkload.qualityRequirement]}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Repeated Prefix</dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {viewedWorkload.repeatedPrefixPercent}%
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <dt className="text-muted-foreground">Deferrable up to 24h</dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {viewedWorkload.deferrable24hPercent}%
                </dd>
              </div>
            </dl>

            {viewedBreakdown && (
              <div className="rounded-lg border border-emerald-600/25 bg-accent/50 p-3.5 text-xs">
                <p className="font-semibold text-foreground">
                  Latest Calculated Estimate
                </p>
                <p className="mt-1 text-muted-foreground tabular-nums">
                  Baseline:{" "}
                  <strong className="text-foreground">
                    {formatUsd(viewedBreakdown.baseline.totalMonthlyCost)}/mo
                  </strong>{" "}
                  • Optimized:{" "}
                  <strong className="text-emerald-700">
                    {formatUsd(viewedBreakdown.combined.optimizedMonthlyCost)}/mo
                  </strong>
                </p>
              </div>
            )}

            {viewedWorkload.notes && (
              <div className="rounded-lg border border-border bg-background p-3 text-xs">
                <p className="font-medium text-foreground">Notes</p>
                <p className="mt-1 text-muted-foreground">
                  {viewedWorkload.notes}
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const idx = viewIndex;
                  closeViewModal();
                  if (idx !== null) openEditModal(idx);
                }}
              >
                Edit Workload
              </Button>
              <Button type="button" autoFocus onClick={closeViewModal}>
                Close
              </Button>
            </div>
          </div>
        )}
      </dialog>

      {/* Edit Workload Modal */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="edit-workload-title"
        onCancel={closeEditModal}
        className="m-auto w-[min(42rem,calc(100dvw-2rem))] rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-slate-950/40"
      >
        {editDraft && (
          <form onSubmit={handleSaveEdit} noValidate className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2
                  id="edit-workload-title"
                  className="text-lg font-semibold text-foreground"
                >
                  Edit Workload
                </h2>
                <p className="text-xs text-muted-foreground">
                  Changes validate against WorkloadSchema before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Close edit dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {editErrors._form && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {editErrors._form}
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor={`${formId}-edit-name`}
                  className="block text-xs font-medium text-foreground"
                >
                  Workload name
                </label>
                <input
                  id={`${formId}-edit-name`}
                  type="text"
                  autoFocus
                  value={editDraft.name}
                  onChange={(e) => handleEditField("name", e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-provider`}
                  className="block text-xs font-medium text-foreground"
                >
                  Provider
                </label>
                <select
                  id={`${formId}-edit-provider`}
                  value={editDraft.provider}
                  onChange={(e) =>
                    handleEditField("provider", e.target.value as ProviderId)
                  }
                  className={inputClass}
                >
                  {PROVIDER_IDS.map((pid) => (
                    <option key={pid} value={pid}>
                      {PROVIDER_LABELS[pid]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-model`}
                  className="block text-xs font-medium text-foreground"
                >
                  Model
                </label>
                <select
                  id={`${formId}-edit-model`}
                  value={editDraft.modelId}
                  onChange={(e) => handleEditField("modelId", e.target.value)}
                  aria-invalid={editErrors.modelId ? "true" : undefined}
                  className={inputClass}
                >
                  {getModelsByProvider(editDraft.provider).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName} ({m.id})
                    </option>
                  ))}
                </select>
                {editErrors.modelId && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.modelId}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-requests`}
                  className="block text-xs font-medium text-foreground"
                >
                  Monthly requests *
                </label>
                <input
                  id={`${formId}-edit-requests`}
                  type="text"
                  inputMode="numeric"
                  value={editDraft.monthlyRequests}
                  onChange={(e) =>
                    handleEditField("monthlyRequests", e.target.value)
                  }
                  aria-invalid={editErrors.monthlyRequests ? "true" : undefined}
                  className={inputClass}
                />
                {editErrors.monthlyRequests && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.monthlyRequests}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-input`}
                  className="block text-xs font-medium text-foreground"
                >
                  Avg input tokens *
                </label>
                <input
                  id={`${formId}-edit-input`}
                  type="text"
                  inputMode="numeric"
                  value={editDraft.avgInputTokens}
                  onChange={(e) =>
                    handleEditField("avgInputTokens", e.target.value)
                  }
                  aria-invalid={editErrors.avgInputTokens ? "true" : undefined}
                  className={inputClass}
                />
                {editErrors.avgInputTokens && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.avgInputTokens}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-output`}
                  className="block text-xs font-medium text-foreground"
                >
                  Avg output tokens *
                </label>
                <input
                  id={`${formId}-edit-output`}
                  type="text"
                  inputMode="numeric"
                  value={editDraft.avgOutputTokens}
                  onChange={(e) =>
                    handleEditField("avgOutputTokens", e.target.value)
                  }
                  aria-invalid={editErrors.avgOutputTokens ? "true" : undefined}
                  className={inputClass}
                />
                {editErrors.avgOutputTokens && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.avgOutputTokens}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-task`}
                  className="block text-xs font-medium text-foreground"
                >
                  Task type
                </label>
                <select
                  id={`${formId}-edit-task`}
                  value={editDraft.taskType}
                  onChange={(e) =>
                    handleEditField("taskType", e.target.value as TaskType)
                  }
                  className={inputClass}
                >
                  {TASK_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {TASK_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-quality`}
                  className="block text-xs font-medium text-foreground"
                >
                  Quality requirement
                </label>
                <select
                  id={`${formId}-edit-quality`}
                  value={editDraft.qualityRequirement}
                  onChange={(e) =>
                    handleEditField(
                      "qualityRequirement",
                      e.target.value as QualityRequirement
                    )
                  }
                  className={inputClass}
                >
                  {QUALITY_REQUIREMENTS.map((q) => (
                    <option key={q} value={q}>
                      {QUALITY_TIER_LABELS[q]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-prefix`}
                  className="block text-xs font-medium text-foreground"
                >
                  Repeated prefix (%)
                </label>
                <input
                  id={`${formId}-edit-prefix`}
                  type="text"
                  inputMode="decimal"
                  value={editDraft.repeatedPrefixPercent}
                  onChange={(e) =>
                    handleEditField("repeatedPrefixPercent", e.target.value)
                  }
                  aria-invalid={
                    editErrors.repeatedPrefixPercent ? "true" : undefined
                  }
                  className={inputClass}
                />
                {editErrors.repeatedPrefixPercent && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.repeatedPrefixPercent}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${formId}-edit-batch`}
                  className="block text-xs font-medium text-foreground"
                >
                  Deferrable 24h (%)
                </label>
                <input
                  id={`${formId}-edit-batch`}
                  type="text"
                  inputMode="decimal"
                  value={editDraft.deferrable24hPercent}
                  onChange={(e) =>
                    handleEditField("deferrable24hPercent", e.target.value)
                  }
                  aria-invalid={
                    editErrors.deferrable24hPercent ? "true" : undefined
                  }
                  className={inputClass}
                />
                {editErrors.deferrable24hPercent && (
                  <p className="mt-1 text-xs text-destructive">
                    {editErrors.deferrable24hPercent}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={closeEditModal}>
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-slate-900 text-white hover:bg-slate-800"
              >
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </dialog>

      {/* Delete Confirmation Modal */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-workload-title"
        onCancel={closeDeleteModal}
        className="m-auto w-[min(28rem,calc(100dvw-2rem))] rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-slate-950/40"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <h2
              id="delete-workload-title"
              className="text-base font-semibold text-foreground"
            >
              Remove workload from workspace?
            </h2>
            <p className="text-sm text-muted-foreground">
              This will remove{" "}
              <strong className="text-foreground">
                {deleteTarget.name || `Workload ${(deleteIndex ?? 0) + 1}`}
              </strong>{" "}
              from your local workspace list. Previously saved public reports in
              Supabase are not affected.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                autoFocus
                onClick={closeDeleteModal}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirmDelete}
              >
                Delete Workload
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
