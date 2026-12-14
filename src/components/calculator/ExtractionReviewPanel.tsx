"use client";

import React, { useId } from "react";
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  Trash2,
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
  type ExtractedWorkload,
  type InferredFieldMetadata,
  type ProviderId,
  type QualityRequirement,
  type TaskType,
  type WorkloadFieldName,
} from "@/lib/schemas";
import type { ReviewDraftItem } from "./intake-state";

interface ExtractionReviewPanelProps {
  summary: string | null;
  assumptions: string[];
  warnings: string[];
  drafts: ReviewDraftItem[];
  onUpdateField: <K extends keyof ExtractedWorkload>(
    draftId: string,
    field: K,
    value: ExtractedWorkload[K]
  ) => void;
  onApproveDraft: (draftId: string) => void;
  onDiscardDraft: (draftId: string) => void;
}

function getFieldStatus(
  draft: ExtractedWorkload,
  field: WorkloadFieldName
): {
  kind: "explicit" | "inferred" | "missing";
  inference?: InferredFieldMetadata;
} {
  const inference = draft.inferredFields.find((item) => item.field === field);
  if (inference) {
    return { kind: "inferred", inference };
  }
  if (draft.missingFields.includes(field) || draft[field] === null) {
    return { kind: "missing" };
  }
  return { kind: "explicit" };
}

const OPTIONAL_PERCENTAGE_FIELDS = new Set<WorkloadFieldName>([
  "repeatedPrefixPercent",
  "deferrable24hPercent",
]);

function FieldProvenanceBadge({
  draft,
  field,
}: {
  draft: ExtractedWorkload;
  field: WorkloadFieldName;
}) {
  const status = getFieldStatus(draft, field);

  if (status.kind === "missing") {
    if (OPTIONAL_PERCENTAGE_FIELDS.has(field)) {
      return (
        <span
          title="Leave blank or 0 to safely assume 0% (no caching/batch savings estimated until specified)."
          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          <HelpCircle className="h-3 w-3" aria-hidden="true" />
          Unstated (assumes 0%)
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
        <HelpCircle className="h-3 w-3" aria-hidden="true" />
        Missing — required
      </span>
    );
  }

  if (status.kind === "inferred" && status.inference) {
    return (
      <span
        title={status.inference.reason}
        className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
      >
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Inferred ({status.inference.confidence})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      Explicit
    </span>
  );
}

function parseNullableInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.trunc(num) : NaN;
}

function parseNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

export function ExtractionReviewPanel({
  summary,
  assumptions,
  warnings,
  drafts,
  onUpdateField,
  onApproveDraft,
  onDiscardDraft,
}: ExtractionReviewPanelProps) {
  const panelId = useId();

  if (drafts.length === 0) {
    return null;
  }

  const inputClass =
    "mt-1.5 block w-full min-h-11 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-[invalid=true]:border-destructive";

  return (
    <section
      aria-labelledby={`${panelId}-heading`}
      className="space-y-5 rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${panelId}-heading`} className="text-base font-semibold">
            Review Extracted Workloads Before Adding
          </h2>
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {drafts.length} draft{drafts.length === 1 ? "" : "s"} pending review
          </span>
        </div>
        {summary && (
          <p className="text-sm text-muted-foreground">{summary}</p>
        )}
      </div>

      {warnings.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <p className="font-semibold">Extraction notes &amp; ambiguities</p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
            {warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {assumptions.length > 0 && (
        <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-xs">
          <p className="font-semibold text-foreground">AI extraction assumptions</p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
            {assumptions.map((a, idx) => (
              <li key={idx}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-6">
        {drafts.map((item) => {
          const { draftId, draft, fieldErrors, formError } = item;
          const modelsForProvider = draft.provider
            ? getModelsByProvider(draft.provider)
            : [];

          const handleSubmitDraft = (e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            onApproveDraft(draftId);
          };

          return (
            <form
              key={draftId}
              aria-labelledby={`${panelId}-${draftId}-title`}
              onSubmit={handleSubmitDraft}
              noValidate
              className="space-y-4 rounded-xl border border-border bg-background p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3
                    id={`${panelId}-${draftId}-title`}
                    className="text-sm font-semibold text-foreground"
                  >
                    {draft.name || "Extracted Workload Draft"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Overall extraction confidence:{" "}
                    <span className="font-medium uppercase">
                      {draft.overallConfidence}
                    </span>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onDiscardDraft(draftId)}
                  className="gap-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Discard
                </Button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {draft.inferredFields.length > 0 && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                  <p className="font-medium text-foreground">
                    Inferred values requiring your confirmation:
                  </p>
                  <ul className="mt-1.5 space-y-1 text-muted-foreground">
                    {draft.inferredFields.map((inf) => (
                      <li key={inf.field}>
                        <span className="font-mono text-foreground">{inf.field}</span>{" "}
                        ({inf.confidence}): {inf.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`${panelId}-${draftId}-name`}
                    className="block text-sm font-medium text-foreground"
                  >
                    Workload name
                  </label>
                  <input
                    id={`${panelId}-${draftId}-name`}
                    type="text"
                    maxLength={120}
                    value={draft.name ?? ""}
                    onChange={(e) =>
                      onUpdateField(draftId, "name", e.target.value || null)
                    }
                    className={inputClass}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-provider`}
                      className="text-sm font-medium text-foreground"
                    >
                      Provider *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="provider" />
                  </div>
                  <select
                    id={`${panelId}-${draftId}-provider`}
                    value={draft.provider ?? ""}
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "provider",
                        (e.target.value || null) as ProviderId | null
                      )
                    }
                    aria-invalid={fieldErrors.provider ? "true" : "false"}
                    className={inputClass}
                  >
                    <option value="">Select provider...</option>
                    {PROVIDER_IDS.map((pid) => (
                      <option key={pid} value={pid}>
                        {PROVIDER_LABELS[pid]}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.provider && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.provider}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-modelId`}
                      className="text-sm font-medium text-foreground"
                    >
                      Model *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="modelId" />
                  </div>
                  <select
                    id={`${panelId}-${draftId}-modelId`}
                    value={draft.modelId ?? ""}
                    disabled={!draft.provider}
                    onChange={(e) =>
                      onUpdateField(draftId, "modelId", e.target.value || null)
                    }
                    aria-invalid={fieldErrors.modelId ? "true" : "false"}
                    className={inputClass}
                  >
                    <option value="">Select model...</option>
                    {modelsForProvider.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.id})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.modelId && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.modelId}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-monthlyRequests`}
                      className="text-sm font-medium text-foreground"
                    >
                      Monthly requests *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="monthlyRequests" />
                  </div>
                  <input
                    id={`${panelId}-${draftId}-monthlyRequests`}
                    type="text"
                    inputMode="numeric"
                    value={
                      draft.monthlyRequests === null ||
                      Number.isNaN(draft.monthlyRequests)
                        ? ""
                        : String(draft.monthlyRequests)
                    }
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "monthlyRequests",
                        parseNullableInt(e.target.value)
                      )
                    }
                    aria-invalid={fieldErrors.monthlyRequests ? "true" : "false"}
                    placeholder="Enter monthly requests"
                    className={inputClass}
                  />
                  {fieldErrors.monthlyRequests && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.monthlyRequests}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-avgInputTokens`}
                      className="text-sm font-medium text-foreground"
                    >
                      Avg input tokens *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="avgInputTokens" />
                  </div>
                  <input
                    id={`${panelId}-${draftId}-avgInputTokens`}
                    type="text"
                    inputMode="numeric"
                    value={
                      draft.avgInputTokens === null ||
                      Number.isNaN(draft.avgInputTokens)
                        ? ""
                        : String(draft.avgInputTokens)
                    }
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "avgInputTokens",
                        parseNullableInt(e.target.value)
                      )
                    }
                    aria-invalid={fieldErrors.avgInputTokens ? "true" : "false"}
                    placeholder="Enter input tokens"
                    className={inputClass}
                  />
                  {fieldErrors.avgInputTokens && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.avgInputTokens}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-avgOutputTokens`}
                      className="text-sm font-medium text-foreground"
                    >
                      Avg output tokens *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="avgOutputTokens" />
                  </div>
                  <input
                    id={`${panelId}-${draftId}-avgOutputTokens`}
                    type="text"
                    inputMode="numeric"
                    value={
                      draft.avgOutputTokens === null ||
                      Number.isNaN(draft.avgOutputTokens)
                        ? ""
                        : String(draft.avgOutputTokens)
                    }
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "avgOutputTokens",
                        parseNullableInt(e.target.value)
                      )
                    }
                    aria-invalid={fieldErrors.avgOutputTokens ? "true" : "false"}
                    placeholder="Enter output tokens"
                    className={inputClass}
                  />
                  {fieldErrors.avgOutputTokens && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.avgOutputTokens}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-taskType`}
                      className="text-sm font-medium text-foreground"
                    >
                      Task type *
                    </label>
                    <FieldProvenanceBadge draft={draft} field="taskType" />
                  </div>
                  <select
                    id={`${panelId}-${draftId}-taskType`}
                    value={draft.taskType ?? ""}
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "taskType",
                        (e.target.value || null) as TaskType | null
                      )
                    }
                    aria-invalid={fieldErrors.taskType ? "true" : "false"}
                    className={inputClass}
                  >
                    <option value="">Select task type...</option>
                    {TASK_TYPES.map((task) => (
                      <option key={task} value={task}>
                        {TASK_TYPE_LABELS[task]}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.taskType && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.taskType}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-qualityRequirement`}
                      className="text-sm font-medium text-foreground"
                    >
                      Quality requirement *
                    </label>
                    <FieldProvenanceBadge
                      draft={draft}
                      field="qualityRequirement"
                    />
                  </div>
                  <select
                    id={`${panelId}-${draftId}-qualityRequirement`}
                    value={draft.qualityRequirement ?? ""}
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "qualityRequirement",
                        (e.target.value || null) as QualityRequirement | null
                      )
                    }
                    aria-invalid={fieldErrors.qualityRequirement ? "true" : "false"}
                    className={inputClass}
                  >
                    <option value="">Select quality requirement...</option>
                    {QUALITY_REQUIREMENTS.map((tier) => (
                      <option key={tier} value={tier}>
                        {QUALITY_TIER_LABELS[tier]}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.qualityRequirement && (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.qualityRequirement}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-repeatedPrefixPercent`}
                      className="text-sm font-medium text-foreground"
                    >
                      Repeated prefix (%)
                    </label>
                    <FieldProvenanceBadge
                      draft={draft}
                      field="repeatedPrefixPercent"
                    />
                  </div>
                  <input
                    id={`${panelId}-${draftId}-repeatedPrefixPercent`}
                    type="text"
                    inputMode="decimal"
                    value={
                      draft.repeatedPrefixPercent === null ||
                      Number.isNaN(draft.repeatedPrefixPercent)
                        ? ""
                        : String(draft.repeatedPrefixPercent)
                    }
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "repeatedPrefixPercent",
                        parseNullableNumber(e.target.value)
                      )
                    }
                    aria-invalid={
                      fieldErrors.repeatedPrefixPercent ? "true" : "false"
                    }
                    placeholder="Defaults to 0 if unknown"
                    className={inputClass}
                  />
                  {fieldErrors.repeatedPrefixPercent ? (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.repeatedPrefixPercent}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      0–100%. If omitted, safely defaults to 0% (no caching savings).
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${panelId}-${draftId}-deferrable24hPercent`}
                      className="text-sm font-medium text-foreground"
                    >
                      Deferrable 24h (%)
                    </label>
                    <FieldProvenanceBadge
                      draft={draft}
                      field="deferrable24hPercent"
                    />
                  </div>
                  <input
                    id={`${panelId}-${draftId}-deferrable24hPercent`}
                    type="text"
                    inputMode="decimal"
                    value={
                      draft.deferrable24hPercent === null ||
                      Number.isNaN(draft.deferrable24hPercent)
                        ? ""
                        : String(draft.deferrable24hPercent)
                    }
                    onChange={(e) =>
                      onUpdateField(
                        draftId,
                        "deferrable24hPercent",
                        parseNullableNumber(e.target.value)
                      )
                    }
                    aria-invalid={
                      fieldErrors.deferrable24hPercent ? "true" : "false"
                    }
                    placeholder="Defaults to 0 if unknown"
                    className={inputClass}
                  />
                  {fieldErrors.deferrable24hPercent ? (
                    <p className="mt-1 text-xs text-destructive">
                      Error: {fieldErrors.deferrable24hPercent}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      0–100%. If omitted, safely defaults to 0% (no batch savings).
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" size="lg" className="min-h-11 gap-2 px-5">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Approve &amp; Add to Workloads
                </Button>
              </div>
            </form>
          );
        })}
      </div>
    </section>
  );
}
