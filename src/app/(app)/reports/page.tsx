import type { Metadata } from "next";
import React from "react";
import { ReportsPageClient } from "@/components/reports/ReportsPageClient";

export const metadata: Metadata = {
  title: "Reports | SpendLens",
  description:
    "View saved LLM cost intelligence reports, copy share links, and open public snapshots.",
};

export default function ReportsPage() {
  return <ReportsPageClient />;
}
