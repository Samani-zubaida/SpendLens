"use client";

import React, { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export function resolveShareableReportUrl(params: {
  reportPath: string;
  reportUrl: string | null;
  browserOrigin: string | null;
}): string {
  if (params.reportUrl) {
    return params.reportUrl;
  }
  if (params.browserOrigin) {
    const cleanOrigin = params.browserOrigin.replace(/\/+$/, "");
    return `${cleanOrigin}${params.reportPath}`;
  }
  return params.reportPath;
}

const emptySubscribe = () => () => {};

function useBrowserOrigin(): string | null {
  return useSyncExternalStore(
    emptySubscribe,
    () => (typeof window !== "undefined" ? window.location.origin : null),
    () => null
  );
}

interface ShareReportActionsProps {
  reportPath: string;
  reportUrl: string | null;
  shareTitle?: string;
  shareText?: string;
  showOpenReportButton?: boolean;
}

type ShareFeedback =
  | { kind: "idle" }
  | { kind: "copied"; message: string }
  | { kind: "shared"; message: string }
  | { kind: "error"; message: string };

export function ShareReportActions({
  reportPath,
  reportUrl,
  shareTitle = "SpendLens LLM Cost Intelligence Report",
  shareText = "View this deterministic multi-provider LLM cost analysis report.",
  showOpenReportButton = true,
}: ShareReportActionsProps) {
  const browserOrigin = useBrowserOrigin();
  const [feedback, setFeedback] = useState<ShareFeedback>({ kind: "idle" });

  const resolvedUrl = resolveShareableReportUrl({
    reportPath,
    reportUrl,
    browserOrigin,
  });

  const copyToClipboard = async (successMessage: string) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      setFeedback({
        kind: "error",
        message:
          "Clipboard access is unavailable in this browser. Copy the report URL from the field above.",
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(resolvedUrl);
      setFeedback({
        kind: "copied",
        message: successMessage,
      });
    } catch {
      setFeedback({
        kind: "error",
        message:
          "Could not write to clipboard. Copy the report URL from the field above.",
      });
    }
  };

  const handleNativeShare = async () => {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: resolvedUrl,
        });
        setFeedback({
          kind: "shared",
          message: "Shared report link.",
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        // Fallback smoothly to clipboard copy when native share fails
      }
    }

    await copyToClipboard(
      "Native share unavailable here — copied report link to clipboard."
    );
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-background p-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor={`share-url-${reportPath}`} className="sr-only">
          Public report URL
        </label>
        <input
          id={`share-url-${reportPath}`}
          type="text"
          readOnly
          value={resolvedUrl}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Public report URL"
          className="w-full flex-1 rounded-md border border-border bg-card px-3 py-1.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => copyToClipboard("Report link copied to clipboard.")}
            className="gap-1.5"
          >
            {feedback.kind === "copied" ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {feedback.kind === "copied" ? "Copied" : "Copy Link"}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleNativeShare}
            className="gap-1.5"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Share
          </Button>

          {showOpenReportButton && (
            <Button asChild size="sm" className="gap-1.5">
              <a
                href={reportPath}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open Report
              </a>
            </Button>
          )}
        </div>
      </div>

      {feedback.kind === "copied" || feedback.kind === "shared" ? (
        <p
          role="status"
          className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {feedback.message}
        </p>
      ) : feedback.kind === "error" ? (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-xs text-destructive"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
