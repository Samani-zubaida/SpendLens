import Link from "next/link";
import { Calculator, FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReportNotFoundView() {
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
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="rounded-xl border border-border bg-card p-8 text-card-foreground">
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
          <div className="mt-6 flex justify-center">
            <Button asChild size="lg" className="min-h-11 gap-2">
              <Link href="/">
                <Calculator className="h-4 w-4" aria-hidden="true" />
                Calculate Your LLM Savings
              </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
