"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Mail,
  Search,
} from "lucide-react";
import {
  formatPercent,
  formatUsd,
} from "@/components/dashboard/dashboard-selectors";
import {
  useIsHydrated,
  useSavedReportsStore,
} from "@/components/layout/use-spendlens-stores";
import { resolveShareableReportUrl } from "@/components/report/ShareReportActions";
import { Button } from "@/components/ui/button";

const PUBLIC_ID_CLIENT_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;

function extractPublicIdFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (PUBLIC_ID_CLIENT_PATTERN.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, "https://spendlens.local");
    const match = parsed.pathname.match(/\/report\/([A-Za-z0-9_-]{12,64})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function ReportsPageClient() {
  const router = useRouter();
  const formId = useId();
  const hydrated = useIsHydrated();
  const savedReports = useSavedReportsStore();

  const [lookupInput, setLookupInput] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const browserOrigin =
    hydrated && typeof window !== "undefined" ? window.location.origin : null;

  const handleCopyLink = async (
    publicId: string,
    reportPath: string,
    reportUrl: string | null
  ) => {
    setCopyError(null);
    const resolved = resolveShareableReportUrl({
      reportPath,
      reportUrl,
      browserOrigin,
    });

    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      setCopyError(
        "Clipboard access is unavailable in this browser. Open the report to copy its URL."
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(resolved);
      setCopiedId(publicId);
    } catch {
      setCopyError("Could not copy public link to clipboard.");
    }
  };

  const handleLookupSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const extracted = extractPublicIdFromInput(lookupInput);
    if (!extracted) {
      setLookupError(
        "Enter a valid public report ID (12–64 characters) or a /report/<publicId> URL."
      );
      return;
    }
    setLookupError(null);
    router.push(`/report/${extracted}`);
  };

  if (!hydrated) {
    return (
      <div className="space-y-6" aria-label="Loading saved reports">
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
            id="reports-heading"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            Reports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Access your saved cost intelligence reports, copy shareable URLs,
            or open public snapshots.
          </p>
        </div>

        <Button
          asChild
          className="min-h-10 gap-2 self-start bg-slate-900 text-white hover:bg-slate-800 sm:self-auto"
        >
          <Link href="/analysis">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            Create New Analysis
          </Link>
        </Button>
      </div>

      {/* Storage / Copy Status */}
      {savedReports.warning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedReports.warning}</span>
        </div>
      )}

      {copyError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{copyError}</span>
        </div>
      )}

      {/* Open Existing Public Report by ID / URL */}
      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <form
          onSubmit={handleLookupSubmit}
          noValidate
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label
              htmlFor={`${formId}-lookup`}
              className="block text-xs font-semibold text-foreground"
            >
              Open an Existing Public Report by ID or URL
            </label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Public reports are non-enumerable for privacy. Paste a public ID or
              report link received via email to open it directly.
            </p>
            <div className="relative mt-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id={`${formId}-lookup`}
                type="text"
                value={lookupInput}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                aria-invalid={lookupError ? "true" : undefined}
                placeholder="e.g. AbCdEf123456_xyz or https://spend-lens-woad.vercel.app/report/..."
                className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <Button type="submit" variant="outline" className="min-h-9 shrink-0">
            Open Public Report
          </Button>
        </form>

        {lookupError && (
          <p
            role="alert"
            className="mt-2 flex items-center gap-1.5 text-xs text-destructive"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{lookupError}</span>
          </p>
        )}
      </section>

      {/* Saved Reports List / Empty State */}
      {savedReports.reports.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <FileSpreadsheet
            className="h-10 w-10 text-muted-foreground/60"
            aria-hidden="true"
          />
          <h2 className="mt-4 text-base font-semibold text-foreground">
            No saved reports in this workspace yet
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
            Run deterministic analysis on your workloads, then submit the{" "}
            <strong>Save Report</strong> form on the Cost Analysis page to
            persist a snapshot and generate a shareable public link.
          </p>
          <Button
            asChild
            size="lg"
            className="mt-5 min-h-11 gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/analysis">Go to Cost Analysis</Link>
          </Button>
        </section>
      ) : (
        <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="saved-reports-table-heading"
                className="text-sm font-semibold text-foreground"
              >
                Saved Cost Intelligence Reports ({savedReports.reports.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Public links contain server-recalculated metrics only—zero lead
                or email details are exposed.
              </p>
            </div>
          </div>

          <div
            className="spendlens-table-container"
            role="region"
            tabIndex={0}
            aria-labelledby="saved-reports-table-heading"
          >
            <table className="spendlens-responsive-table text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold text-muted-foreground">
                  <th scope="col" className="py-3 pr-4">
                    Report
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    Generated Date
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Total Estimated Cost
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Potential Savings
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    Status
                  </th>
                  <th scope="col" className="py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {savedReports.reports.map((report) => {
                  const isCopied = copiedId === report.publicId;
                  return (
                    <tr
                      key={report.publicId}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <th
                        scope="row"
                        className="py-3.5 pr-4 align-middle font-semibold text-foreground"
                      >
                        <span className="block">{report.title}</span>
                        <span className="mt-0.5 block font-mono text-[11px] font-normal text-muted-foreground">
                          ID: {report.publicId} • {report.workloadCount}{" "}
                          workload{report.workloadCount === 1 ? "" : "s"}
                        </span>
                      </th>

                      <td
                        data-label="Generated Date"
                        className="py-3.5 pr-4 align-middle text-xs tabular-nums text-muted-foreground"
                      >
                        {report.createdAt.slice(0, 10)}
                        <span className="block text-[11px]">
                          Pricing: {report.calculationDate}
                        </span>
                      </td>

                      <td
                        data-label="Total Estimated Cost"
                        className="py-3.5 pr-4 align-middle text-right tabular-nums"
                      >
                        <span className="font-semibold text-foreground">
                          {formatUsd(report.totalCurrentMonthlySpend)}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          → {formatUsd(report.totalOptimizedMonthlySpend)}/mo
                        </span>
                      </td>

                      <td
                        data-label="Potential Savings"
                        className="py-3.5 pr-4 align-middle text-right font-semibold tabular-nums text-emerald-700"
                      >
                        {formatUsd(report.totalMonthlySavings)}/mo
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          ({formatPercent(report.savingsPercentage)})
                        </span>
                      </td>

                      <td
                        data-label="Status"
                        className="py-3.5 pr-4 align-middle text-xs"
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {report.hasIncompletePricing ? (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              Partial Pricing
                            </span>
                          ) : (
                            <span className="rounded-full border border-emerald-600/30 bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                              Saved
                            </span>
                          )}

                          {report.emailStatus === "sent" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
                              <Mail className="h-3 w-3" aria-hidden="true" />
                              Emailed
                            </span>
                          )}
                          {report.emailStatus === "failed" && (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-800">
                              Email failed
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        data-label="Actions"
                        className="py-3.5 align-middle text-right"
                      >
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button asChild size="xs" variant="outline">
                            <Link href={report.reportPath}>View Report</Link>
                          </Button>

                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              handleCopyLink(
                                report.publicId,
                                report.reportPath,
                                report.reportUrl
                              )
                            }
                            aria-label={`Copy public link for ${report.title}`}
                            className="gap-1"
                          >
                            {isCopied ? (
                              <Check
                                className="h-3.5 w-3.5 text-emerald-700"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{isCopied ? "Copied" : "Copy Link"}</span>
                          </Button>

                          <Button asChild size="xs" variant="outline">
                            <a
                              href={report.reportPath}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open public report ${report.title} in new tab`}
                              className="gap-1"
                            >
                              <span>Open</span>
                              <ExternalLink
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                            </a>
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
    </div>
  );
}
