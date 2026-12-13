"use client";

import React, { useId, useState } from "react";
import { AlertCircle, PlusCircle } from "lucide-react";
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

interface ManualWorkloadFormProps {
  onAddWorkload: (workload: Workload) => void;
}

interface FormValues {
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

const DEFAULT_PROVIDER: ProviderId = "openai";

function getInitialValues(): FormValues {
  const models = getModelsByProvider(DEFAULT_PROVIDER);
  return {
    name: "",
    provider: DEFAULT_PROVIDER,
    modelId: models[1]?.id ?? models[0]?.id ?? "",
    monthlyRequests: "",
    avgInputTokens: "",
    avgOutputTokens: "",
    taskType: "chat_support",
    qualityRequirement: "balanced",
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

export function ManualWorkloadForm({ onAddWorkload }: ManualWorkloadFormProps) {
  const formId = useId();
  const [values, setValues] = useState<FormValues>(getInitialValues);
  const [touched, setTouched] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const availableModels = getModelsByProvider(values.provider);

  const validateValues = (
    nextValues: FormValues
  ): {
    valid: boolean;
    fieldErrors: Partial<Record<string, string>>;
    parsed?: Workload;
  } => {
    const candidate = {
      name: nextValues.name.trim() || undefined,
      provider: nextValues.provider,
      modelId: nextValues.modelId,
      monthlyRequests: parseOptionalInt(nextValues.monthlyRequests),
      avgInputTokens: parseOptionalInt(nextValues.avgInputTokens),
      avgOutputTokens: parseOptionalInt(nextValues.avgOutputTokens),
      taskType: nextValues.taskType,
      qualityRequirement: nextValues.qualityRequirement,
      repeatedPrefixPercent: parseOptionalNumber(nextValues.repeatedPrefixPercent) ?? 0,
      deferrable24hPercent: parseOptionalNumber(nextValues.deferrable24hPercent) ?? 0,
      notes: nextValues.notes.trim() || undefined,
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
  };

  const handleFieldChange = <K extends keyof FormValues>(
    field: K,
    nextVal: FormValues[K]
  ) => {
    const updated: FormValues = { ...values, [field]: nextVal };
    if (field === "provider") {
      const providerModels = getModelsByProvider(nextVal as ProviderId);
      updated.modelId = providerModels[0]?.id ?? "";
    }
    setValues(updated);

    if (errors[field]) {
      const nextErrors = { ...errors };
      delete nextErrors[field];
      setErrors(nextErrors);
    }
  };

  const handleBlur = (field: keyof FormValues) => {
    const nextTouched = { ...touched, [field]: true };
    setTouched(nextTouched);
    const { fieldErrors } = validateValues(values);
    if (fieldErrors[field]) {
      setErrors((prev) => ({ ...prev, [field]: fieldErrors[field] }));
    } else if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmittedOnce(true);

    const validation = validateValues(values);
    if (!validation.valid || !validation.parsed) {
      setErrors(validation.fieldErrors);
      const firstInvalidKey = Object.keys(validation.fieldErrors)[0];
      if (firstInvalidKey) {
        const el = document.getElementById(`${formId}-${firstInvalidKey}`);
        el?.focus();
      }
      return;
    }

    onAddWorkload(validation.parsed);
    setValues(getInitialValues());
    setTouched({});
    setErrors({});
    setSubmittedOnce(false);
  };

  const showError = (field: keyof FormValues) =>
    Boolean((touched[field] || submittedOnce) && errors[field]);

  const inputClass =
    "mt-1.5 block w-full min-h-11 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-[invalid=true]:border-destructive";

  return (
    <form
      aria-labelledby={`${formId}-heading`}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6"
    >
      <div>
        <h2
          id={`${formId}-heading`}
          className="text-base font-semibold text-foreground"
        >
          Manual Workload Entry
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter exact monthly usage volumes and provider parameters directly.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor={`${formId}-name`}
            className="block text-sm font-medium text-foreground"
          >
            Workload name <span className="text-muted-foreground">(optional)</span>
          </label>
          <input
            id={`${formId}-name`}
            name="name"
            type="text"
            maxLength={120}
            value={values.name}
            onChange={(e) => handleFieldChange("name", e.target.value)}
            onBlur={() => handleBlur("name")}
            aria-invalid={showError("name") ? "true" : "false"}
            aria-describedby={
              showError("name") ? `${formId}-name-error` : undefined
            }
            placeholder="e.g., Customer Support Triage"
            className={inputClass}
          />
          {showError("name") && (
            <p
              id={`${formId}-name-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.name}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-provider`}
            className="block text-sm font-medium text-foreground"
          >
            Provider <span aria-hidden="true">*</span>
          </label>
          <select
            id={`${formId}-provider`}
            name="provider"
            required
            value={values.provider}
            onChange={(e) =>
              handleFieldChange("provider", e.target.value as ProviderId)
            }
            onBlur={() => handleBlur("provider")}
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
            htmlFor={`${formId}-modelId`}
            className="block text-sm font-medium text-foreground"
          >
            Model <span aria-hidden="true">*</span>
          </label>
          <select
            id={`${formId}-modelId`}
            name="modelId"
            required
            value={values.modelId}
            onChange={(e) => handleFieldChange("modelId", e.target.value)}
            onBlur={() => handleBlur("modelId")}
            aria-invalid={showError("modelId") ? "true" : "false"}
            aria-describedby={
              showError("modelId") ? `${formId}-modelId-error` : undefined
            }
            className={inputClass}
          >
            {availableModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.displayName} ({model.id})
                {model.apiAvailability === "deprecated" ? " — Deprecated" : ""}
              </option>
            ))}
          </select>
          {showError("modelId") && (
            <p
              id={`${formId}-modelId-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.modelId}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-monthlyRequests`}
            className="block text-sm font-medium text-foreground"
          >
            Monthly requests <span aria-hidden="true">*</span>
          </label>
          <p id={`${formId}-requests-hint`} className="mt-0.5 text-xs text-muted-foreground">
            Whole number between 1 and 10,000,000,000.
          </p>
          <input
            id={`${formId}-monthlyRequests`}
            name="monthlyRequests"
            type="text"
            inputMode="numeric"
            required
            value={values.monthlyRequests}
            onChange={(e) => handleFieldChange("monthlyRequests", e.target.value)}
            onBlur={() => handleBlur("monthlyRequests")}
            aria-invalid={showError("monthlyRequests") ? "true" : "false"}
            aria-describedby={
              showError("monthlyRequests")
                ? `${formId}-requests-hint ${formId}-monthlyRequests-error`
                : `${formId}-requests-hint`
            }
            placeholder="100000"
            className={inputClass}
          />
          {showError("monthlyRequests") && (
            <p
              id={`${formId}-monthlyRequests-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.monthlyRequests}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-avgInputTokens`}
            className="block text-sm font-medium text-foreground"
          >
            Average input tokens / request <span aria-hidden="true">*</span>
          </label>
          <p id={`${formId}-input-hint`} className="mt-0.5 text-xs text-muted-foreground">
            Whole number from 1 to 2,000,000.
          </p>
          <input
            id={`${formId}-avgInputTokens`}
            name="avgInputTokens"
            type="text"
            inputMode="numeric"
            required
            value={values.avgInputTokens}
            onChange={(e) => handleFieldChange("avgInputTokens", e.target.value)}
            onBlur={() => handleBlur("avgInputTokens")}
            aria-invalid={showError("avgInputTokens") ? "true" : "false"}
            aria-describedby={
              showError("avgInputTokens")
                ? `${formId}-input-hint ${formId}-avgInputTokens-error`
                : `${formId}-input-hint`
            }
            placeholder="2000"
            className={inputClass}
          />
          {showError("avgInputTokens") && (
            <p
              id={`${formId}-avgInputTokens-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.avgInputTokens}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-avgOutputTokens`}
            className="block text-sm font-medium text-foreground"
          >
            Average output tokens / request <span aria-hidden="true">*</span>
          </label>
          <p id={`${formId}-output-hint`} className="mt-0.5 text-xs text-muted-foreground">
            Whole number from 0 to 500,000.
          </p>
          <input
            id={`${formId}-avgOutputTokens`}
            name="avgOutputTokens"
            type="text"
            inputMode="numeric"
            required
            value={values.avgOutputTokens}
            onChange={(e) => handleFieldChange("avgOutputTokens", e.target.value)}
            onBlur={() => handleBlur("avgOutputTokens")}
            aria-invalid={showError("avgOutputTokens") ? "true" : "false"}
            aria-describedby={
              showError("avgOutputTokens")
                ? `${formId}-output-hint ${formId}-avgOutputTokens-error`
                : `${formId}-output-hint`
            }
            placeholder="500"
            className={inputClass}
          />
          {showError("avgOutputTokens") && (
            <p
              id={`${formId}-avgOutputTokens-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.avgOutputTokens}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-taskType`}
            className="block text-sm font-medium text-foreground"
          >
            Task type <span aria-hidden="true">*</span>
          </label>
          <select
            id={`${formId}-taskType`}
            name="taskType"
            required
            value={values.taskType}
            onChange={(e) =>
              handleFieldChange("taskType", e.target.value as TaskType)
            }
            onBlur={() => handleBlur("taskType")}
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
            htmlFor={`${formId}-qualityRequirement`}
            className="block text-sm font-medium text-foreground"
          >
            Minimum quality tier <span aria-hidden="true">*</span>
          </label>
          <select
            id={`${formId}-qualityRequirement`}
            name="qualityRequirement"
            required
            value={values.qualityRequirement}
            onChange={(e) =>
              handleFieldChange(
                "qualityRequirement",
                e.target.value as QualityRequirement
              )
            }
            onBlur={() => handleBlur("qualityRequirement")}
            aria-invalid="false"
            className={inputClass}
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
            className="block text-sm font-medium text-foreground"
          >
            Repeated input prefix (%)
          </label>
          <p id={`${formId}-prefix-hint`} className="mt-0.5 text-xs text-muted-foreground">
            0 to 100 (shared system prompt / prefix eligible for caching).
          </p>
          <input
            id={`${formId}-repeatedPrefixPercent`}
            name="repeatedPrefixPercent"
            type="text"
            inputMode="decimal"
            value={values.repeatedPrefixPercent}
            onChange={(e) =>
              handleFieldChange("repeatedPrefixPercent", e.target.value)
            }
            onBlur={() => handleBlur("repeatedPrefixPercent")}
            aria-invalid={showError("repeatedPrefixPercent") ? "true" : "false"}
            aria-describedby={
              showError("repeatedPrefixPercent")
                ? `${formId}-prefix-hint ${formId}-repeatedPrefixPercent-error`
                : `${formId}-prefix-hint`
            }
            className={inputClass}
          />
          {showError("repeatedPrefixPercent") && (
            <p
              id={`${formId}-repeatedPrefixPercent-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.repeatedPrefixPercent}</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-deferrable24hPercent`}
            className="block text-sm font-medium text-foreground"
          >
            Deferrable up to 24h (%)
          </label>
          <p id={`${formId}-batch-hint`} className="mt-0.5 text-xs text-muted-foreground">
            0 to 100 (traffic eligible for asynchronous batch processing).
          </p>
          <input
            id={`${formId}-deferrable24hPercent`}
            name="deferrable24hPercent"
            type="text"
            inputMode="decimal"
            value={values.deferrable24hPercent}
            onChange={(e) =>
              handleFieldChange("deferrable24hPercent", e.target.value)
            }
            onBlur={() => handleBlur("deferrable24hPercent")}
            aria-invalid={showError("deferrable24hPercent") ? "true" : "false"}
            aria-describedby={
              showError("deferrable24hPercent")
                ? `${formId}-batch-hint ${formId}-deferrable24hPercent-error`
                : `${formId}-batch-hint`
            }
            className={inputClass}
          />
          {showError("deferrable24hPercent") && (
            <p
              id={`${formId}-deferrable24hPercent-error`}
              className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Error: {errors.deferrable24hPercent}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="lg" className="min-h-11 gap-2 px-5">
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Add Workload
        </Button>
      </div>
    </form>
  );
}
