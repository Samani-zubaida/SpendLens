import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import React, { Suspense } from "react";
import { AlertCircle, ArrowLeft, ArrowRight } from "lucide-react";
import { SpendLensLogo } from "@/components/layout/SpendLensLogo";
import { PublicReportView } from "@/components/report/PublicReportView";
import { Button } from "@/components/ui/button";
import {
  buildPublicReportMetadata,
  buildPublicReportPath,
  buildPublicReportUrl,
  loadCachedPublicReport,
} from "@/lib/reports";

type ReportPageProps = {
  params: Promise<{ publicId: string }>;
};

export async function generateMetadata({
  params,
}: ReportPageProps): Promise<Metadata> {
  const { publicId } = await params;
  const outcome = await loadCachedPublicReport(publicId);
  return buildPublicReportMetadata(publicId, outcome);
}

async function PublicReportContent({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  const outcome = await loadCachedPublicReport(publicId);

  if (outcome.status === "not_found") {
    notFound();
  }

  if (outcome.status === "error") {
    return (
      <section
        role="alert"
        className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-destructive"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-3">
            <h1 className="text-base font-semibold">
              Unable to Load Public Report
            </h1>
            <p className="text-sm">{outcome.message}</p>
            <Button asChild variant="outline" size="sm">
              <Link href="/" className="gap-1.5">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to SpendLens Calculator
              </Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <PublicReportView
      report={outcome.report}
      reportPath={buildPublicReportPath(outcome.report.publicId)}
      reportUrl={buildPublicReportUrl(outcome.report.publicId)}
    />
  );
}

function PublicReportSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading public report">
      <div className="h-44 animate-pulse rounded-xl border border-border bg-card" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 animate-pulse rounded-xl border border-border bg-card"
          />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-border bg-card" />
    </div>
  );
}

export default function PublicReportPage({ params }: ReportPageProps) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SpendLensLogo href="/" />
            <span className="hidden rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
              Public Financial Report
            </span>
          </div>

          <Button
            asChild
            size="sm"
            className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/workloads">
              <span>Analyze Your Workloads</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Suspense fallback={<PublicReportSkeleton />}>
          <PublicReportContent params={params} />
        </Suspense>
      </main>

      <footer className="border-t border-border bg-card py-6 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <SpendLensLogo href="/" compact />
            <span>
              Deterministic LLM Cost Intelligence • Built for Meterline
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:text-foreground hover:underline">
              Product Overview
            </Link>
            <Link
              href="/workloads"
              className="hover:text-foreground hover:underline"
            >
              Run Your Own Analysis
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
