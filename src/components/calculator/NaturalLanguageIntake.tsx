"use client";

import React, { useId, useState } from "react";
import { AlertTriangle, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MAX_EXTRACTION_DESCRIPTION_LENGTH,
  MIN_EXTRACTION_DESCRIPTION_LENGTH,
} from "@/lib/schemas";

interface NaturalLanguageIntakeProps {
  description: string;
  isExtracting: boolean;
  errorMessage: string | null;
  onDescriptionChange: (value: string) => void;
  onExtract: () => void;
  onSwitchToManual: () => void;
}

const EXAMPLE_PROMPTS = [
  {
    label: "Support Chat + Batch",
    text: "We use GPT-6 Sol for approximately 100,000 customer support requests per month. Each request uses around 2,000 input tokens and generates 500 output tokens. Most requests are simple support questions, and about 30% can wait until the next day.",
  },
  {
    label: "Multi-Workload Coding & Triage",
    text: "We run 40,000 complex coding reviews per month on Claude Opus 5.5 averaging 8,000 input tokens and 1,200 output tokens with 60% repeated system prompts. Separately, we classify 500,000 support emails/month on DeepSeek Flash with 500 input tokens and 50 output tokens.",
  },
] as const;

export function NaturalLanguageIntake({
  description,
  isExtracting,
  errorMessage,
  onDescriptionChange,
  onExtract,
  onSwitchToManual,
}: NaturalLanguageIntakeProps) {
  const formId = useId();
  const [touched, setTouched] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const validateText = (text: string): string | null => {
    const trimmed = text.trim();
    if (trimmed.length < MIN_EXTRACTION_DESCRIPTION_LENGTH) {
      return `Please enter at least ${MIN_EXTRACTION_DESCRIPTION_LENGTH} characters describing your LLM usage.`;
    }
    if (trimmed.length > MAX_EXTRACTION_DESCRIPTION_LENGTH) {
      return `Description must be ${MAX_EXTRACTION_DESCRIPTION_LENGTH} characters or fewer.`;
    }
    return null;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    const err = validateText(description);
    if (err) {
      setLocalError(err);
      document.getElementById(`${formId}-textarea`)?.focus();
      return;
    }
    setLocalError(null);
    onExtract();
  };

  const activeFieldError = touched ? localError : null;

  return (
    <form
      aria-labelledby={`${formId}-heading`}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5"
    >
      <div>
        <h2
          id={`${formId}-heading`}
          className="text-base font-semibold text-foreground"
        >
          Describe Your Workload in Plain English
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Gemini extracts structured fields for your explicit review—nothing is
          added or calculated until you approve the values.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <span className="self-center text-xs font-medium text-muted-foreground">
          Try an example:
        </span>
        {EXAMPLE_PROMPTS.map((example) => (
          <Button
            key={example.label}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onDescriptionChange(example.text);
              setLocalError(null);
            }}
          >
            {example.label}
          </Button>
        ))}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={`${formId}-textarea`}
            className="block text-sm font-medium text-foreground"
          >
            Workload description <span aria-hidden="true">*</span>
          </label>
          <span className="text-xs text-muted-foreground">
            {description.length} / {MAX_EXTRACTION_DESCRIPTION_LENGTH}
          </span>
        </div>

        <p
          id={`${formId}-hint`}
          className="mt-1 text-xs text-muted-foreground"
        >
          Include providers, models, monthly requests, token counts, task type,
          and any caching or batch percentages you know.
        </p>

        <textarea
          id={`${formId}-textarea`}
          name="description"
          rows={5}
          maxLength={MAX_EXTRACTION_DESCRIPTION_LENGTH}
          required
          value={description}
          onChange={(e) => {
            onDescriptionChange(e.target.value);
            if (localError) {
              setLocalError(null);
            }
          }}
          onBlur={() => {
            setTouched(true);
            setLocalError(validateText(description));
          }}
          aria-invalid={activeFieldError ? "true" : "false"}
          aria-describedby={
            activeFieldError
              ? `${formId}-hint ${formId}-error`
              : `${formId}-hint`
          }
          placeholder="Example: We use GPT-6 Sol for 100,000 customer support requests/month (~2,000 input tokens, 500 output tokens)..."
          className="mt-2 block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm leading-relaxed text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-[invalid=true]:border-destructive"
        />

        {activeFieldError && (
          <p
            id={`${formId}-error`}
            className="mt-1.5 text-xs text-destructive"
          >
            Error: {activeFieldError}
          </p>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <p className="font-medium">AI extraction unavailable</p>
              <p className="text-muted-foreground">{errorMessage}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSwitchToManual}
              >
                Switch to Manual Workload Entry
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Protected by server-side rate limits and a $5/day AI extraction cap.
        </p>
        <Button
          type="submit"
          size="lg"
          disabled={isExtracting}
          className="min-h-11 gap-2 px-5"
        >
          {isExtracting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Extracting Fields...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Extract Workload Fields
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
