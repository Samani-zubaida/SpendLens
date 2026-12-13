import { WorkloadIntakeWorkspace } from "@/components/calculator/WorkloadIntakeWorkspace";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
              SL
            </span>
            <div>
              <p className="text-sm font-semibold leading-none">SpendLens</p>
              <p className="text-xs text-muted-foreground">by Meterline</p>
            </div>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
            Cost Intelligence Workspace
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            LLM Cost Intelligence &amp; Optimization Platform
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Analyze and optimize your LLM spend
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Describe your LLM usage in plain English for structured Gemini
            extraction or add workloads manually, configure optimization
            controls, and run deterministic savings analysis across all six
            supported providers.
          </p>
        </div>

        <WorkloadIntakeWorkspace />
      </main>
    </div>
  );
}
