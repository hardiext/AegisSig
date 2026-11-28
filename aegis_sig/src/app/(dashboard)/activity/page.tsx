"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileSearch,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ScanSearch,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import { useActivityFeed } from "@/features/activity-ui/hooks/useActivityFeed";
import type { ActivityFilterTab } from "@/features/activity-ui/types/activity-ui.types";

const riskBadgeStyle: Record<RiskLevel, string> = {
  critical: "bg-danger-muted text-danger",
  high: "bg-warning-muted text-warning",
  medium: "bg-info-muted text-info",
  low: "bg-success-muted text-success",
};

function shorten(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function getExplorerUrl(signature: string, network: SolanaNetwork): string {
  const cluster = network === "mainnet-beta" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${cluster}`;
}

export default function ActivityPage() {
  const activity = useActivityFeed("devnet");

  const filteredScans = useMemo(() => {
    const scans = activity.data?.scans ?? [];
    const q = activity.search.trim().toLowerCase();

    return scans.filter((scan) => {
      if (
        activity.riskFilter !== "all" &&
        scan.riskLevel !== activity.riskFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        scan.walletAddress.toLowerCase().includes(q) ||
        scan.id.toLowerCase().includes(q) ||
        (scan.primarySignature?.toLowerCase().includes(q) ?? false) ||
        (scan.source?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [activity.data?.scans, activity.riskFilter, activity.search]);

  const filteredVaultTxs = useMemo(() => {
    const txs = activity.data?.vaultTransactions ?? [];
    const q = activity.search.trim().toLowerCase();
    if (!q) return txs;
    return txs.filter(
      (tx) =>
        tx.signature.toLowerCase().includes(q) ||
        tx.status.toLowerCase().includes(q) ||
        (tx.memo?.toLowerCase().includes(q) ?? false),
    );
  }, [activity.data?.vaultTransactions, activity.search]);

  const showScans =
    activity.activeTab === "all" || activity.activeTab === "scans";
  const showVault =
    activity.activeTab === "all" || activity.activeTab === "vault";

  const totalVisible =
    (showScans ? filteredScans.length : 0) +
    (showVault ? filteredVaultTxs.length : 0);

  return (
    <div className="w-full min-w-0 space-y-8 overflow-x-clip">
      {/* Header */}
      <section className="border-b border-border pb-7">
        <p className="eyebrow">AUDIT TRAIL / EVENT HISTORY</p>

        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h1 className="editorial-title text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Activity{" "}
              <span className="text-foreground-muted">history.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground-secondary">
              Live audit trail of persisted wallet scans, risk assessments, and
              on-chain Guardrail Vault transactions.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="inline-flex items-center gap-2 text-xs text-foreground-muted">
              <span
                className={`h-2 w-2 rounded-full ${
                  activity.data?.dataSource === "live"
                    ? "bg-success"
                    : "bg-warning"
                }`}
              />
              {activity.data?.dataSource === "live"
                ? "LIVE DATA"
                : "CHECKING SOURCE"}
            </span>

            <button
              type="button"
              disabled={activity.isLoading}
              onClick={() => void activity.loadFeed()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={activity.isLoading ? "animate-spin" : ""}
              />
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* Filters & Vault Address Input */}
      <section className="space-y-4 rounded-lg border border-border bg-surface p-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
          <div className="relative min-w-0">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
            />
            <input
              value={activity.search}
              onChange={(e) => activity.setSearch(e.target.value)}
              placeholder="Filter by wallet address, scan UUID, or signature..."
              className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 font-mono text-xs text-foreground outline-none placeholder:text-foreground-faint focus:border-foreground"
            />
          </div>

          <div className="flex min-w-0 gap-2">
            <input
              value={activity.vaultAddress}
              onChange={(e) => activity.setVaultAddress(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void activity.loadFeed();
                }
              }}
              placeholder="Optional Vault PDA to load on-chain Vault txs..."
              className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none placeholder:text-foreground-faint focus:border-foreground"
            />
            <button
              type="button"
              onClick={() => void activity.loadFeed()}
              className="h-10 shrink-0 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong"
            >
              Load Vault
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Network"
              value={activity.network}
              onChange={(e) =>
                activity.setNetwork(e.target.value as SolanaNetwork)
              }
              className="h-10 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="devnet">devnet</option>
              <option value="mainnet-beta">mainnet-beta</option>
            </select>

            <select
              aria-label="Risk filter"
              value={activity.riskFilter}
              onChange={(e) =>
                activity.setRiskFilter(e.target.value as "all" | RiskLevel)
              }
              className="h-10 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="all">All Risk</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: "All Activity" },
                { id: "scans", label: "Scans & Assessments" },
                { id: "vault", label: "Vault Transactions" },
              ] as Array<{ id: ActivityFilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => activity.setActiveTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activity.activeTab === tab.id
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "bg-background-elevated text-foreground-secondary hover:bg-surface-hover"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="font-mono text-[11px] text-foreground-muted">
            Showing {totalVisible} records
          </span>
        </div>

        {activity.data?.vaultError && (
          <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-muted/30 p-3 text-xs text-warning">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>Vault RPC notice: {activity.data.vaultError}</span>
          </div>
        )}
      </section>

      {/* Error State */}
      {activity.error && (
        <section className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-muted/30 p-4 text-xs text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Unable to load activity feed</p>
            <p className="mt-1">{activity.error}</p>
          </div>
        </section>
      )}

      {/* Loading State */}
      {activity.isLoading && (
        <section className="rounded-lg border border-border bg-surface p-10 text-center">
          <LoaderCircle
            size={28}
            className="mx-auto animate-spin text-foreground"
          />
          <p className="mt-4 text-sm font-medium text-foreground">
            Loading audit trail
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Fetching persisted risk assessments and on-chain Vault activity...
          </p>
        </section>
      )}

      {/* Empty State */}
      {!activity.isLoading && !activity.error && totalVisible === 0 && (
        <section className="rounded-lg border border-dashed border-border px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background-elevated text-foreground-muted">
            <Activity size={20} />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">
            No activity records found
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-foreground-muted">
            Run a scan in the Transaction Scanner or enter a Vault PDA address
            above to inspect on-chain execution history.
          </p>
        </section>
      )}

      {/* Scans & Assessments Table */}
      {!activity.isLoading && showScans && filteredScans.length > 0 && (
        <section className="rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div className="flex items-center gap-2">
              <ScanSearch size={16} className="text-foreground-muted" />
              <h2 className="text-sm font-semibold text-foreground">
                Wallet Scans &amp; Risk Assessments ({filteredScans.length})
              </h2>
            </div>
            <span className="font-mono text-[10px] text-foreground-muted">
              CLICK ROW FOR FULL ASSESSMENT
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider text-foreground-faint">
                  <th className="px-5 py-3 font-medium">Wallet / Scan ID</th>
                  <th className="px-4 py-3 font-medium">Risk Score</th>
                  <th className="px-4 py-3 font-medium">Findings</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Signature</th>
                  <th className="px-5 py-3 text-right font-medium">
                    Timestamp
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredScans.map((scan) => (
                  <tr
                    key={scan.id}
                    onClick={() => void activity.openScanDetail(scan)}
                    className="cursor-pointer border-b border-border-subtle transition-colors last:border-0 hover:bg-surface-hover"
                  >
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs font-medium text-foreground">
                        {shorten(scan.walletAddress, 8, 6)}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-foreground-muted">
                        {shorten(scan.id, 8, 4)}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {scan.riskScore}/100
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeStyle[scan.riskLevel]}`}
                        >
                          {scan.riskLevel}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-foreground-secondary">
                      {scan.findingCount}
                    </td>
                    <td className="px-4 py-4">
                      <span className="inline-flex items-center gap-1 rounded bg-success-muted px-2 py-0.5 font-mono text-[10px] uppercase text-success">
                        <CheckCircle2 size={11} />
                        {scan.status}
                      </span>
                    </td>
                    <td
                      className="px-4 py-4 font-mono text-xs text-foreground-secondary"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {scan.primarySignature ? (
                        <a
                          href={getExplorerUrl(
                            scan.primarySignature,
                            scan.network,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-foreground"
                        >
                          {shorten(scan.primarySignature)}
                          <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="text-foreground-faint">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-[11px] text-foreground-muted">
                      {new Date(scan.analyzedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Vault Transactions Table */}
      {!activity.isLoading && showVault && filteredVaultTxs.length > 0 && (
        <section className="rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div className="flex items-center gap-2">
              <LockKeyhole size={16} className="text-foreground-muted" />
              <h2 className="text-sm font-semibold text-foreground">
                On-Chain Vault Transactions ({filteredVaultTxs.length})
              </h2>
            </div>
            <span className="font-mono text-[10px] text-foreground-muted">
              VAULT: {shorten(activity.vaultAddress)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider text-foreground-faint">
                  <th className="px-5 py-3 font-medium">Signature</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Slot</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-5 py-3 text-right font-medium">Explorer</th>
                </tr>
              </thead>
              <tbody>
                {filteredVaultTxs.map((tx) => (
                  <tr
                    key={tx.signature}
                    onClick={() => activity.openVaultTxDetail(tx)}
                    className="cursor-pointer border-b border-border-subtle transition-colors last:border-0 hover:bg-surface-hover"
                  >
                    <td className="px-5 py-4 font-mono text-xs text-foreground">
                      {shorten(tx.signature, 10, 8)}
                    </td>
                    <td className="px-4 py-4">
                      {tx.status === "confirmed" ? (
                        <span className="inline-flex items-center gap-1 rounded bg-success-muted px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-success">
                          <CheckCircle2 size={11} />
                          CONFIRMED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-danger-muted px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-danger">
                          <XCircle size={11} />
                          FAILED
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-foreground-secondary">
                      {tx.slot.toLocaleString()}
                    </td>
                    <td className="px-4 py-4 font-mono text-[11px] text-foreground-muted">
                      {tx.blockTime
                        ? new Date(tx.blockTime).toLocaleString()
                        : "Pending"}
                    </td>
                    <td
                      className="px-5 py-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <a
                        href={getExplorerUrl(tx.signature, activity.network)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs text-foreground-secondary hover:text-foreground"
                      >
                        Explorer
                        <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Detail Drawer */}
      {activity.selectedDetail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="flex h-full w-full max-w-lg flex-col border-l border-border bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <FileSearch size={17} className="text-foreground-muted" />
                <h3 className="text-sm font-semibold text-foreground">
                  {activity.selectedDetail.kind === "scan"
                    ? "Risk Assessment Details"
                    : "Vault Transaction Details"}
                </h3>
              </div>

              <button
                type="button"
                onClick={activity.closeDetail}
                aria-label="Close detail drawer"
                className="rounded p-1.5 text-foreground-muted hover:bg-surface-hover hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {activity.selectedDetail.kind === "scan" ? (
                <>
                  <div className="rounded-md border border-border bg-surface p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-foreground-muted">
                        RISK SCORE
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeStyle[activity.selectedDetail.summary.riskLevel]}`}
                      >
                        {activity.selectedDetail.summary.riskLevel}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-3xl font-semibold text-foreground">
                      {activity.selectedDetail.summary.riskScore} / 100
                    </p>
                    <p className="mt-2 break-all font-mono text-xs text-foreground-secondary">
                      Wallet: {activity.selectedDetail.summary.walletAddress}
                    </p>
                    <p className="mt-1 break-all font-mono text-[10px] text-foreground-muted">
                      Scan ID: {activity.selectedDetail.summary.id}
                    </p>
                    <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-foreground-muted">
                      <Clock3 size={11} />
                      {new Date(
                        activity.selectedDetail.summary.analyzedAt,
                      ).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/scanner?id=${encodeURIComponent(activity.selectedDetail.summary.id)}`}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-strong"
                    >
                      <ShieldCheck size={13} />
                      Open in Scanner
                    </Link>
                    <Link
                      href={`/intelligence?id=${encodeURIComponent(activity.selectedDetail.summary.id)}&network=${activity.selectedDetail.summary.network}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-hover"
                    >
                      <ShieldAlert size={13} />
                      View 2-Hop Graph
                    </Link>
                  </div>

                  {activity.isLoadingDetail && (
                    <div className="flex items-center gap-2 py-6 text-xs text-foreground-muted">
                      <LoaderCircle size={15} className="animate-spin" />
                      Loading full findings from /api/scanner/[id]...
                    </div>
                  )}

                  {activity.detailError && (
                    <div className="rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                      {activity.detailError}
                    </div>
                  )}

                  {activity.selectedDetail.full && (
                    <div className="space-y-3">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-foreground-muted">
                        FINDINGS ({activity.selectedDetail.full.findings.length}
                        )
                      </p>

                      {activity.selectedDetail.full.findings.length === 0 ? (
                        <p className="rounded border border-border bg-surface p-4 text-xs text-foreground-muted">
                          No findings recorded for this assessment.
                        </p>
                      ) : (
                        activity.selectedDetail.full.findings.map((finding) => (
                          <div
                            key={finding.id}
                            className="rounded-md border border-border bg-surface p-4"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-foreground">
                                {finding.type.replace(/_/g, " ").toUpperCase()}
                              </span>
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeStyle[finding.severity]}`}
                              >
                                {finding.severity}
                              </span>
                            </div>
                            <p className="mt-2 text-xs leading-5 text-foreground-secondary">
                              {finding.description}
                            </p>
                            <p className="mt-2 font-mono text-[10px] text-foreground-muted">
                              Confidence: {finding.confidence}% · Source:{" "}
                              {finding.source}
                            </p>
                            {finding.signature && (
                              <a
                                href={getExplorerUrl(
                                  finding.signature,
                                  activity.selectedDetail?.kind === "scan"
                                    ? activity.selectedDetail.summary.network
                                    : activity.network,
                                )}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] text-foreground hover:underline"
                              >
                                Sig: {shorten(finding.signature)}
                                <ExternalLink size={10} />
                              </a>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-md border border-border bg-surface p-4 space-y-2">
                    <p className="font-mono text-[10px] text-foreground-muted">
                      TRANSACTION SIGNATURE
                    </p>
                    <p className="break-all font-mono text-xs text-foreground">
                      {activity.selectedDetail.tx.signature}
                    </p>
                    <p className="font-mono text-xs text-foreground-secondary">
                      Status: {activity.selectedDetail.tx.status.toUpperCase()}
                    </p>
                    <p className="font-mono text-xs text-foreground-secondary">
                      Slot: {activity.selectedDetail.tx.slot.toLocaleString()}
                    </p>
                    <p className="font-mono text-xs text-foreground-secondary">
                      Timestamp:{" "}
                      {activity.selectedDetail.tx.blockTime
                        ? new Date(
                            activity.selectedDetail.tx.blockTime,
                          ).toLocaleString()
                        : "Pending"}
                    </p>
                    {activity.selectedDetail.tx.error && (
                      <p className="break-all font-mono text-xs text-danger">
                        Error: {activity.selectedDetail.tx.error}
                      </p>
                    )}
                  </div>

                  <a
                    href={getExplorerUrl(
                      activity.selectedDetail.tx.signature,
                      activity.network,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-strong"
                  >
                    View on Solana Explorer
                    <ExternalLink size={13} />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
