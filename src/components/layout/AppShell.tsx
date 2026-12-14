"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  Menu,
  Plus,
  X,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { SpendLensLogo } from "./SpendLensLogo";
import {
  useIsHydrated,
  useSavedReportsStore,
  useWorkspaceCalculationState,
} from "./use-spendlens-stores";

interface NavItem {
  href: string;
  label: string;
  matchPrefixes: string[];
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  statusDot?: "ready" | "stale";
}

const PAGE_LABELS: Array<{ prefix: string; title: string; description: string }> = [
  {
    prefix: "/workloads/new",
    title: "Add Workload",
    description: "Structured Gemini extraction or manual entry",
  },
  {
    prefix: "/workloads",
    title: "Workloads",
    description: "Manage AI workloads and usage profiles",
  },
  {
    prefix: "/analysis",
    title: "Cost Analysis",
    description: "Deterministic savings breakdown and charts",
  },
  {
    prefix: "/reports",
    title: "Reports",
    description: "Saved snapshots and public report links",
  },
  {
    prefix: "/dashboard",
    title: "Overview",
    description: "Portfolio spend and optimization summary",
  },
];

function isRouteActive(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function WorkspaceNavList({
  navItems,
  pathname,
  onNavigate,
}: {
  navItems: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="space-y-1">
      {navItems.map((item) => {
        const active = isRouteActive(pathname, item.matchPrefixes);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "group relative flex min-h-10 items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-accent text-accent-foreground shadow-2xs ring-1 ring-emerald-600/20 font-semibold"
                  : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-emerald-600"
                />
              )}
              <span className="flex items-center gap-2.5 pl-1">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active
                      ? "text-emerald-700"
                      : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                <span>{item.label}</span>
              </span>

              {typeof item.badge === "number" && (
                <span
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                    active
                      ? "bg-emerald-700/10 text-emerald-800"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {item.badge}
                </span>
              )}

              {item.statusDot && (
                <span
                  title={
                    item.statusDot === "stale"
                      ? "Workspace changed since last calculation"
                      : "Analysis ready"
                  }
                  className={cn(
                    "h-2 w-2 rounded-full",
                    item.statusDot === "stale"
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  )}
                />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/dashboard";
  const hydrated = useIsHydrated();
  const { workspace, calculation, isStale } = useWorkspaceCalculationState();
  const savedReports = useSavedReportsStore();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openDrawer = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setDrawerOpen(false);
  };

  const navItems: NavItem[] = [
    {
      href: "/dashboard",
      label: "Overview",
      matchPrefixes: ["/dashboard"],
      icon: LayoutDashboard,
    },
    {
      href: "/workloads",
      label: "Workloads",
      matchPrefixes: ["/workloads"],
      icon: Layers,
      badge: hydrated ? workspace.workloads.length : undefined,
    },
    {
      href: "/analysis",
      label: "Cost Analysis",
      matchPrefixes: ["/analysis"],
      icon: BarChart3,
      statusDot:
        hydrated && calculation.snapshot !== null
          ? isStale
            ? "stale"
            : "ready"
          : undefined,
    },
    {
      href: "/reports",
      label: "Reports",
      matchPrefixes: ["/reports"],
      icon: FileSpreadsheet,
      badge: hydrated && savedReports.reports.length > 0 ? savedReports.reports.length : undefined,
    },
  ];

  const currentContext =
    PAGE_LABELS.find((entry) => pathname.startsWith(entry.prefix)) ??
    PAGE_LABELS[PAGE_LABELS.length - 1]!;

  return (
    <div className="flex min-h-dvh flex-1 bg-background text-foreground">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        Skip to main content
      </a>

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-sidebar">
        <div className="sticky top-0 flex h-dvh flex-col justify-between px-4 py-5">
          <div className="space-y-6">
            <div className="px-1">
              <SpendLensLogo href="/" />
            </div>

            <div className="space-y-2">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Workspace
              </p>
              <nav aria-label="Workspace">
                <WorkspaceNavList navItems={navItems} pathname={pathname} />
              </nav>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <Button asChild className="min-h-10 w-full justify-start gap-2 bg-slate-900 text-white hover:bg-slate-800">
              <Link href="/workloads/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Workload
              </Link>
            </Button>

            <div className="rounded-lg border border-border bg-background/80 p-3 text-xs">
              <p className="font-medium text-foreground">Deterministic Engine</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                Pricing pinned to{" "}
                <span className="font-mono text-foreground">
                  {hydrated ? workspace.options.calculationDate : "2026-12-13"}
                </span>
              </p>
              <Link
                href="/"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Product overview
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Context Bar */}
        <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open workspace menu"
                aria-controls="mobile-nav-drawer"
                aria-expanded={drawerOpen}
                onClick={openDrawer}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="lg:hidden">
                <SpendLensLogo href="/" compact />
              </div>

              <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
                <span className="font-semibold text-foreground">
                  {currentContext.title}
                </span>
                <span aria-hidden="true" className="text-border">
                  /
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {currentContext.description}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {hydrated && isStale && (
                <Link
                  href="/analysis"
                  className="hidden items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-500/15 sm:inline-flex"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  Recalculation recommended
                </Link>
              )}

              {pathname !== "/workloads/new" && (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="hidden sm:inline-flex gap-1.5"
                >
                  <Link href="/workloads/new">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New Workload
                  </Link>
                </Button>
              )}

              {pathname !== "/analysis" && (
                <Button
                  asChild
                  size="sm"
                  className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  <Link href="/analysis">
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Cost Analysis</span>
                    <span className="sm:hidden">Analysis</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </header>

        {/* Native Top-Layer Mobile Navigation Drawer */}
        <dialog
          ref={dialogRef}
          id="mobile-nav-drawer"
          aria-label="Workspace navigation drawer"
          onClose={() => setDrawerOpen(false)}
          onCancel={() => setDrawerOpen(false)}
          onPointerDown={(e) => {
            const dialog = dialogRef.current;
            if (!dialog) return;
            const rect = dialog.getBoundingClientRect();
            const isOutside =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom;
            pressedOutsideRef.current = isOutside;
          }}
          onPointerUp={(e) => {
            const dialog = dialogRef.current;
            if (!dialog) return;
            const rect = dialog.getBoundingClientRect();
            const isOutside =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom;
            if (pressedOutsideRef.current && isOutside) {
              closeDrawer();
            }
            pressedOutsideRef.current = false;
          }}
          className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(19rem,84dvw)] max-w-none border-r border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-slate-950/40"
        >
          <div className="flex h-full flex-col justify-between p-4">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <SpendLensLogo href="/" />
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close workspace menu"
                  autoFocus
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Mobile workspace">
                <WorkspaceNavList
                  navItems={navItems}
                  pathname={pathname}
                  onNavigate={closeDrawer}
                />
              </nav>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <Button
                asChild
                className="min-h-10 w-full justify-start gap-2 bg-slate-900 text-white hover:bg-slate-800"
              >
                <Link href="/workloads/new" onClick={closeDrawer}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Workload
                </Link>
              </Button>
              <Link
                href="/"
                onClick={closeDrawer}
                className="flex min-h-9 items-center justify-between rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <span>Back to Landing Page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </dialog>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
