"use client";

import React, { useId, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PortfolioOptimizationSummary } from "@/types/engine";

interface TestReportEmailCardProps {
  summary: PortfolioOptimizationSummary;
}

type DeliveryState =
  | { kind: "idle" }
  | { kind: "sending" }
  | {
      kind: "sent";
      messageId: string;
      recipientEmail: string;
      isSandboxTestSender: boolean;
    }
  | {
      kind: "failed";
      code?: string;
      message: string;
    };

export function TestReportEmailCard({ summary }: TestReportEmailCardProps) {
  const formId = useId();
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [deliveryState, setDeliveryState] = useState<DeliveryState>({
    kind: "idle",
  });

  const validateEmailField = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return "Enter the email address registered with your Resend account.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return "Enter a valid email address.";
    }
    return null;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);

    const fieldError = validateEmailField(recipientEmail);
    setEmailError(fieldError);
    if (fieldError) {
      return;
    }

    setDeliveryState({ kind: "sending" });

    try {
      const response = await fetch("/api/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim(),
          ...(recipientName.trim()
            ? { recipientName: recipientName.trim() }
            : {}),
          summary: {
            calculationDate: summary.calculationDate,
            workloadCount: summary.workloads.length,
            totalCurrentMonthlySpend: summary.totalCurrentMonthlySpend,
            totalOptimizedMonthlySpend: summary.totalOptimizedMonthlySpend,
            totalMonthlySavings: summary.totalMonthlySavings,
            totalAnnualSavings: summary.totalAnnualSavings,
            savingsPercentage: summary.savingsPercentage,
            hasIncompletePricing: summary.hasIncompletePricing,
            hasIncompleteCachingCalculations:
              summary.hasIncompleteCachingCalculations,
          },
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        status?: string;
        code?: string;
        messageId?: string;
        recipientEmail?: string;
        isSandboxTestSender?: boolean;
        message?: string;
      };

      if (
        !response.ok ||
        !payload.ok ||
        payload.status !== "sent" ||
        !payload.messageId
      ) {
        setDeliveryState({
          kind: "failed",
          code: payload.code,
          message:
            payload.message ||
            "Resend could not deliver the test report email.",
        });
        return;
      }

      setDeliveryState({
        kind: "sent",
        messageId: payload.messageId,
        recipientEmail: payload.recipientEmail ?? recipientEmail.trim(),
        isSandboxTestSender: Boolean(payload.isSandboxTestSender),
      });
    } catch {
      setDeliveryState({
        kind: "failed",
        code: "NETWORK_ERROR",
        message:
          "Network error while contacting the email delivery endpoint. Email was not sent.",
      });
    }
  };

  return (
    <section
      aria-labelledby="test-report-email-heading"
      className="rounded-xl border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3
            id="test-report-email-heading"
            className="flex items-center gap-2 text-base font-semibold text-foreground"
          >
            <Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Test Report Email Delivery (Resend)
          </h3>
          <p className="text-xs text-muted-foreground">
            Dispatch a summary of this calculated report server-side using{" "}
            <code className="font-mono">RESEND_FROM_EMAIL</code>.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-border bg-background p-3.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>Development / Test Mode:</strong> When using{" "}
          <code className="font-mono text-foreground">
            SpendLens &lt;onboarding@resend.dev&gt;
          </code>
          , Resend restricts delivery strictly to the email address registered
          on your Resend account. Sending to arbitrary users requires verifying
          a custom domain in Resend and updating{" "}
          <code className="font-mono text-foreground">RESEND_FROM_EMAIL</code>.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${formId}-recipient-email`}
              className="block text-xs font-medium text-foreground"
            >
              Recipient Email Address
            </label>
            <input
              id={`${formId}-recipient-email`}
              type="email"
              value={recipientEmail}
              onChange={(e) => {
                const next = e.target.value;
                setRecipientEmail(next);
                if (touched) {
                  setEmailError(validateEmailField(next));
                }
              }}
              onBlur={() => {
                setTouched(true);
                setEmailError(validateEmailField(recipientEmail));
              }}
              placeholder="your-resend-account@example.com"
              aria-invalid={Boolean(touched && emailError) || undefined}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {touched && emailError && (
              <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {emailError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${formId}-recipient-name`}
              className="block text-xs font-medium text-foreground"
            >
              Recipient Name (optional)
            </label>
            <input
              id={`${formId}-recipient-name`}
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="Alex"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button
            type="submit"
            variant="outline"
            disabled={deliveryState.kind === "sending"}
            className="min-h-10 gap-2"
          >
            {deliveryState.kind === "sending" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Sending via Resend...
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" aria-hidden="true" />
                Send Test Report Email
              </>
            )}
          </Button>
        </div>
      </form>

      {deliveryState.kind === "sent" && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-950 dark:text-emerald-100"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-semibold">
              Test email accepted by Resend for{" "}
              <span className="font-mono">{deliveryState.recipientEmail}</span>
            </p>
            <p className="text-muted-foreground">
              Delivery ID:{" "}
              <span className="font-mono text-foreground">
                {deliveryState.messageId}
              </span>
              {deliveryState.isSandboxTestSender
                ? " (sent via Resend onboarding@resend.dev test sender)."
                : "."}
            </p>
          </div>
        </div>
      )}

      {deliveryState.kind === "failed" && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              Email delivery failed — your report remains saved and intact.
            </p>
            <p>{deliveryState.message}</p>
          </div>
        </div>
      )}
    </section>
  );
}
