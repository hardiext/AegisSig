
"use client";

import { useState } from "react";
import {
  Search,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Wallet,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  RotateCcw,
  LoaderCircle,
  Network,
  Fingerprint,
  ExternalLink,
  Info,
} from "lucide-react";

type ScanType = "wallet" | "transaction";

const sampleAddress = "7xKp9mQ2vR4nW8aL3sT6yH5jF1bD9eC2";

const findings = [
  {
    id: "F-001",
    severity: "Critical",
    title: "Suspicious funding cluster detected",
    category: "Wallet relationship",
    description:
      "The analyzed wallet has a funding relationship with a potentially suspicious address.",
    evidence: [
      "Funding relationship detected within 2 transaction hops.",
      "Source wallet appears in the simulated threat intelligence dataset.",
      "Further verification is recommended before signing.",
    ],
  },
  {
    id: "F-002",
    severity: "High",
    title: "Unrestricted token approval",
    category: "Token approval",
    description:
      "An approval instruction may grant a spender access to a large token allowance.",
    evidence: [
      "Approval instruction detected in the simulated transaction.",
      "Spender authorization requires additional review.",
      "Consider limiting the approval amount.",
    ],
  },
  {
    id: "F-003",
    severity: "Medium",
    title: "Unverified wallet interaction",
    category: "Wallet intelligence",
    description:
      "An associated wallet has insufficient reputation information.",
    evidence: [
      "No verified reputation record in the demo dataset.",
      "Interaction history is incomplete.",
    ],
  },
];

const severityStyles: Record<string, string> = {
  Critical: "bg-danger-muted text-danger",
  High: "bg-warning-muted text-warning",
  Medium: "bg-info-muted text-info",
  Low: "bg-success-muted text-success",
};

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span
      className={`rounded px-2 py-1 font-mono text-[10px] ${severityStyles[severity]}`}
    >
      {severity}
    </span>
  );
}

function RiskScore({ score }: { score: number }) {
  const level =
    score >= 80 ? "Critical" : score >= 60 ? "High" : score >= 30 ? "Moderate" : "Low";

  const color =
    score >= 80
      ? "text-danger"
      : score >= 60
        ? "text-warning"
        : score >= 30
          ? "text-info"
          : "text-success";

  const barColor =
    score >= 80
      ? "bg-danger"
      : score >= 60
        ? "bg-warning"
        : score >= 30
          ? "bg-info"
          : "bg-success";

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
          {level} risk
        </span>
      </div>

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${score}%` }}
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

function FindingItem({
  finding,
}: {
  finding: (typeof findings)[number];
}) {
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
              finding.severity === "Critical"
                ? "bg-danger"
                : finding.severity === "High"
                  ? "bg-warning"
                  : "bg-info"
            }`}
          />

          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {finding.title}
            </p>
            <p className="mt-1 text-xs text-foreground-muted">
              {finding.category}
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

            <ul className="space-y-2">
              {finding.evidence.map((item, index) => (
                <li
                  key={index}
                  className="flex items-start gap-2 text-xs leading-5 text-foreground-secondary"
                >
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                  {item}
                </li>
              ))}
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

  const handleAnalyze = () => {
    if (!address.trim()) {
      setError("Please enter a wallet address or transaction signature.");
      return;
    }

    if (address.trim().length < 10) {
      setError("The input appears too short. Please check the address.");
      return;
    }

    setError("");
    setHasResult(false);
    setIsAnalyzing(true);

    window.setTimeout(() => {
      setIsAnalyzing(false);
      setHasResult(true);
    }, 1400);
  };

  const handleReset = () => {
    setAddress("");
    setHasResult(false);
    setIsAnalyzing(false);
    setError("");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Unable to copy address. Please copy it manually.");
    }
  };

  const loadSample = () => {
    setAddress(sampleAddress);
    setScanType("wallet");
    setHasResult(false);
    setError("");
  };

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
            SCANNER PREVIEW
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
            {(["wallet", "transaction"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setScanType(type);
                  setHasResult(false);
                  setError("");
                }}
                className={`border-b-2 px-4 py-3 text-xs font-medium capitalize transition-colors ${
                  scanType === type
                    ? "border-foreground text-foreground"
                    : "border-transparent text-foreground-muted hover:text-foreground"
                }`}
              >
                {type === "wallet" ? "Wallet address" : "Transaction signature"}
              </button>
            ))}
          </div>

          {/* Input */}
          <div className="mt-6">
            <label
              htmlFor="scanner-address"
              className="mb-2 block font-mono text-[10px] tracking-wider text-foreground-muted"
            >
              {scanType === "wallet" ? "WALLET ADDRESS" : "TRANSACTION SIGNATURE"}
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
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") handleAnalyze();
                  }}
                  placeholder={
                    scanType === "wallet"
                      ? "Paste Solana wallet address..."
                      : "Paste transaction signature..."
                  }
                  className="h-12 w-full min-w-0 rounded-md border border-border bg-background px-4 pr-10 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-foreground-faint focus:border-foreground"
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
              className="flex items-center gap-2 text-xs text-foreground-secondary transition-colors hover:text-foreground"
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
                <Network size={16} className="mt-0.5 shrink-0 text-foreground-muted" />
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
                <Fingerprint size={16} className="mt-0.5 shrink-0 text-foreground-muted" />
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
                <ShieldAlert size={16} className="mt-0.5 shrink-0 text-foreground-muted" />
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
            <Info size={13} className="mt-0.5 shrink-0 text-foreground-muted" />
            <p className="text-[10px] leading-5 text-foreground-muted">
              Current scanner uses simulated results. Live Solana analysis is
              not connected.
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
            Processing simulated wallet relationships and approval data...
          </p>
          <div className="mx-auto mt-5 h-1 w-full max-w-xs overflow-hidden rounded-full bg-border">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
          </div>
        </section>
      )}

      {/* Analysis results */}
      {hasResult && !isAnalyzing && (
        <section className="min-w-0 space-y-6">
          <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
            <div>
              <p className="eyebrow">ANALYSIS REPORT / DEMO-001</p>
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
              <RiskScore score={87} />

              <div className="mt-6 border-t border-border pt-5">
                <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
                  ANALYZED TARGET
                </p>

                <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                  <p className="min-w-0 break-all font-mono text-xs text-foreground-secondary">
                    {address}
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
                  {scanType === "wallet" ? "Wallet inspection" : "Transaction inspection"}
                  {" · "}Simulated analysis
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-foreground">
                  Risk breakdown
                </p>
                <AlertTriangle size={17} className="text-danger" />
              </div>

              <div className="mt-6 space-y-5">
                {[
                  { label: "Funding cluster", value: 92, color: "bg-danger" },
                  { label: "Token approval", value: 78, color: "bg-warning" },
                  { label: "Wallet reputation", value: 54, color: "bg-info" },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="mb-2 flex justify-between gap-3">
                      <span className="text-xs text-foreground-secondary">
                        {item.label}
                      </span>
                      <span className="font-mono text-xs text-foreground">
                        {item.value}/100
                      </span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-border">
                      <div
                        className={`h-full rounded-full ${item.color}`}
                        style={{ width: `${item.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-6 border-t border-border pt-4 text-[10px] leading-5 text-foreground-muted">
                Scores represent illustrative risk indicators, not validated
                security measurements.
              </p>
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
                  {findings.length} simulated findings identified
                </p>
              </div>

              <span className="rounded bg-danger-muted px-2 py-1 font-mono text-[10px] text-danger">
                1 CRITICAL
              </span>
            </div>

            <div className="px-5">
              {findings.map((finding) => (
                <FindingItem key={finding.id} finding={finding} />
              ))}
            </div>
          </div>

          {/* Recommendation */}
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-danger/30 bg-danger-muted/30 p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldAlert size={19} className="mt-0.5 shrink-0 text-danger" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Exercise caution before signing
                </p>
                <p className="mt-1 text-xs leading-5 text-foreground-secondary">
                  The simulated analysis identified multiple risk indicators.
                  Verify the transaction and its instructions before proceeding.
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
            Enter a wallet address or transaction signature above, or try the
            sample input to explore the scanner interface.
          </p>
        </section>
      )}

      {/* Footer note */}
      <div className="flex items-start gap-2 border-t border-border pt-5">
        <Info size={13} className="mt-0.5 shrink-0 text-foreground-faint" />
        <p className="text-[10px] leading-5 text-foreground-faint">
          AegisSig Scanner Preview · All analysis results are simulated and
          should not be used to make real transaction security decisions.
        </p>
      </div>
    </div>
  );
}
