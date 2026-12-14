import type { Metadata } from "next";
import React from "react";
import { NewWorkloadPageClient } from "@/components/workloads/NewWorkloadPageClient";

export const metadata: Metadata = {
  title: "Add Workload | SpendLens",
  description:
    "Add an AI workload via Gemini natural-language extraction or manual parameter entry.",
};

export default function NewWorkloadPage() {
  return <NewWorkloadPageClient />;
}
