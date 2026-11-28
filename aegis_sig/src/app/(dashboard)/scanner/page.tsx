"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  FileSignature,
  Fingerprint,
  Info,
  LoaderCircle,
  Network,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { RiskLevel, SolanaNetwork } from "@/types/common.types";
import { useScanner } from "@/features/scanner/hooks/useScanner";
import { DiagnosticsBar } from "@/features/scanner/components/DiagnosticsBar";
import { FactorBreakdownCard } from "@/features/scanner/components/FactorBreakdownCard";
import { FindingsList } from "@/features/scanner/components/FindingsList";
import { TransactionFlowPanel } from "@/features/scanner/components/TransactionFlowPanel";

type ScanTab = "wallet" | "transaction";

const sampleAddress = "4ctAq8ee8qXHd8wx2K7gwZw43Jnm3eFbptcotWb4WiA3";

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function RiskScore({
  score,
  level,
}: {
  score: number;
  level: RiskLevel;
}) {
  const color = {
    low: "text-success",
    medium: "text-info",
    high: "text-warning",
    critical: "text-danger",
  }[level];

  const barColor = {
    low: "bg-success",
    medium: "bg-info",
    high: "bg-warning",
    critical: "bg-danger",
  }[level];

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] tracking-wider text-foreground-muted">
            OVERALL RISK SCORE
          </p>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`font-mono text-5xl font-medium ${color}`}>
              {score}
            </span>

            <span className="font-mono text-sm text-foreground-muted">
              / 100
            </span>
          </div>
        </div>

        <span className={`mb-2 font-mono text-xs font-medium ${color}`}>
          {formatLabel(level)} risk
        </span>
      </div>

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
        />
      </div>

      <div className="mt-2 flex justify-between font-mono text-[9px] text-foreground-muted">
        <span>LOW</span>
        <span>MODERATE</span>
        <span>HIGH</span>
        <span>CRITICAL</span>
      </div>
    </div>
  );
}

export default function ScannerPage() {
  const [activeTab, setActiveTab] = useState<ScanTab>("wallet");
  const [copied, setCopied] = useState(false);
  const [prefillTarget, setPrefillTarget] = useState<string | undefined>(
    undefined,
  );

  const scanner = useScanner("devnet");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const idParam = params.get("id");
    const tabParam = params.get("tab");

    if (tabParam === "transaction") {
      setActiveTab("transaction");
    }

    if (idParam) {
      scanner.setLookupId(idParam);
      void scanner.fetchAssessmentDetail(idParam);
    }
    // Run once on mount to support ?id=<uuid> or ?tab=transaction deep links
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = async (valueToCopy: string) => {
    try {
      await navigator.clipboard.writeText(valueToCopy);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      scanner.setError("Unable to copy address. Please copy it manually.");
    }
  };

  const loadSample = () => {
    scanner.reset();
    scanner.setAddress(sampleAddress);
  };

  const handleProceedToSigning = () => {
    if (scanner.assessment) {
      setPrefillTarget(scanner.assessment.walletAddress);
    } else if (scanner.address.trim()) {
      setPrefillTarget(scanner.address.trim());
    }
    setActiveTab("transaction");
  };

  const hasResult = Boolean(scanner.assessment);

  return (
    <div className="w-full min-w-0 space-y-10 overflow-x-clip">
      {/* Introduction */}
      <section className="border-b border-border pb-7">
        <p className="eyebrow">SECURITY TOOLS / 02</p>

        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h1 className="editorial-title text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Transaction{" "}
              <span className="text-foreground-muted">scanner.</span>
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-foreground-secondary">
              Inspect wallet activity, simulate transactions pre-sign, review
              5-factor risk breakdowns, and execute guarded transfers through the
              Anchor Vault.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs text-foreground-muted">
            <span className="h-2 w-2 rounded-full bg-success" />
            LIVE API
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="mt-6 flex gap-2 border-t border-border pt-2">
          <button
            type="button"
            onClick={() => setActiveTab("wallet")}
            className={`border-b-2 px-4 py-3 text-xs font-medium transition-colors ${
              activeTab === "wallet"
                ? "border-foreground text-foreground"
                : "border-transparent text-foreground-muted hover:text-foreground"
            }`}
          >
            Wallet address
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("transaction")}
            className={`border-b-2 px-4 py-3 text-xs font-medium transition-colors ${
              activeTab === "transaction"
                ? "border-foreground text-foreground"
                : "border-transparent text-foreground-muted hover:text-foreground"
            }`}
          >
            Transaction &amp; Guarded Vault
          </button>
        </div>
      </section>

      {activeTab === "transaction" ? (
        <TransactionFlowPanel
          initialTargetAddress={prefillTarget}
          initialNetwork={scanner.network}
        />
      ) : (
        <>
          {/* Wallet Scanner Input */}
          <section className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.7fr)]">
            <div className="min-w-0 rounded-lg border border-border bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    New security analysis
                  </p>
                  <p className="mt-1 text-xs text-foreground-muted">
                    Enter a Solana wallet address or load a persisted assessment
                    by UUID
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Solana network"
                    value={scanner.network}
                    onChange={(e) =>
                      scanner.setNetwork(e.target.value as SolanaNetwork)
                    }
                    className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-foreground"
                  >
                    <option value="devnet">devnet</option>
                    <option value="mainnet-beta">mainnet-beta</option>
                  </select>
                  <Search size={18} className="text-foreground-muted" />
                </div>
              </div>

              {/* Wallet Input */}
              <div className="mt-6">
                <label
                  htmlFor="scanner-address"
                  className="mb-2 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  WALLET ADDRESS
                </label>

                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <input
                      id="scanner-address"
                      value={scanner.address}
                      onChange={(event) => {
                        scanner.setAddress(event.target.value);
                        scanner.setError("");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !scanner.isAnalyzing) {
                          void scanner.analyzeWallet();
                        }
                      }}
                      placeholder="Paste Solana wallet address..."
                      disabled={scanner.isAnalyzing}
                      className="h-12 w-full min-w-0 rounded-md border border-border bg-background px-4 pr-10 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-foreground-faint focus:border-foreground disabled:opacity-60"
                    />

                    {scanner.address && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(scanner.address)}
                        aria-label="Copy address"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted transition-colors hover:text-foreground"
                      >
                        {copied ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void scanner.analyzeWallet()}
                    disabled={scanner.isAnalyzing}
                    className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {scanner.isAnalyzing ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin" />
                        Analyzing
                      </>
                    ) : (
                      <>
                        <Search size={15} />
                        Analyze
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Assessment ID Lookup (GET /api/scanner/[id]) */}
              <div className="mt-5 border-t border-border pt-5">
                <label
                  htmlFor="lookup-id"
                  className="mb-2 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  LOAD ASSESSMENT BY ID (GET /api/scanner/[id])
                </label>

                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <input
                    id="lookup-id"
                    value={scanner.lookupId}
                    onChange={(e) => {
                      scanner.setLookupId(e.target.value);
                      scanner.setError("");
                    }}
                    placeholder="Paste persisted scan UUID..."
                    disabled={scanner.isLoadingDetail}
                    className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none placeholder:text-foreground-faint focus:border-foreground disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={scanner.isLoadingDetail}
                    onClick={() =>
                      void scanner.fetchAssessmentDetail(scanner.lookupId)
                    }
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-background-elevated px-4 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
                  >
                    {scanner.isLoadingDetail ? (
                      <>
                        <LoaderCircle size={13} className="animate-spin" />
                        Loading...
                      </>
                    ) : (
                      "Load Details"
                    )}
                  </button>
                </div>
              </div>

              {scanner.error && (
                <div className="mt-4 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>{scanner.error}</span>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={loadSample}
                  disabled={scanner.isAnalyzing}
                  className="flex items-center gap-2 text-xs text-foreground-secondary transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <Activity size={13} />
                  Try sample address
                </button>

                <button
                  type="button"
                  onClick={scanner.reset}
                  className="flex items-center gap-2 text-xs text-foreground-muted transition-colors hover:text-foreground"
                >
                  <RotateCcw size={13} />
                  Reset scanner
                </button>
              </div>
            </div>

            {/* Scanner information */}
            <div className="flex min-w-0 flex-col justify-between rounded-lg border border-border bg-background-elevated p-5 sm:p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-muted text-foreground">
                  <ShieldCheck size={19} />
                </div>

                <p className="mt-5 text-sm font-semibold text-foreground">
                  What does AegisSig inspect?
                </p>

                <div className="mt-4 space-y-4">
                  <div className="flex items-start gap-3">
                    <Network
                      size={16}
                      className="mt-0.5 shrink-0 text-foreground-muted"
                    />
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Funding relationships (G)
                      </p>
                      <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                        Suspicious wallet connections across a 2-hop graph.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Fingerprint
                      size={16}
                      className="mt-0.5 shrink-0 text-foreground-muted"
                    />
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Token approvals (A)
                      </p>
                      <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                        Potentially dangerous spender permissions and
                        allowances.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <ShieldAlert
                      size={16}
                      className="mt-0.5 shrink-0 text-foreground-muted"
                    />
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        5-Factor Risk Engine (T, G, B, A, W)
                      </p>
                      <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                        Combined backend indicators with fail-closed Oracle
                        signing.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-start gap-2 border-t border-border pt-4">
                <Info
                  size={13}
                  className="mt-0.5 shrink-0 text-foreground-muted"
                />
                <p className="text-[10px] leading-5 text-foreground-muted">
                  Risk assessments are computed strictly on the backend.
                  Individual signal availability and providers are surfaced in
                  diagnostics.
                </p>
              </div>
            </div>
          </section>

          {/* Loading state */}
          {(scanner.isAnalyzing || scanner.isLoadingDetail) && (
            <section className="rounded-lg border border-border bg-surface p-8 text-center">
              <LoaderCircle
                size={28}
                className="mx-auto animate-spin text-foreground"
              />
              <p className="mt-4 text-sm font-medium text-foreground">
                {scanner.isLoadingDetail
                  ? "Loading assessment details"
                  : "Analyzing security signals"}
              </p>
              <p className="mt-2 text-xs text-foreground-muted">
                Processing wallet activity, threat intelligence, and funding
                graph indicators...
              </p>
              <div className="mx-auto mt-5 h-1 w-full max-w-xs overflow-hidden rounded-full bg-border">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
              </div>
            </section>
          )}

          {/* Analysis results */}
          {hasResult &&
            !scanner.isAnalyzing &&
            !scanner.isLoadingDetail &&
            scanner.assessment && (
              <section className="min-w-0 space-y-6">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="eyebrow">
                      ANALYSIS REPORT / {scanner.assessment.id}
                    </p>
                    <h2 className="mt-2 text-xl font-semibold text-foreground">
                      Scan results
                    </h2>
                    {scanner.statusMessage && (
                      <p className="mt-1 text-xs text-foreground-muted">
                        {scanner.statusMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-2 text-xs text-success">
                      <Check size={14} />
                      Analysis completed
                    </span>

                    <button
                      type="button"
                      onClick={handleProceedToSigning}
                      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong"
                    >
                      <FileSignature size={14} />
                      Proceed to Guarded Signing
                    </button>
                  </div>
                </div>

                {/* Diagnostics */}
                {scanner.diagnostics && (
                  <DiagnosticsBar diagnostics={scanner.diagnostics} />
                )}

                {/* Result summary */}
                <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <RiskScore
                      score={scanner.assessment.score}
                      level={scanner.assessment.level}
                    />

                    <div className="mt-6 border-t border-border pt-5">
                      <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                        ANALYZED TARGET
                      </p>

                      <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                        <p className="min-w-0 break-all font-mono text-xs text-foreground-secondary">
                          {scanner.assessment.walletAddress}
                        </p>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              scanner.assessment?.walletAddress ?? "",
                            )
                          }
                          className="shrink-0 text-foreground-muted hover:text-foreground"
                          aria-label="Copy target address"
                        >
                          {copied ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      </div>

                      <p className="mt-4 text-[10px] text-foreground-faint">
                        Wallet inspection · {scanner.assessment.network}
                      </p>
                    </div>
                  </div>

                  {/* Assessment metadata */}
                  <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-foreground">
                        Assessment details
                      </p>
                      <Activity size={17} className="text-foreground-muted" />
                    </div>

                    <div className="mt-6 space-y-5">
                      <div>
                        <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                          NETWORK
                        </p>
                        <p className="mt-2 text-sm font-medium text-foreground">
                          {scanner.assessment.network}
                        </p>
                      </div>

                      <div>
                        <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                          ASSESSMENT ID
                        </p>
                        <p className="mt-2 break-all font-mono text-xs text-foreground-secondary">
                          {scanner.assessment.id}
                        </p>
                      </div>

                      <div>
                        <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                          ANALYSIS TIME
                        </p>
                        <p className="mt-2 text-xs text-foreground-secondary">
                          {new Date(
                            scanner.assessment.analyzedAt,
                          ).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Factor Breakdown (T, G, B, A, W) */}
                {scanner.diagnostics?.factorBreakdown && (
                  <FactorBreakdownCard
                    factorBreakdown={scanner.diagnostics.factorBreakdown}
                  />
                )}

                {/* Findings */}
                <FindingsList findings={scanner.assessment.findings} />

                {/* Recommendation & Signing CTA */}
                <div
                  className={`flex flex-col justify-between gap-4 rounded-lg border p-5 sm:flex-row sm:items-center ${
                    scanner.assessment.level === "critical" ||
                    scanner.assessment.level === "high"
                      ? "border-danger/30 bg-danger-muted/30"
                      : "border-border bg-surface"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert
                      size={19}
                      className={`mt-0.5 shrink-0 ${
                        scanner.assessment.level === "critical" ||
                        scanner.assessment.level === "high"
                          ? "text-danger"
                          : "text-foreground-muted"
                      }`}
                    />

                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {scanner.assessment.level === "critical" ||
                        scanner.assessment.level === "high"
                          ? "Exercise caution before signing"
                          : "Review assessment before proceeding"}
                      </p>

                      <p className="mt-1 text-xs leading-5 text-foreground-secondary">
                        AegisSig assigned a {scanner.assessment.level} risk level
                        with a score of {scanner.assessment.score}/100. Review
                        all findings or proceed to Guarded Vault Signing.
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleProceedToSigning}
                      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong"
                    >
                      <FileSignature size={14} />
                      Sign &amp; Execute
                    </button>

                    <button
                      type="button"
                      onClick={scanner.reset}
                      className="flex items-center gap-2 text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground"
                    >
                      New scan
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </section>
            )}

          {/* Empty state */}
          {!hasResult && !scanner.isAnalyzing && !scanner.isLoadingDetail && (
            <section className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background-elevated text-foreground-muted">
                <Search size={20} />
              </div>

              <p className="mt-4 text-sm font-medium text-foreground">
                No analysis performed yet
              </p>

              <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-foreground-muted">
                Enter a Solana wallet address above, load an assessment UUID, or
                switch to the Transaction &amp; Guarded Vault tab.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
