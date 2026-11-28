
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Blocks,
  ChevronDown,
  Fingerprint,
  LayoutDashboard,
  ScanSearch,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/atoms/StatusDot";

interface AppSidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

const navigation = [
  {
    label: "OVERVIEW",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        label: "Transaction scanner",
        href: "/scanner",
        icon: ScanSearch,
      },
    ],
  },
  {
    label: "INTELLIGENCE",
    items: [
      {
        label: "Threat intelligence",
        href: "/intelligence",
        icon: Fingerprint,
      },
      {
        label: "Guardrail vault",
        href: "/vault",
        icon: ShieldCheck,
      },
      {
        label: "Event history",
        href: "/activity",
        icon: Activity,
      },
    ],
  },
];

export function AppSidebar({
  mobileOpen = false,
  onClose,
}: AppSidebarProps) {
  const pathname = usePathname();

  const sidebarContent = (
    <div className="flex h-full flex-col bg-background">
      {/* Brand */}
      <div className="flex h-[72px] items-center justify-between border-b border-border-subtle px-5">
        <Link
          href="/dashboard"
          onClick={onClose}
          className="group flex items-center gap-3"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#191D19] text-primary">
            <ShieldCheck size={18} strokeWidth={1.8} />
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[15px] font-bold tracking-[-0.055em] text-foreground">
              AEGISSIG
            </span>
            <span className="font-data text-[9px] tracking-[0.12em] text-foreground-muted">
              SECURITY CONSOLE
            </span>
          </div>
        </Link>

        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-2 text-foreground-muted transition-colors hover:bg-surface-active lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      {/* Workspace selector */}
      <div className="px-4 pb-5 pt-5">
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-md border border-border-subtle bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-hover"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded bg-[#EEF0E8] text-foreground">
              <Blocks size={14} />
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-foreground">
                Personal workspace
              </span>
              <span className="text-[10px] text-foreground-muted">
                Solana environment
              </span>
            </div>
          </div>

          <ChevronDown size={14} className="text-foreground-muted" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-7 overflow-y-auto px-3">
        {navigation.map((group) => (
          <div key={group.label}>
            <p className="mb-2 px-3 text-[9px] font-bold tracking-[0.13em] text-foreground-faint">
              {group.label}
            </p>

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex h-10 items-center gap-3 rounded-md px-3",
                      "text-[12px] font-medium transition-colors",
                      active
                        ? "bg-primary-muted text-foreground"
                        : "text-foreground-secondary hover:bg-surface-active hover:text-foreground"
                    )}
                  >
                    {active && (
                      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r bg-[#9AB944]" />
                    )}

                    <Icon
                      size={16}
                      strokeWidth={active ? 2 : 1.7}
                      className={cn(
                        active
                          ? "text-foreground"
                          : "text-foreground-muted group-hover:text-foreground"
                      )}
                    />

                    <span>{item.label}</span>

                    {active && (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#91AA43]" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Environment */}
      <div className="border-t border-border-subtle p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="eyebrow">ENVIRONMENT</span>
          <StatusDot status="online" />
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#9AB944]" />
            <span className="text-xs font-medium text-foreground">
              Solana Devnet
            </span>
          </div>

          <span className="font-data text-[9px] text-foreground-muted">
            PREVIEW
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3">
          <span className="text-[10px] text-foreground-muted">
            AegisSig Console
          </span>
          <span className="font-data text-[9px] text-foreground-faint">
            v0.1.0
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r border-border bg-background lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "fixed inset-0 z-[100] lg:hidden",
          mobileOpen ? "visible" : "invisible pointer-events-none"
        )}
        aria-hidden={!mobileOpen}
      >
        {/* Overlay */}
        <button
          type="button"
          aria-label="Close navigation overlay"
          onClick={onClose}
          tabIndex={mobileOpen ? 0 : -1}
          className={cn(
            "absolute inset-0 bg-[#191D19]/40 transition-opacity duration-200",
            mobileOpen ? "opacity-100" : "opacity-0"
          )}
        />

        {/* Drawer */}
        <aside
          className={cn(
            "absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-border bg-background shadow-xl",
            "transition-transform duration-200 ease-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {sidebarContent}
        </aside>
      </div>
    </>
  );
}
