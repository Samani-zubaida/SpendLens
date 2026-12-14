import type { Metadata } from "next";
import React, { Suspense } from "react";
import { WorkloadsPageClient } from "@/components/workloads/WorkloadsPageClient";

export const metadata: Metadata = {
  title: "Workloads | SpendLens",
  description:
    "Manage configured AI workloads, inspect usage parameters, and run deterministic cost analysis.",
};

function WorkloadsSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading workloads">
      <div className="h-16 animate-pulse rounded-xl border border-border bg-card" />
      <div className="h-72 animate-pulse rounded-xl border border-border bg-card" />
    </div>
  );
}

export default function WorkloadsPage() {
  return (
    <Suspense fallback={<WorkloadsSkeleton />}>
      <WorkloadsPageClient />
    </Suspense>
  );
}
