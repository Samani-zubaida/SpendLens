import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import React, { Suspense } from "react";
import { AlertCircle, ArrowLeft } from "lucide-react";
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
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
              SL
            </span>
            <div>
              <p className="text-sm font-semibold leading-none">SpendLens</p>
              <p className="text-xs text-muted-foreground">by Meterline</p>
            </div>
          </Link>

          <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
            Shared Report
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
        <Suspense fallback={<PublicReportSkeleton />}>
          <PublicReportContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
