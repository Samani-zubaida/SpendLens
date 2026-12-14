"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { SpendLensLogo } from "@/components/layout/SpendLensLogo";
import { Button } from "@/components/ui/button";

export function LandingNavbar() {
  const mobileDialogRef = useRef<HTMLDialogElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const openMenu = () => {
    const dialog = mobileDialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setMenuOpen(true);
  };

  const closeMenu = () => {
    const dialog = mobileDialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <SpendLensLogo href="/" />

        <nav
          aria-label="Primary"
          className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex"
        >
          <a
            href="#features"
            className="transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 py-0.5"
          >
            Features
          </a>
          <a
            href="#how-it-works"
            className="transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 py-0.5"
          >
            How It Works
          </a>
          <a
            href="#optimization"
            className="transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 py-0.5"
          >
            Optimization
          </a>
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard">Overview</Link>
          </Button>
          <Button
            asChild
            size="sm"
            className="min-h-9 gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/workloads">
              Analyze Your Workloads
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <button
          type="button"
          aria-label="Open menu"
          aria-controls="landing-mobile-menu"
          aria-expanded={menuOpen}
          onClick={openMenu}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <dialog
        ref={mobileDialogRef}
        id="landing-mobile-menu"
        aria-label="Site menu"
        onClose={() => setMenuOpen(false)}
        onCancel={() => setMenuOpen(false)}
        className="fixed inset-x-0 top-0 m-0 w-full max-w-none border-b border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-slate-950/40"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <SpendLensLogo href="/" />
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            autoFocus
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Mobile" className="mt-4 flex flex-col gap-2 text-sm">
          <a
            href="#features"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 font-medium text-foreground hover:bg-muted"
          >
            Features
          </a>
          <a
            href="#how-it-works"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 font-medium text-foreground hover:bg-muted"
          >
            How It Works
          </a>
          <a
            href="#optimization"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 font-medium text-foreground hover:bg-muted"
          >
            Optimization
          </a>
          <Link
            href="/dashboard"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 font-medium text-foreground hover:bg-muted"
          >
            Dashboard Overview
          </Link>
        </nav>

        <div className="mt-4 border-t border-border pt-4">
          <Button
            asChild
            className="min-h-10 w-full gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/workloads" onClick={closeMenu}>
              Analyze Your Workloads
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </dialog>
    </header>
  );
}
