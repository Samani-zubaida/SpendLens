import Link from "next/link";
import { Calculator, FileQuestion } from "lucide-react";
import { SpendLensLogo } from "@/components/layout/SpendLensLogo";
import { Button } from "@/components/ui/button";

export function ReportNotFoundView() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <SpendLensLogo href="/" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="rounded-2xl border border-border bg-card p-8 text-card-foreground shadow-2xs">
          <FileQuestion
            className="mx-auto h-10 w-10 text-muted-foreground"
            aria-hidden="true"
          />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">
            SpendLens Report Not Found
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This public report link is invalid or no longer exists. Generate a
            new deterministic cost optimization report using SpendLens.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="min-h-11 gap-2 bg-slate-900 text-white hover:bg-slate-800"
            >
              <Link href="/workloads">
                <Calculator className="h-4 w-4" aria-hidden="true" />
                Analyze Your Workloads
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="min-h-11">
              <Link href="/">Back to Home</Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
