import React from "react";
import Link from "next/link";
import { cn } from "cn";

interface SpendLensLogoProps {
  href?: string;
  compact?: boolean;
  className?: string;
}

export function SpendLensLogo({
  href = "/",
  compact = false,
  className,
}: SpendLensLogoProps) {
  const inner = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs ring-1 ring-slate-900/10"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 16.5L9.5 11L13.5 15L20 7.5"
            stroke="#34d399"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="7.5" r="2" fill="#34d399" />
          <path
            d="M4 19.5H20"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-semibold tracking-tight text-foreground leading-none">
          SpendLens
        </span>
        {!compact && (
          <span className="mt-0.5 text-[11px] font-medium text-muted-foreground leading-none">
            by Meterline
          </span>
        )}
      </span>
    </span>
  );

  if (!href) {
    return inner;
  }

  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      {inner}
    </Link>
  );
}
