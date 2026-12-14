"use client";

import React, { useId, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareReportActions } from "@/components/report/ShareReportActions";
import { recordSavedReport } from "@/lib/reports/local-reports";
import type { EngineOptions, Workload } from "@/lib/schemas";
import type { PortfolioOptimizationSummary } from "@/types/engine";
import { formatUsd } from "./dashboard-selectors";

interface SaveReportCardProps {
  workloads: Workload[];
  options: EngineOptions;
  summary: PortfolioOptimizationSummary;
  isStale: boolean;
}

type SaveReportStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | {
      kind: "saved";
      publicId: string;
      reportPath: string;
      reportUrl: string | null;
      deduplicated: boolean;
      serverMonthlySavings: number;
      email:
        | { status: "sent"; messageId: string | null }
        | { status: "failed"; code: string; message: string }
        | { status: "pending" };
    }
  | {
      kind: "error";
      message: string;
    };

function buildSnapshotSignature(
  workloads: Workload[],
  options: EngineOptions
): string {
  return JSON.stringify({ workloads, options });
}

export function SaveReportCard({
  workloads,
  options,
  summary,
  isStale,
}: SaveReportCardProps) {
  const formId = useId();
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [jobRole, setJobRole] = useState("");
  const [reportedSpend, setReportedSpend] = useState("");
  const [websiteHoneypot, setWebsiteHoneypot] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [spendError, setSpendError] = useState<string | null>(null);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [saveState, setSaveState] = useState<SaveReportStatus>({
    kind: "idle",
  });

  const idempotencyRef = useRef<{ signature: string; key: string } | null>(
    null
  );

  const validateEmail = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return "Email address is required to save and receive your report.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return "Enter a valid email address.";
    }
    return null;
  };

  const validateOptionalSpend = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return "Monthly AI spend must be zero or a positive number.";
    }
    return null;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouchedEmail(true);

    const eErr = validateEmail(email);
    const sErr = validateOptionalSpend(reportedSpend);
    setEmailError(eErr);
    setSpendError(sErr);

    if (eErr || sErr || workloads.length === 0) {
      return;
    }

    const signature = buildSnapshotSignature(workloads, options);
    if (
      !idempotencyRef.current ||
      idempotencyRef.current.signature !== signature
    ) {
      const nextKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
      idempotencyRef.current = { signature, key: nextKey };
    }

    setSaveState({ kind: "saving" });

    const parsedSpend =
      reportedSpend.trim().length > 0 ? Number(reportedSpend.trim()) : undefined;

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workloads,
          options,
          idempotencyKey: idempotencyRef.current.key,
          website: websiteHoneypot,
          lead: {
            email: email.trim(),
            ...(company.trim() ? { company: company.trim() } : {}),
            ...(jobRole.trim() ? { jobRole: jobRole.trim() } : {}),
            ...(parsedSpend !== undefined
              ? { reportedMonthlyAiSpendUsd: parsedSpend }
              : {}),
          },
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        deduplicated?: boolean;
        reportSaved?: boolean;
        message?: string;
        report?: {
          publicId: string;
          title?: string | null;
          createdAt?: string;
          reportPath?: string;
          reportUrl?: string | null;
          calculationResults: PortfolioOptimizationSummary;
        };
        email?:
          | { status: "sent"; messageId: string | null }
          | { status: "failed"; code: string; message: string }
          | { status: "pending" };
      };

      if (!response.ok || !payload.ok || !payload.reportSaved || !payload.report) {
        setSaveState({
          kind: "error",
          message:
            payload.message ||
            "Could not save your report right now. Please try again.",
        });
        return;
      }

      const resolvedPath =
        payload.report.reportPath ?? `/report/${payload.report.publicId}`;
      const serverCalc = payload.report.calculationResults;
      const emailStatus = payload.email?.status ?? "pending";

      recordSavedReport({
        publicId: payload.report.publicId,
        title:
          payload.report.title && payload.report.title.trim().length > 0
            ? payload.report.title.trim()
            : "LLM Cost Intelligence Report",
        createdAt: payload.report.createdAt ?? new Date().toISOString(),
        reportPath: resolvedPath,
        reportUrl: payload.report.reportUrl ?? null,
        calculationDate: serverCalc.calculationDate,
        workloadCount: serverCalc.workloads.length,
        resolvedWorkloadCount:
          serverCalc.workloads.length - serverCalc.unresolvedWorkloadCount,
        totalCurrentMonthlySpend: serverCalc.totalCurrentMonthlySpend,
        totalOptimizedMonthlySpend: serverCalc.totalOptimizedMonthlySpend,
        totalMonthlySavings: serverCalc.totalMonthlySavings,
        savingsPercentage: serverCalc.savingsPercentage,
        hasIncompletePricing: serverCalc.hasIncompletePricing,
        emailStatus,
      });

      setSaveState({
        kind: "saved",
        publicId: payload.report.publicId,
        reportPath: resolvedPath,
        reportUrl: payload.report.reportUrl ?? null,
        deduplicated: Boolean(payload.deduplicated),
        serverMonthlySavings: serverCalc.totalMonthlySavings,
        email: payload.email ?? { status: "pending" },
      });
    } catch {
      setSaveState({
        kind: "error",
        message:
          "Network error while saving your report. Please check your connection and retry.",
      });
    }
  };

  const inputClassName =
    "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <section
      aria-labelledby="save-report-heading"
      className="rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-1">
        <h3
          id="save-report-heading"
          className="flex items-center gap-2 text-base font-semibold text-foreground"
        >
          <BookmarkCheck
            className="h-4 w-4 text-emerald-700 dark:text-emerald-300"
            aria-hidden="true"
          />
          Save Report &amp; Receive Results via Email
        </h3>
        <p className="text-xs text-muted-foreground">
          Persists your workloads and server-recalculated cost intelligence
          report to Supabase PostgreSQL, associates your contact details
          privately, and emails a summary via Gmail SMTP.
        </p>
      </div>

      {isStale && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Saving will recalculate your current modified workloads and settings
            authoritatively on the server before persisting.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        {/* Accessible hidden honeypot field to block automated bot submissions */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor={`${formId}-website`}>Leave this field blank</label>
          <input
            id={`${formId}-website`}
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={websiteHoneypot}
            onChange={(e) => setWebsiteHoneypot(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${formId}-email`}
              className="block text-xs font-medium text-foreground"
            >
              Work Email <span className="text-destructive">*</span>
            </label>
            <input
              id={`${formId}-email`}
              type="email"
              required
              value={email}
              onChange={(e) => {
                const next = e.target.value;
                setEmail(next);
                if (touchedEmail) {
                  setEmailError(validateEmail(next));
                }
              }}
              onBlur={() => {
                setTouchedEmail(true);
                setEmailError(validateEmail(email));
              }}
              placeholder="you@company.com"
              aria-invalid={Boolean(touchedEmail && emailError) || undefined}
              className={inputClassName}
            />
            {touchedEmail && emailError && (
              <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {emailError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${formId}-company`}
              className="block text-xs font-medium text-foreground"
            >
              Company (optional)
            </label>
            <input
              id={`${formId}-company`}
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Acme AI"
              className={inputClassName}
            />
          </div>

          <div>
            <label
              htmlFor={`${formId}-role`}
              className="block text-xs font-medium text-foreground"
            >
              Job Role (optional)
            </label>
            <input
              id={`${formId}-role`}
              type="text"
              value={jobRole}
              onChange={(e) => setJobRole(e.target.value)}
              placeholder="VP Engineering / Founder"
              className={inputClassName}
            />
          </div>

          <div>
            <label
              htmlFor={`${formId}-spend`}
              className="block text-xs font-medium text-foreground"
            >
              Estimated Current Monthly AI Spend in USD (optional)
            </label>
            <input
              id={`${formId}-spend`}
              type="number"
              min={0}
              step="any"
              value={reportedSpend}
              onChange={(e) => {
                const next = e.target.value;
                setReportedSpend(next);
                setSpendError(validateOptionalSpend(next));
              }}
              placeholder={String(Math.round(summary.totalCurrentMonthlySpend))}
              aria-invalid={Boolean(spendError) || undefined}
              className={inputClassName}
            />
            {spendError && (
              <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {spendError}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-[11px] text-muted-foreground">
            Private lead details are stored separately from non-PII report data
            and excluded from public share links.
          </p>

          <Button
            type="submit"
            disabled={saveState.kind === "saving" || workloads.length === 0}
            className="min-h-10 gap-2"
          >
            {saveState.kind === "saving" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving Report...
              </>
            ) : (
              <>
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                Save Report
              </>
            )}
          </Button>
        </div>
      </form>

      {saveState.kind === "saved" && (
        <div className="mt-4 space-y-2">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-950 dark:text-emerald-100"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">
                {saveState.deduplicated
                  ? "Existing report returned (duplicate submission prevented)."
                  : "Report and contact record saved to Supabase."}
              </p>
              <p className="text-muted-foreground">
                Report Reference ID:{" "}
                <span className="font-mono font-medium text-foreground">
                  {saveState.publicId}
                </span>{" "}
                • Server-verified monthly savings:{" "}
                <span className="font-semibold text-foreground">
                  {formatUsd(saveState.serverMonthlySavings)}
                </span>
              </p>
            </div>
          </div>

          {saveState.email.status === "sent" && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs text-emerald-900 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                Report email dispatched via Gmail SMTP
                {saveState.email.messageId
                  ? ` (Message ID: ${saveState.email.messageId})`
                  : "."}
              </p>
            </div>
          )}

          {saveState.email.status === "failed" && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Report remained saved, but email delivery failed (
                  {saveState.email.code}).
                </p>
                <p className="mt-0.5">{saveState.email.message}</p>
              </div>
            </div>
          )}

          <div className="space-y-1.5 pt-1">
            <p className="text-xs font-medium text-foreground">
              Public Shareable Report Link
            </p>
            <ShareReportActions
              reportPath={saveState.reportPath}
              reportUrl={saveState.reportUrl}
              shareTitle="SpendLens LLM Cost Intelligence Report"
              shareText={`Estimated monthly savings: ${formatUsd(saveState.serverMonthlySavings)}/mo`}
              showOpenReportButton
            />
          </div>
        </div>
      )}

      {saveState.kind === "error" && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{saveState.message}</p>
        </div>
      )}
    </section>
  );
}
