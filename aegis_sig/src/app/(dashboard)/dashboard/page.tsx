"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock3,
  LoaderCircle,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import { useDashboardStats } from "@/features/dashboard-ui/hooks/useDashboardStats";
import {
  ScanActivityChart,
  type EnrichedDailyBucket,
} from "@/features/dashboard-ui/components/ScanActivityChart";

const riskBadgeStyles: Record<RiskLevel, string> = {
  critical: "bg-danger-muted text-danger",
  high: "bg-warning-muted text-warning",
  medium: "bg-info-muted text-info",
  low: "bg-success-muted text-success",
};

const riskBarColors: Record<RiskLevel, string> = {
  critical: "bg-danger",
  high: "bg-warning",
  medium: "bg-info",
  low: "bg-success",
};

function shorten(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export default function DashboardPage() {
  const dash = useDashboardStats("devnet");
  const summary = dash.summary;
  const [pinnedDay, setPinnedDay] = useState<EnrichedDailyBucket | null>(null);

  const visibleRecentActivity = useMemo(() => {
    const items = summary?.recentActivity ?? [];
    if (!pinnedDay) return items;
    return items.filter(
      (item) => item.analyzedAt.slice(0, 10) === pinnedDay.dateKey,
    );
  }, [pinnedDay, summary?.recentActivity]);

  const totalDist = summary
    ? summary.riskDistribution.critical +
      summary.riskDistribution.high +
      summary.riskDistribution.medium +
      summary.riskDistribution.low
    : 0;

  return (
    <div className="w-full min-w-0 space-y-10 overflow-x-clip">
      {/* Page introduction */}
      <section className="flex min-w-0 flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">SECURITY OVERVIEW / 01</p>

          <h1 className="editorial-title mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Your security,{" "}
            <span className="text-foreground-muted">at a glance.</span>
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-6 text-foreground-secondary">
            Live telemetry of analyzed Solana wallets, risk assessments, threat
            level distributions, and recent security events.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <select
            aria-label="Solana network"
            value={dash.network}
            onChange={(e) => {
              setPinnedDay(null);
              dash.setNetwork(e.target.value as SolanaNetwork);
            }}
            className="h-9 rounded-md border border-border bg-surface px-2.5 font-mono text-xs text-foreground outline-none"
          >
            <option value="devnet">devnet</option>
            <option value="mainnet-beta">mainnet-beta</option>
          </select>

          <button
            type="button"
            disabled={dash.isLoading}
            onClick={() => void dash.refresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={dash.isLoading ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <div className="flex items-center gap-2 text-xs text-foreground-muted">
            <span
              className={`h-2 w-2 rounded-full ${
                summary?.dataSource === "live" ? "bg-success" : "bg-warning"
              }`}
            />
            {summary?.dataSource === "live" ? "LIVE BACKEND" : "CONNECTING"}
          </div>
        </div>
      </section>

      {/* Error state */}
      {dash.error && (
        <section className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-muted/30 p-4 text-xs text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Failed to load dashboard telemetry</p>
            <p className="mt-1">{dash.error}</p>
          </div>
        </section>
      )}

      {/* Loading state */}
      {dash.isLoading && !summary && (
        <section className="rounded-lg border border-border bg-surface p-10 text-center">
          <LoaderCircle
            size={28}
            className="mx-auto animate-spin text-foreground"
          />
          <p className="mt-4 text-sm font-medium text-foreground">
            Loading live security metrics
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Aggregating wallet scans and risk assessments...
          </p>
        </section>
      )}

      {summary && (
        <>
          {/* Metrics */}
          <section className="min-w-0">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                Security performance
              </h2>
              <span className="shrink-0 font-mono text-[10px] tracking-wider text-foreground-muted">
                {summary.network.toUpperCase()} · LIVE DATABASE
              </span>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-7 sm:grid-cols-2 xl:grid-cols-4 xl:gap-6">
              <div className="min-w-0 border-t-2 border-foreground pt-4">
                <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-foreground-muted">
                  TOTAL RISK ASSESSMENTS
                </p>
                <p className="mt-4 font-mono text-3xl font-medium tracking-tight text-foreground">
                  {summary.totalAssessments.toLocaleString()}
                </p>
                <p className="mt-2 text-xs text-foreground-muted">
                  Persisted wallet &amp; transaction scans
                </p>
              </div>

              <div className="min-w-0 border-t border-border pt-4">
                <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-foreground-muted">
                  WALLETS ANALYZED
                </p>
                <p className="mt-4 font-mono text-3xl font-medium tracking-tight text-foreground">
                  {summary.uniqueWalletsAnalyzed.toLocaleString()}
                </p>
                <p className="mt-2 text-xs text-foreground-muted">
                  Distinct Solana addresses inspected
                </p>
              </div>

              <div className="min-w-0 border-t border-border pt-4">
                <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-foreground-muted">
                  HIGH / CRITICAL THREATS
                </p>
                <p className="mt-4 font-mono text-3xl font-medium tracking-tight text-danger">
                  {summary.threatsDetected.toLocaleString()}
                </p>
                <p className="mt-2 text-xs text-foreground-muted">
                  Assessments flagged High or Critical
                </p>
              </div>

              <div className="min-w-0 border-t border-border pt-4">
                <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-foreground-muted">
                  AVERAGE RISK SCORE
                </p>
                <p className="mt-4 font-mono text-3xl font-medium tracking-tight text-foreground">
                  {summary.averageRiskScore}
                  <span className="ml-1 text-sm font-normal text-foreground-muted">
                    / 100
                  </span>
                </p>
                <p className="mt-2 text-xs text-foreground-muted">
                  Mean score across recorded scans
                </p>
              </div>
            </div>
          </section>

          {/* 7-Day Activity Chart + Risk Distribution */}
          <section className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            {/* 7-day trend */}
            <ScanActivityChart
              dailyTrend={summary.dailyTrend}
              pinnedDateKey={pinnedDay?.dateKey ?? null}
              onTogglePinDay={setPinnedDay}
            />

            {/* Risk Level Distribution */}
            <div className="min-w-0 rounded-lg border border-border bg-surface p-5">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Risk Level Distribution
                  </p>
                  <p className="mt-1 text-xs text-foreground-muted">
                    Breakdown across {totalDist} assessments
                  </p>
                </div>
                <ShieldAlert size={17} className="text-foreground-muted" />
              </div>

              <div className="mt-5 space-y-4">
                {(["critical", "high", "medium", "low"] as RiskLevel[]).map(
                  (level) => {
                    const count = summary.riskDistribution[level] ?? 0;
                    const pct =
                      totalDist > 0 ? Math.round((count / totalDist) * 100) : 0;

                    return (
                      <div key={level}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono uppercase text-foreground-secondary">
                            {level}
                          </span>
                          <span className="font-mono tabular-nums text-foreground">
                            {count}{" "}
                            <span className="text-foreground-muted">
                              ({pct}%)
                            </span>
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-border">
                          <div
                            className={`h-full rounded-full transition-all duration-150 ${riskBarColors[level]}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          </section>

          {/* Recent Activity & Quick Actions */}
          <section className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0 rounded-lg border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Clock3 size={16} className="text-foreground-muted" />
                  <h2 className="text-sm font-semibold text-foreground">
                    Recent Activity
                  </h2>
                  {pinnedDay && (
                    <span className="rounded bg-[#191D19] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#F4F3ED]">
                      {pinnedDay.label} &middot; {pinnedDay.dateDisplay}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {pinnedDay && (
                    <button
                      type="button"
                      onClick={() => setPinnedDay(null)}
                      className="inline-flex items-center gap-1 rounded border border-[#191D19] bg-[#F4F3ED] px-2 py-1 font-mono text-[10px] font-medium text-[#191D19] transition-colors duration-150 hover:bg-[#FFFFFF]"
                    >
                      <X size={11} />
                      Clear Day Filter
                    </button>
                  )}
                  <Link
                    href="/activity"
                    className="inline-flex items-center gap-1 text-xs font-medium text-foreground-secondary hover:text-foreground"
                  >
                    {pinnedDay ? "View in Activity Log" : "View all"}
                    <ArrowRight size={13} />
                  </Link>
                </div>
              </div>

              {visibleRecentActivity.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <ScanSearch
                    size={22}
                    className="mx-auto text-foreground-muted"
                  />
                  <p className="mt-3 text-sm font-medium text-foreground">
                    {pinnedDay
                      ? `No recent scans shown for ${pinnedDay.label} · ${pinnedDay.dateDisplay}`
                      : "No scans recorded yet"}
                  </p>
                  <p className="mt-1 text-xs text-foreground-muted">
                    {pinnedDay
                      ? "Clear the day filter or open the full Activity Log to inspect older assessments."
                      : "Run your first wallet or transaction scan in the Scanner."}
                  </p>
                  {pinnedDay && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPinnedDay(null)}
                        className="rounded border border-[#191D19] bg-[#FFFFFF] px-3 py-1.5 font-mono text-[11px] font-medium text-[#191D19] hover:bg-[#F4F3ED]"
                      >
                        Clear Day Filter
                      </button>
                      <Link
                        href="/activity"
                        className="inline-flex items-center gap-1 rounded bg-[#191D19] px-3 py-1.5 font-mono text-[11px] font-medium text-[#F4F3ED]"
                      >
                        View in Activity Log &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {visibleRecentActivity.map((item) => (
                    <Link
                      key={item.id}
                      href={`/scanner?id=${encodeURIComponent(item.id)}`}
                      className="flex items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-hover"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-medium text-foreground">
                          {shorten(item.walletAddress, 8, 6)}
                        </p>
                        <p className="mt-1 font-mono text-[10px] tabular-nums text-foreground-muted">
                          {new Date(item.analyzedAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                          {item.riskScore}/100
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeStyles[item.riskLevel]}`}
                        >
                          {item.riskLevel}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Launch */}
            <div className="space-y-4 rounded-lg border border-border bg-background-elevated p-5">
              <p className="eyebrow">QUICK ACTIONS</p>
              <h2 className="text-base font-semibold text-foreground">
                Security Modules
              </h2>

              <div className="space-y-2.5 pt-2">
                <Link
                  href="/scanner"
                  className="flex items-center justify-between rounded-md border border-border bg-surface p-3.5 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex items-center gap-3">
                    <ScanSearch size={16} className="text-foreground" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        Transaction Scanner
                      </p>
                      <p className="text-[11px] text-foreground-muted">
                        Pre-sign simulation &amp; 5-factor scoring
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={14} className="text-foreground-muted" />
                </Link>

                <Link
                  href="/intelligence"
                  className="flex items-center justify-between rounded-md border border-border bg-surface p-3.5 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex items-center gap-3">
                    <ShieldAlert size={16} className="text-foreground" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        2-Hop Funding Graph
                      </p>
                      <p className="text-[11px] text-foreground-muted">
                        Inspect direct/indirect clusters
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={14} className="text-foreground-muted" />
                </Link>

                <Link
                  href="/vault"
                  className="flex items-center justify-between rounded-md border border-border bg-surface p-3.5 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex items-center gap-3">
                    <Wallet size={16} className="text-foreground" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        Guardrail Vault
                      </p>
                      <p className="text-[11px] text-foreground-muted">
                        Manage custody SOL &amp; risk limits
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={14} className="text-foreground-muted" />
                </Link>

                <div className="flex items-center gap-2 pt-2 text-[11px] text-foreground-muted">
                  <ShieldCheck size={14} className="text-success" />
                  <span>All modules connected to live backend &amp; Solana RPC</span>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
