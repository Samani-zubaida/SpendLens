"use client";

import React, { useId, useState } from "react";
import { AlertCircle, Layers, Plus, PlusCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getModelsByProvider } from "@/data/model-pricing";
import {
  PROVIDER_IDS,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENTS,
  QUALITY_REQUIREMENT_DESCRIPTIONS,
  QUALITY_TIER_LABELS,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  WorkloadSchema,
  type ProviderId,
  type QualityRequirement,
  type TaskType,
  type Workload,
} from "@/lib/schemas";

export interface ManualWorkloadLineValues {
  lineId: string;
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

interface ManualWorkloadFormProps {
  onAddWorkload?: (workload: Workload) => void;
  onAddWorkloads?: (workloads: Workload[]) => void;
  onCancel?: () => void;
  submitLabel?: string;
  initialLines?: ManualWorkloadLineValues[];
  onDraftLinesChange?: (lines: ManualWorkloadLineValues[]) => void;
}

const DEFAULT_PROVIDER: ProviderId = "openai";

export function createBlankManualLine(
  lineIndex: number = 1
): ManualWorkloadLineValues {
  const models = getModelsByProvider(DEFAULT_PROVIDER);
  return {
    lineId: `line-${Date.now()}-${lineIndex}`,
    name: "",
    provider: DEFAULT_PROVIDER,
    modelId: models[1]?.id ?? models[0]?.id ?? "",
    monthlyRequests: "",
    avgInputTokens: "",
    avgOutputTokens: "",
    taskType: "chat",
    qualityRequirement: "good_enough_is_fine",
    repeatedPrefixPercent: "0",
    deferrable24hPercent: "0",
    notes: "",
  };
}

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

function validateLineValues(line: ManualWorkloadLineValues): {
  valid: boolean;
  fieldErrors: Partial<Record<string, string>>;
  parsed?: Workload;
} {
  const candidate = {
    name: line.name.trim() || undefined,
    provider: line.provider,
    modelId: line.modelId,
    monthlyRequests: parseOptionalInt(line.monthlyRequests),
    avgInputTokens: parseOptionalInt(line.avgInputTokens),
    avgOutputTokens: parseOptionalInt(line.avgOutputTokens),
    taskType: line.taskType,
    qualityRequirement: line.qualityRequirement,
    repeatedPrefixPercent:
      parseOptionalNumber(line.repeatedPrefixPercent) ?? 0,
    deferrable24hPercent: parseOptionalNumber(line.deferrable24hPercent) ?? 0,
    notes: line.notes.trim() || undefined,
  };

  const result = WorkloadSchema.safeParse(candidate);
  if (result.success) {
    return { valid: true, fieldErrors: {}, parsed: result.data };
  }

  const fieldErrors: Partial<Record<string, string>> = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0]?.toString() || "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return { valid: false, fieldErrors };
}

export function ManualWorkloadForm({
  onAddWorkload,
  onAddWorkloads,
  onCancel,
  submitLabel,
  initialLines,
  onDraftLinesChange,
}: ManualWorkloadFormProps) {
  const formId = useId();
  const [lines, setLines] = useState<ManualWorkloadLineValues[]>(() =>
    initialLines && initialLines.length > 0
      ? initialLines
      : [createBlankManualLine(1)]
  );
  const [touchedByLine, setTouchedByLine] = useState<
    Record<string, Partial<Record<keyof ManualWorkloadLineValues, boolean>>>
  >({});
  const [errorsByLine, setErrorsByLine] = useState<
    Record<string, Partial<Record<string, string>>>
  >({});
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const commitLines = (nextLines: ManualWorkloadLineValues[]) => {
    setLines(nextLines);
    onDraftLinesChange?.(nextLines);
  };

  const updateLineField = <K extends keyof ManualWorkloadLineValues>(
    lineId: string,
    field: K,
    nextVal: ManualWorkloadLineValues[K]
  ) => {
    const nextLines = lines.map((line) => {
      if (line.lineId !== lineId) return line;
      let updated: ManualWorkloadLineValues = { ...line, [field]: nextVal };

      if (field === "provider") {
        const providerModels = getModelsByProvider(nextVal as ProviderId);
        updated = {
          ...updated,
          modelId: providerModels[0]?.id ?? "",
        };
      }

      if (submittedOnce || touchedByLine[lineId]?.[field]) {
        const validation = validateLineValues(updated);
        setErrorsByLine((prev) => ({
          ...prev,
          [lineId]: validation.fieldErrors,
        }));
      }

      return updated;
    });

    commitLines(nextLines);
  };

  const handleBlur = (
    lineId: string,
    field: keyof ManualWorkloadLineValues
  ) => {
    setTouchedByLine((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], [field]: true },
    }));
    const target = lines.find((l) => l.lineId === lineId);
    if (!target) return;
    const validation = validateLineValues(target);
    setErrorsByLine((prev) => ({
      ...prev,
      [lineId]: validation.fieldErrors,
    }));
  };

  const handleAddLine = () => {
    const nextLine = createBlankManualLine(lines.length + 1);
    commitLines([...lines, nextLine]);
  };

  const handleRemoveLine = (lineId: string) => {
    if (lines.length <= 1) return;
    commitLines(lines.filter((l) => l.lineId !== lineId));
    setErrorsByLine((prev) => {
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedOnce(true);

    const nextErrors: Record<string, Partial<Record<string, string>>> = {};
    const validatedWorkloads: Workload[] = [];
    let firstInvalidLineId: string | null = null;
    let firstInvalidField: string | null = null;

    for (const line of lines) {
      const res = validateLineValues(line);
      if (!res.valid || !res.parsed) {
        nextErrors[line.lineId] = res.fieldErrors;
        if (!firstInvalidLineId) {
          firstInvalidLineId = line.lineId;
          firstInvalidField = Object.keys(res.fieldErrors)[0] ?? null;
        }
      } else {
        validatedWorkloads.push(res.parsed);
      }
    }

    setErrorsByLine(nextErrors);

    if (firstInvalidLineId) {
      if (firstInvalidField && firstInvalidField !== "_form") {
        document
          .getElementById(`${formId}-${firstInvalidLineId}-${firstInvalidField}`)
          ?.focus();
      }
      return;
    }

    if (onAddWorkloads) {
      onAddWorkloads(validatedWorkloads);
    } else if (onAddWorkload) {
      for (const w of validatedWorkloads) {
        onAddWorkload(w);
      }
    }

    const fresh = [createBlankManualLine(1)];
    commitLines(fresh);
    setTouchedByLine({});
    setErrorsByLine({});
    setSubmittedOnce(false);
  };

  const inputClass =
    "mt-1.5 block w-full min-h-11 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-[invalid=true]:border-destructive";

  const effectiveSubmitLabel =
    submitLabel ??
    (lines.length > 1
      ? `Save ${lines.length} Workloads`
      : "Save Workload");

  return (
    <form
      aria-labelledby={`${formId}-heading`}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id={`${formId}-heading`}
            className="text-base font-semibold text-foreground"
          >
            Manual Workload Entry
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add one or more AI workloads (for example, a customer support chat
            line plus a nightly summarisation pipeline) with independent
            providers, models, and traffic parameters.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddLine}
          className="gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Another Workload Line
        </Button>
      </div>

      <div className="space-y-6">
        {lines.map((line, index) => {
          const lineId = line.lineId;
          const availableModels = getModelsByProvider(line.provider);
          const lineErrors = errorsByLine[lineId] ?? {};
          const lineTouched = touchedByLine[lineId] ?? {};
          const showError = (field: keyof ManualWorkloadLineValues): boolean =>
            Boolean(
              lineErrors[field] && (submittedOnce || lineTouched[field])
            );

          return (
            <fieldset
              key={lineId}
              className="space-y-5 rounded-xl border border-border bg-background/60 p-5"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <legend className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Workload Line {index + 1}
                  {line.name.trim() ? ` — ${line.name.trim()}` : ""}
                </legend>

                {lines.length > 1 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => handleRemoveLine(lineId)}
                    aria-label={`Remove Workload Line ${index + 1}`}
                    className="gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove Line
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`${formId}-${lineId}-name`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Workload name (optional)
                  </label>
                  <p
                    id={`${formId}-${lineId}-name-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    Helpful label such as Customer Support Chatbot or Nightly
                    Ticket Summarisation.
                  </p>
                  <input
                    id={`${formId}-${lineId}-name`}
                    name={`name-${lineId}`}
                    type="text"
                    value={line.name}
                    onChange={(e) =>
                      updateLineField(lineId, "name", e.target.value)
                    }
                    onBlur={() => handleBlur(lineId, "name")}
                    aria-describedby={`${formId}-${lineId}-name-hint`}
                    placeholder="e.g., Customer Support Chatbot"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-provider`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Current provider <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id={`${formId}-${lineId}-provider`}
                    name={`provider-${lineId}`}
                    required
                    value={line.provider}
                    onChange={(e) =>
                      updateLineField(
                        lineId,
                        "provider",
                        e.target.value as ProviderId
                      )
                    }
                    onBlur={() => handleBlur(lineId, "provider")}
                    aria-invalid={showError("provider") ? "true" : "false"}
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
                    htmlFor={`${formId}-${lineId}-modelId`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Current model <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id={`${formId}-${lineId}-modelId`}
                    name={`modelId-${lineId}`}
                    required
                    value={line.modelId}
                    onChange={(e) =>
                      updateLineField(lineId, "modelId", e.target.value)
                    }
                    onBlur={() => handleBlur(lineId, "modelId")}
                    aria-invalid={showError("modelId") ? "true" : "false"}
                    aria-describedby={
                      showError("modelId")
                        ? `${formId}-${lineId}-modelId-error`
                        : undefined
                    }
                    className={inputClass}
                  >
                    {availableModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.displayName} ({model.id})
                        {model.apiAvailability !== "available"
                          ? ` [${model.apiAvailability}]`
                          : ""}
                      </option>
                    ))}
                  </select>
                  {showError("modelId") && (
                    <p
                      id={`${formId}-${lineId}-modelId-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.modelId}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-monthlyRequests`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Requests per month <span aria-hidden="true">*</span>
                  </label>
                  <p
                    id={`${formId}-${lineId}-requests-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    Whole number (minimum 1).
                  </p>
                  <input
                    id={`${formId}-${lineId}-monthlyRequests`}
                    name={`monthlyRequests-${lineId}`}
                    type="text"
                    inputMode="numeric"
                    required
                    value={line.monthlyRequests}
                    onChange={(e) =>
                      updateLineField(lineId, "monthlyRequests", e.target.value)
                    }
                    onBlur={() => handleBlur(lineId, "monthlyRequests")}
                    aria-invalid={
                      showError("monthlyRequests") ? "true" : "false"
                    }
                    aria-describedby={
                      showError("monthlyRequests")
                        ? `${formId}-${lineId}-requests-hint ${formId}-${lineId}-monthlyRequests-error`
                        : `${formId}-${lineId}-requests-hint`
                    }
                    placeholder="100000"
                    className={inputClass}
                  />
                  {showError("monthlyRequests") && (
                    <p
                      id={`${formId}-${lineId}-monthlyRequests-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.monthlyRequests}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-avgInputTokens`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Average input tokens / request{" "}
                    <span aria-hidden="true">*</span>
                  </label>
                  <p
                    id={`${formId}-${lineId}-input-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    Whole number from 1 to 2,000,000.
                  </p>
                  <input
                    id={`${formId}-${lineId}-avgInputTokens`}
                    name={`avgInputTokens-${lineId}`}
                    type="text"
                    inputMode="numeric"
                    required
                    value={line.avgInputTokens}
                    onChange={(e) =>
                      updateLineField(lineId, "avgInputTokens", e.target.value)
                    }
                    onBlur={() => handleBlur(lineId, "avgInputTokens")}
                    aria-invalid={
                      showError("avgInputTokens") ? "true" : "false"
                    }
                    aria-describedby={
                      showError("avgInputTokens")
                        ? `${formId}-${lineId}-input-hint ${formId}-${lineId}-avgInputTokens-error`
                        : `${formId}-${lineId}-input-hint`
                    }
                    placeholder="2000"
                    className={inputClass}
                  />
                  {showError("avgInputTokens") && (
                    <p
                      id={`${formId}-${lineId}-avgInputTokens-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.avgInputTokens}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-avgOutputTokens`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Average output tokens / request{" "}
                    <span aria-hidden="true">*</span>
                  </label>
                  <p
                    id={`${formId}-${lineId}-output-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    Whole number from 0 to 500,000.
                  </p>
                  <input
                    id={`${formId}-${lineId}-avgOutputTokens`}
                    name={`avgOutputTokens-${lineId}`}
                    type="text"
                    inputMode="numeric"
                    required
                    value={line.avgOutputTokens}
                    onChange={(e) =>
                      updateLineField(lineId, "avgOutputTokens", e.target.value)
                    }
                    onBlur={() => handleBlur(lineId, "avgOutputTokens")}
                    aria-invalid={
                      showError("avgOutputTokens") ? "true" : "false"
                    }
                    aria-describedby={
                      showError("avgOutputTokens")
                        ? `${formId}-${lineId}-output-hint ${formId}-${lineId}-avgOutputTokens-error`
                        : `${formId}-${lineId}-output-hint`
                    }
                    placeholder="500"
                    className={inputClass}
                  />
                  {showError("avgOutputTokens") && (
                    <p
                      id={`${formId}-${lineId}-avgOutputTokens-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.avgOutputTokens}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-taskType`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Task type <span aria-hidden="true">*</span>
                  </label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Determines model task suitability for downgrades and routing.
                  </p>
                  <select
                    id={`${formId}-${lineId}-taskType`}
                    name={`taskType-${lineId}`}
                    required
                    value={line.taskType}
                    onChange={(e) =>
                      updateLineField(
                        lineId,
                        "taskType",
                        e.target.value as TaskType
                      )
                    }
                    onBlur={() => handleBlur(lineId, "taskType")}
                    aria-invalid="false"
                    className={inputClass}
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
                    htmlFor={`${formId}-${lineId}-qualityRequirement`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Quality requirement <span aria-hidden="true">*</span>
                  </label>
                  <p
                    id={`${formId}-${lineId}-quality-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    {QUALITY_REQUIREMENT_DESCRIPTIONS[line.qualityRequirement]}
                  </p>
                  <select
                    id={`${formId}-${lineId}-qualityRequirement`}
                    name={`qualityRequirement-${lineId}`}
                    required
                    value={line.qualityRequirement}
                    onChange={(e) =>
                      updateLineField(
                        lineId,
                        "qualityRequirement",
                        e.target.value as QualityRequirement
                      )
                    }
                    onBlur={() => handleBlur(lineId, "qualityRequirement")}
                    aria-describedby={`${formId}-${lineId}-quality-hint`}
                    aria-invalid="false"
                    className={inputClass}
                  >
                    {QUALITY_REQUIREMENTS.map((req) => (
                      <option key={req} value={req}>
                        {QUALITY_TIER_LABELS[req]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-repeatedPrefixPercent`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Repeated-prefix percentage (%)
                  </label>
                  <p
                    id={`${formId}-${lineId}-prefix-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    0–100%. Defaults safely to 0% when unknown (no caching
                    savings assumed).
                  </p>
                  <input
                    id={`${formId}-${lineId}-repeatedPrefixPercent`}
                    name={`repeatedPrefixPercent-${lineId}`}
                    type="text"
                    inputMode="decimal"
                    value={line.repeatedPrefixPercent}
                    onChange={(e) =>
                      updateLineField(
                        lineId,
                        "repeatedPrefixPercent",
                        e.target.value
                      )
                    }
                    onBlur={() => handleBlur(lineId, "repeatedPrefixPercent")}
                    aria-invalid={
                      showError("repeatedPrefixPercent") ? "true" : "false"
                    }
                    aria-describedby={
                      showError("repeatedPrefixPercent")
                        ? `${formId}-${lineId}-prefix-hint ${formId}-${lineId}-repeatedPrefixPercent-error`
                        : `${formId}-${lineId}-prefix-hint`
                    }
                    className={inputClass}
                  />
                  {showError("repeatedPrefixPercent") && (
                    <p
                      id={`${formId}-${lineId}-repeatedPrefixPercent-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.repeatedPrefixPercent}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-${lineId}-deferrable24hPercent`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Requests deferrable up to 24 hours (%)
                  </label>
                  <p
                    id={`${formId}-${lineId}-batch-hint`}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    0–100%. Defaults safely to 0% if all requests need real-time
                    responses.
                  </p>
                  <input
                    id={`${formId}-${lineId}-deferrable24hPercent`}
                    name={`deferrable24hPercent-${lineId}`}
                    type="text"
                    inputMode="decimal"
                    value={line.deferrable24hPercent}
                    onChange={(e) =>
                      updateLineField(
                        lineId,
                        "deferrable24hPercent",
                        e.target.value
                      )
                    }
                    onBlur={() => handleBlur(lineId, "deferrable24hPercent")}
                    aria-invalid={
                      showError("deferrable24hPercent") ? "true" : "false"
                    }
                    aria-describedby={
                      showError("deferrable24hPercent")
                        ? `${formId}-${lineId}-batch-hint ${formId}-${lineId}-deferrable24hPercent-error`
                        : `${formId}-${lineId}-batch-hint`
                    }
                    className={inputClass}
                  />
                  {showError("deferrable24hPercent") && (
                    <p
                      id={`${formId}-${lineId}-deferrable24hPercent-error`}
                      className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Error: {lineErrors.deferrable24hPercent}</span>
                    </p>
                  )}
                </div>
              </div>
            </fieldset>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddLine}
          className="gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Another Workload Line
        </Button>

        <div className="flex flex-wrap items-center gap-3">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onCancel}
              className="min-h-11 px-5"
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            size="lg"
            className="min-h-11 gap-2 bg-slate-900 px-5 text-white hover:bg-slate-800"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            {effectiveSubmitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
