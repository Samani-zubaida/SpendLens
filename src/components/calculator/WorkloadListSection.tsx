"use client";

import React, { useId, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getModelsByProvider } from "@/data/model-pricing";
import {
  PROVIDER_IDS,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENTS,
  QUALITY_TIER_LABELS,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  WorkloadSchema,
  type ProviderId,
  type QualityRequirement,
  type TaskType,
  type Workload,
} from "@/lib/schemas";

interface WorkloadListSectionProps {
  workloads: Workload[];
  onUpdateWorkload: (index: number, updated: Workload) => boolean;
  onRemoveWorkload: (index: number) => void;
}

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
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    repeatedPrefixPercent: String(workload.repeatedPrefixPercent),
    deferrable24hPercent: String(workload.deferrable24hPercent),
    notes: workload.notes ?? "",
  };
}

function parseNum(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

export function WorkloadListSection({
  workloads,
  onUpdateWorkload,
  onRemoveWorkload,
}: WorkloadListSectionProps) {
  const formId = useId();
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<EditDraftValues | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof EditDraftValues, boolean>>>({});
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const startEditing = (index: number) => {
    const wl = workloads[index];
    if (!wl) return;
    setEditingIndex(index);
    setDraft(toEditDraft(wl));
    setFieldErrors({});
    setTouched({});
    setSubmittedOnce(false);
  };

  const cancelEditing = () => {
    setEditingIndex(null);
    setDraft(null);
    setFieldErrors({});
    setTouched({});
    setSubmittedOnce(false);
  };

  const validateDraft = (
    values: EditDraftValues,
    existingId?: string
  ): {
    valid: boolean;
    errors: Partial<Record<string, string>>;
    parsed?: Workload;
  } => {
    const candidate = {
      id: existingId,
      name: values.name.trim() || undefined,
      provider: values.provider,
      modelId: values.modelId,
      monthlyRequests: parseNum(values.monthlyRequests),
      avgInputTokens: parseNum(values.avgInputTokens),
      avgOutputTokens: parseNum(values.avgOutputTokens),
      taskType: values.taskType,
      qualityRequirement: values.qualityRequirement,
      repeatedPrefixPercent: parseNum(values.repeatedPrefixPercent) ?? 0,
      deferrable24hPercent: parseNum(values.deferrable24hPercent) ?? 0,
      notes: values.notes.trim() || undefined,
    };

    const result = WorkloadSchema.safeParse(candidate);
    if (result.success) {
      return { valid: true, errors: {}, parsed: result.data };
    }

    const errors: Partial<Record<string, string>> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!errors[key]) {
        errors[key] = issue.message;
      }
    }
    return { valid: false, errors };
  };

  const updateField = <K extends keyof EditDraftValues>(
    field: K,
    value: EditDraftValues[K]
  ) => {
    if (!draft || editingIndex === null) return;
    let nextDraft: EditDraftValues = { ...draft, [field]: value };

    if (field === "provider") {
      const models = getModelsByProvider(value as ProviderId);
      nextDraft = {
        ...nextDraft,
        modelId: models[0]?.id ?? "",
      };
    }

    setDraft(nextDraft);
    const existingId = workloads[editingIndex]?.id;
    const validation = validateDraft(nextDraft, existingId);
    setFieldErrors(validation.errors);
  };

  const handleSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || editingIndex === null) return;
    setSubmittedOnce(true);

    const existingId = workloads[editingIndex]?.id;
    const validation = validateDraft(draft, existingId);
    setFieldErrors(validation.errors);

    if (!validation.valid || !validation.parsed) {
      return;
    }

    const saved = onUpdateWorkload(editingIndex, validation.parsed);
    if (saved) {
      cancelEditing();
    }
  };

  const shouldShowError = (field: keyof EditDraftValues): boolean =>
    Boolean((submittedOnce || touched[field]) && fieldErrors[field]);

  const inputClassName =
    "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section
      aria-labelledby="validated-workloads-heading"
      className="rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="validated-workloads-heading"
            className="text-base font-semibold"
          >
            Validated Workloads ({workloads.length})
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Review, edit, or remove approved workloads before running the
            deterministic cost engine. Saved automatically in your browser.
          </p>
        </div>
        {workloads.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Ready to Calculate
          </span>
        )}
      </div>

      {workloads.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No workloads added yet. Describe your usage with AI and review the
          extracted draft, or enter a workload manually above.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {workloads.map((wl, idx) => {
            const label = wl.name || `Workload ${idx + 1}`;
            const isEditing = editingIndex === idx && draft !== null;

            if (isEditing && draft) {
              const availableModels = getModelsByProvider(draft.provider);

              return (
                <li
                  key={wl.id ?? idx}
                  className="rounded-lg border border-primary/40 bg-background p-4"
                >
                  <form onSubmit={handleSave} noValidate className="space-y-4">
                    <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                      <p className="text-sm font-semibold text-foreground">
                        Editing: {label}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={cancelEditing}
                        aria-label={`Cancel editing ${label}`}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label
                          htmlFor={`${formId}-name`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Workload Name
                        </label>
                        <input
                          id={`${formId}-name`}
                          type="text"
                          value={draft.name}
                          onChange={(e) => updateField("name", e.target.value)}
                          onBlur={() =>
                            setTouched((prev) => ({ ...prev, name: true }))
                          }
                          aria-invalid={shouldShowError("name") || undefined}
                          className={inputClassName}
                          placeholder="e.g. Support Assistant"
                        />
                        {shouldShowError("name") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.name}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-provider`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Provider
                        </label>
                        <select
                          id={`${formId}-provider`}
                          value={draft.provider}
                          onChange={(e) =>
                            updateField("provider", e.target.value as ProviderId)
                          }
                          className={inputClassName}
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
                          htmlFor={`${formId}-modelId`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Model
                        </label>
                        <select
                          id={`${formId}-modelId`}
                          value={draft.modelId}
                          onChange={(e) => updateField("modelId", e.target.value)}
                          aria-invalid={shouldShowError("modelId") || undefined}
                          className={inputClassName}
                        >
                          {availableModels.map((model) => (
                            <option key={model.id} value={model.id}>
                              {model.displayName} ({model.id})
                            </option>
                          ))}
                        </select>
                        {shouldShowError("modelId") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.modelId}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-monthlyRequests`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Monthly Requests
                        </label>
                        <input
                          id={`${formId}-monthlyRequests`}
                          type="number"
                          min={1}
                          step={1}
                          value={draft.monthlyRequests}
                          onChange={(e) =>
                            updateField("monthlyRequests", e.target.value)
                          }
                          onBlur={() =>
                            setTouched((prev) => ({
                              ...prev,
                              monthlyRequests: true,
                            }))
                          }
                          aria-invalid={
                            shouldShowError("monthlyRequests") || undefined
                          }
                          className={inputClassName}
                        />
                        {shouldShowError("monthlyRequests") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.monthlyRequests}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-avgInputTokens`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Avg Input Tokens / Request
                        </label>
                        <input
                          id={`${formId}-avgInputTokens`}
                          type="number"
                          min={1}
                          step={1}
                          value={draft.avgInputTokens}
                          onChange={(e) =>
                            updateField("avgInputTokens", e.target.value)
                          }
                          onBlur={() =>
                            setTouched((prev) => ({
                              ...prev,
                              avgInputTokens: true,
                            }))
                          }
                          aria-invalid={
                            shouldShowError("avgInputTokens") || undefined
                          }
                          className={inputClassName}
                        />
                        {shouldShowError("avgInputTokens") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.avgInputTokens}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-avgOutputTokens`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Avg Output Tokens / Request
                        </label>
                        <input
                          id={`${formId}-avgOutputTokens`}
                          type="number"
                          min={0}
                          step={1}
                          value={draft.avgOutputTokens}
                          onChange={(e) =>
                            updateField("avgOutputTokens", e.target.value)
                          }
                          onBlur={() =>
                            setTouched((prev) => ({
                              ...prev,
                              avgOutputTokens: true,
                            }))
                          }
                          aria-invalid={
                            shouldShowError("avgOutputTokens") || undefined
                          }
                          className={inputClassName}
                        />
                        {shouldShowError("avgOutputTokens") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.avgOutputTokens}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-taskType`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Task Type
                        </label>
                        <select
                          id={`${formId}-taskType`}
                          value={draft.taskType}
                          onChange={(e) =>
                            updateField("taskType", e.target.value as TaskType)
                          }
                          className={inputClassName}
                        >
                          {TASK_TYPES.map((task) => (
                            <option key={task} value={task}>
                              {TASK_TYPE_LABELS[task]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-qualityRequirement`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Quality Requirement
                        </label>
                        <select
                          id={`${formId}-qualityRequirement`}
                          value={draft.qualityRequirement}
                          onChange={(e) =>
                            updateField(
                              "qualityRequirement",
                              e.target.value as QualityRequirement
                            )
                          }
                          className={inputClassName}
                        >
                          {QUALITY_REQUIREMENTS.map((tier) => (
                            <option key={tier} value={tier}>
                              {QUALITY_TIER_LABELS[tier]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-repeatedPrefixPercent`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Repeated Input Prefix (%)
                        </label>
                        <input
                          id={`${formId}-repeatedPrefixPercent`}
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={draft.repeatedPrefixPercent}
                          onChange={(e) =>
                            updateField("repeatedPrefixPercent", e.target.value)
                          }
                          onBlur={() =>
                            setTouched((prev) => ({
                              ...prev,
                              repeatedPrefixPercent: true,
                            }))
                          }
                          aria-invalid={
                            shouldShowError("repeatedPrefixPercent") || undefined
                          }
                          className={inputClassName}
                        />
                        {shouldShowError("repeatedPrefixPercent") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.repeatedPrefixPercent}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formId}-deferrable24hPercent`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Deferrable up to 24h (%)
                        </label>
                        <input
                          id={`${formId}-deferrable24hPercent`}
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={draft.deferrable24hPercent}
                          onChange={(e) =>
                            updateField("deferrable24hPercent", e.target.value)
                          }
                          onBlur={() =>
                            setTouched((prev) => ({
                              ...prev,
                              deferrable24hPercent: true,
                            }))
                          }
                          aria-invalid={
                            shouldShowError("deferrable24hPercent") || undefined
                          }
                          className={inputClassName}
                        />
                        {shouldShowError("deferrable24hPercent") && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {fieldErrors.deferrable24hPercent}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${formId}-notes`}
                          className="block text-xs font-medium text-foreground"
                        >
                          Task Description / Notes
                        </label>
                        <input
                          id={`${formId}-notes`}
                          type="text"
                          value={draft.notes}
                          onChange={(e) => updateField("notes", e.target.value)}
                          className={inputClassName}
                          placeholder="Optional context about this workload"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={cancelEditing}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" className="gap-1.5">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Save Changes
                      </Button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li
                key={wl.id ?? idx}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {label} —{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      {PROVIDER_LABELS[wl.provider]} / {wl.modelId}
                    </span>
                  </p>
                  {wl.notes && (
                    <p className="text-xs text-muted-foreground">{wl.notes}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {wl.monthlyRequests.toLocaleString()} req/mo •{" "}
                    {wl.avgInputTokens.toLocaleString()} in /{" "}
                    {wl.avgOutputTokens.toLocaleString()} out tokens •{" "}
                    {TASK_TYPE_LABELS[wl.taskType]} •{" "}
                    {QUALITY_TIER_LABELS[wl.qualityRequirement]} •{" "}
                    {wl.repeatedPrefixPercent}% cached prefix •{" "}
                    {wl.deferrable24hPercent}% 24h batchable
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => startEditing(idx)}
                    aria-label={`Edit ${label}`}
                    className="gap-1.5"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (editingIndex === idx) cancelEditing();
                      onRemoveWorkload(idx);
                    }}
                    aria-label={`Delete ${label}`}
                    className="gap-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
