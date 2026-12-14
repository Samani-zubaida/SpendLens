import type { Metadata } from "next";
import React from "react";
import { OverviewDashboard } from "@/components/dashboard/OverviewDashboard";

export const metadata: Metadata = {
  title: "Overview | SpendLens",
  description:
    "Overview of configured LLM workloads, baseline spend, and optimization opportunities.",
};

export default function DashboardPage() {
  return <OverviewDashboard />;
}
