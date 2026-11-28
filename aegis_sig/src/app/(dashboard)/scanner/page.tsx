
"use client";

import { useState } from "react";
import {
  Search,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Activity,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  RotateCcw,
  LoaderCircle,
  Network,
  Fingerprint,
  Info,
} from "lucide-react";

import type {
  RiskFinding,
  RiskLevel,
  WalletRiskAssessment,
} from "@/types/common.types";

type ScanType = "wallet" | "transaction";

type ScannerApiResponse = {
  success: boolean;
  data: WalletRiskAssessment | null;
  error: string | null;
  message?: string;
};

const sampleAddress = "4ctAq8ee8qXHd8wx2K7gwZw43Jnm3eFbptcotWb4WiA3";

const severityStyles: Record<RiskLevel, string> = {
  critical: "bg-danger-muted text-danger",
  high: "bg-warning-muted text-warning",
  medium: "bg-info-muted text-info",
  low: "bg-success-muted text-success",
};

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getFindingTitle(type: RiskFinding["type"]): string {
  const titles: Record<RiskFinding["type"], string> = {
    direct_funding: "Direct funding exposure",
    indirect_funding: "Indirect funding exposure",
    malicious_approval: "Potentially malicious approval",
    threat_intelligence: "Threat intelligence match",
    behavioral_anomaly: "Behavioral anomaly detected",
  };

  return titles[type] ?? formatLabel(type);
}

function SeverityBadge({ severity }: { severity: RiskLevel }) {
  return (
    <span
      className={`rounded px-2 py-1 font-mono text-[10px] ${severityStyles[severity]}`}
    >
      {formatLabel(severity)}
    </span>
  );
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

function FindingItem({ finding }: { finding: RiskFinding }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:bg-surface-hover"
      >
        <div className="flex min-w-0 items-start gap-3 px-1">
          <div
            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
              finding.severity === "critical"
                ? "bg-danger"
                : finding.severity === "high"
                  ? "bg-warning"
                  : finding.severity === "medium"
                    ? "bg-info"
                    : "bg-success"
            }`}
          />

          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {getFindingTitle(finding.type)}
            </p>

            <p className="mt-1 text-xs text-foreground-muted">
              {formatLabel(finding.type)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <SeverityBadge severity={finding.severity} />

          {expanded ? (
            <ChevronUp size={16} className="text-foreground-muted" />
          ) : (
            <ChevronDown size={16} className="text-foreground-muted" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="animate-in fade-in slide-in-from-top-1 px-6 pb-5 duration-200">
          <p className="text-xs leading-6 text-foreground-secondary">
            {finding.description}
          </p>

          <div className="mt-4 rounded-md bg-background-elevated p-4">
            <p className="mb-3 font-mono text-[9px] tracking-wider text-foreground-muted">
              EVIDENCE DETAILS
            </p>

            <ul className="space-y-3">
              <li>
                <p className="text-[10px] text-foreground-muted">
                  CONFIDENCE
                </p>
                <p className="mt-1 text-xs text-foreground-secondary">
                  {finding.confidence}%
                </p>
              </li>

              <li>
                <p className="text-[10px] text-foreground-muted">
                  DATA SOURCE
                </p>
                <p className="mt-1 break-all text-xs text-foreground-secondary">
                  {finding.source}
                </p>
              </li>

              {finding.signature && (
                <li>
                  <p className="text-[10px] text-foreground-muted">
                    TRANSACTION SIGNATURE
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-foreground-secondary">
                    {finding.signature}
                  </p>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScannerPage() {
  const [scanType, setScanType] = useState<ScanType>("wallet");
  const [address, setAddress] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [hasResult, setHasResult] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const [assessment, setAssessment] =
    useState<WalletRiskAssessment | null>(null);

  const handleAnalyze = async () => {
    const targetAddress = address.trim();

    if (scanType !== "wallet") {
      setError(
        "Transaction signature scanning is not available yet. Use wallet inspection for now."
      );
      return;
    }

    if (!targetAddress) {
      setError("Please enter a wallet address.");
      return;
    }

    if (targetAddress.length < 32 || targetAddress.length > 44) {
      setError("Please enter a valid Solana wallet address.");
      return;
    }

    setError("");
    setHasResult(false);
    setAssessment(null);
    setIsAnalyzing(true);

    try {
      const response = await fetch("/api/scanner", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mode: "wallet",
          walletAddress: targetAddress,
        }),
      });

      const result: ScannerApiResponse = await response.json();

      if (!response.ok || !result.success || !result.data) {
        throw new Error(
          result.error ||
            result.message ||
            `Risk analysis failed (${response.status}).`
        );
      }

      setAssessment(result.data);
      setHasResult(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to analyze wallet. Please try again."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setAddress("");
    setHasResult(false);
    setAssessment(null);
    setIsAnalyzing(false);
    setError("");
    setCopied(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      setError("Unable to copy address. Please copy it manually.");
    }
  };

  const loadSample = () => {
    setAddress(sampleAddress);
    setScanType("wallet");
    setHasResult(false);
    setAssessment(null);
    setError("");
  };

  const criticalCount =
    assessment?.findings.filter(
      (finding) => finding.severity === "critical"
    ).length ?? 0;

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
              Inspect wallet activity, identify suspicious funding
              relationships, and review potentially dangerous token approvals.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs text-foreground-muted">
            <span className="h-2 w-2 rounded-full bg-success" />
            LIVE API
          </div>
        </div>
      </section>

      {/* Scanner input */}
      <section className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.7fr)]">
        <div className="min-w-0 rounded-lg border border-border bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">
                New security analysis
              </p>

              <p className="mt-1 text-xs text-foreground-muted">
                Enter an address to begin inspection
              </p>
            </div>

            <Search size={18} className="text-foreground-muted" />
          </div>

          {/* Scan type */}
          <div className="mt-6 flex gap-2 border-b border-border">
            <button
              type="button"
              onClick={() => {
                setScanType("wallet");
                setHasResult(false);
                setAssessment(null);
                setError("");
              }}
              className={`border-b-2 px-4 py-3 text-xs font-medium capitalize transition-colors ${
                scanType === "wallet"
                  ? "border-foreground text-foreground"
                  : "border-transparent text-foreground-muted hover:text-foreground"
              }`}
            >
              Wallet address
            </button>

            <button
              type="button"
              disabled
              title="Transaction scanning is coming soon"
              className="cursor-not-allowed border-b-2 border-transparent px-4 py-3 text-xs font-medium text-foreground-muted opacity-40"
            >
              Transaction (coming soon)
            </button>
          </div>

          {/* Input */}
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
                  value={address}
                  onChange={(event) => {
                    setAddress(event.target.value);
                    setError("");
                    setHasResult(false);
                    setAssessment(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !isAnalyzing) {
                      handleAnalyze();
                    }
                  }}
                  placeholder="Paste Solana wallet address..."
                  disabled={isAnalyzing}
                  className="h-12 w-full min-w-0 rounded-md border border-border bg-background px-4 pr-10 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-foreground-faint focus:border-foreground disabled:opacity-60"
                />

                {address && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    aria-label="Copy address"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted transition-colors hover:text-foreground"
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isAnalyzing ? (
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

            {error && (
              <p className="mt-3 flex items-center gap-2 text-xs text-danger">
                <AlertTriangle size={13} />
                {error}
              </p>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={loadSample}
              disabled={isAnalyzing}
              className="flex items-center gap-2 text-xs text-foreground-secondary transition-colors hover:text-foreground disabled:opacity-50"
            >
              <Activity size={13} />
              Try sample address
            </button>

            <button
              type="button"
              onClick={handleReset}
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
                    Funding relationships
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
                    Token approvals
                  </p>

                  <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                    Potentially dangerous spender permissions and allowances.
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
                    Risk assessment
                  </p>

                  <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                    Combined indicators to produce an overall risk score.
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
              Risk assessments are generated by the AegisSig backend. Individual
              signal availability is reflected in the returned findings.
            </p>
          </div>
        </div>
      </section>

      {/* Loading state */}
      {isAnalyzing && (
        <section className="rounded-lg border border-border bg-surface p-8 text-center">
          <LoaderCircle
            size={28}
            className="mx-auto animate-spin text-foreground"
          />

          <p className="mt-4 text-sm font-medium text-foreground">
            Analyzing security signals
          </p>

          <p className="mt-2 text-xs text-foreground-muted">
            Processing wallet activity and risk indicators...
          </p>

          <div className="mx-auto mt-5 h-1 w-full max-w-xs overflow-hidden rounded-full bg-border">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
          </div>
        </section>
      )}

      {/* Analysis results */}
      {hasResult && !isAnalyzing && assessment && (
        <section className="min-w-0 space-y-6">
          <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
            <div>
              <p className="eyebrow">ANALYSIS REPORT / {assessment.id}</p>

              <h2 className="mt-2 text-xl font-semibold text-foreground">
                Scan results
              </h2>
            </div>

            <span className="flex items-center gap-2 text-xs text-success">
              <Check size={14} />
              Analysis completed
            </span>
          </div>

          {/* Result summary */}
          <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
              <RiskScore
                score={assessment.score}
                level={assessment.level}
              />

              <div className="mt-6 border-t border-border pt-5">
                <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                  ANALYZED TARGET
                </p>

                <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                  <p className="min-w-0 break-all font-mono text-xs text-foreground-secondary">
                    {assessment.walletAddress}
                  </p>

                  <button
                    type="button"
                    onClick={handleCopy}
                    className="shrink-0 text-foreground-muted hover:text-foreground"
                    aria-label="Copy target address"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>

                <p className="mt-4 text-[10px] text-foreground-faint">
                  Wallet inspection · {assessment.network}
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
                    {assessment.network}
                  </p>
                </div>

                <div>
                  <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                    ASSESSMENT ID
                  </p>

                  <p className="mt-2 break-all font-mono text-xs text-foreground-secondary">
                    {assessment.id}
                  </p>
                </div>

                <div>
                  <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                    ANALYSIS TIME
                  </p>

                  <p className="mt-2 text-xs text-foreground-secondary">
                    {new Date(assessment.analyzedAt).toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Findings */}
          <div className="rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Security findings
                </p>

                <p className="mt-1 text-xs text-foreground-muted">
                  {assessment.findings.length} findings identified
                </p>
              </div>

              <span className="rounded bg-danger-muted px-2 py-1 font-mono text-[10px] text-danger">
                {criticalCount} CRITICAL
              </span>
            </div>

            <div className="px-5">
              {assessment.findings.length > 0 ? (
                assessment.findings.map((finding) => (
                  <FindingItem key={finding.id} finding={finding} />
                ))
              ) : (
                <div className="py-8 text-center">
                  <ShieldCheck
                    size={24}
                    className="mx-auto text-success"
                  />

                  <p className="mt-3 text-sm font-medium text-foreground">
                    No findings identified
                  </p>

                  <p className="mt-1 text-xs text-foreground-muted">
                    No risk findings were returned for this assessment.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Recommendation */}
          <div
            className={`flex flex-col justify-between gap-4 rounded-lg border p-5 sm:flex-row sm:items-center ${
              assessment.level === "critical" || assessment.level === "high"
                ? "border-danger/30 bg-danger-muted/30"
                : "border-border bg-surface"
            }`}
          >
            <div className="flex items-start gap-3">
              <ShieldAlert
                size={19}
                className={`mt-0.5 shrink-0 ${
                  assessment.level === "critical" ||
                  assessment.level === "high"
                    ? "text-danger"
                    : "text-foreground-muted"
                }`}
              />

              <div>
                <p className="text-sm font-semibold text-foreground">
                  {assessment.level === "critical" ||
                  assessment.level === "high"
                    ? "Exercise caution before signing"
                    : "Review assessment before proceeding"}
                </p>

                <p className="mt-1 text-xs leading-5 text-foreground-secondary">
                  AegisSig assigned a {assessment.level} risk level with a score
                  of {assessment.score}/100. Review all available findings
                  before authorizing a transaction.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="flex shrink-0 items-center gap-2 text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground"
            >
              New scan
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
      )}

      {/* Empty state */}
      {!hasResult && !isAnalyzing && (
        <section className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background-elevated text-foreground-muted">
            <Search size={20} />
          </div>

          <p className="mt-4 text-sm font-medium text-foreground">
            No analysis performed yet
          </p>

          <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-foreground-muted">
            Enter a Solana wallet address above, or try the sample input to
            explore the scanner.
          </p>
        </section>
      )}

      {/* Footer note */}
      <div className="flex items-start gap-2 border-t border-border pt-5">
        <Info
          size={13}
          className="mt-0.5 shrink-0 text-foreground-faint"
        />

        <p className="text-[10px] leading-5 text-foreground-faint">
          AegisSig Security Scanner · Risk assessment results depend on the
          availability and reliability of connected data sources.
        </p>
      </div>
    </div>
  );
}
