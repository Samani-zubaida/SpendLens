import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Report Not Found | SpendLens",
  description:
    "The requested SpendLens cost intelligence report could not be found.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ReportNotFoundPage() {
  notFound();
}
