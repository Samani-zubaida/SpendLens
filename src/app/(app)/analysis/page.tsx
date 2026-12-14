import type { Metadata } from "next";
import React from "react";
import { CostAnalysisClient } from "@/components/analysis/CostAnalysisClient";

export const metadata: Metadata = {
  title: "Cost Analysis | SpendLens",
  description:
    "Full-width deterministic cost analysis, spend visualizations, and optimization strategy recommendations.",
};

export default function CostAnalysisPage() {
  return <CostAnalysisClient />;
}
