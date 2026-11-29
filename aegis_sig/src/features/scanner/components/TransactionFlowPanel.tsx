"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSignature,
  LoaderCircle,
  LockKeyhole,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  XCircle,
} from "lucide-react";
import type { SolanaNetwork } from "@/types/common.types";
import { useGuardedTransaction } from "@/features/scanner/hooks/useGuardedTransaction";
import { useWalletAdapter } from "@/features/scanner/hooks/useWalletAdapter";
import {
  formatLamportsToSol,
  parseSolToLamports,
} from "@/features/scanner/services/vault-execution.service";
import type { VaultLifecycleStatus } from "@/features/vault-ui/types/vault-ui.types";
import { DiagnosticsBar } from "./DiagnosticsBar";
import { FactorBreakdownCard } from "./FactorBreakdownCard";
import { FindingsList } from "./FindingsList";
import { WalletConnectBar } from "./WalletConnectBar";

interface TransactionFlowPanelProps {
  initialTargetAddress?: string;
  initialNetwork?: SolanaNetwork;
}

const STAGES = [
  { id: 1 as const, label: "1. Simulate Transaction" },
  { id: 2 as const, label: "2. Risk & Oracle Sign" },
  { id: 3 as const, label: "3. Guarded Vault Execute" },
];

function shortenAddress(value: string, head = 8, tail = 8): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function getVaultStatusBadge(status: VaultLifecycleStatus, connected: boolean) {
  if (!connected || status === "idle") {
    return {
      label: "Wallet Not Connected",
      className: "bg-surface-active text-foreground-muted",
    };
  }
  switch (status) {
    case "checking":
      return {
        label: "Checking Vault",
        className: "bg-warning-muted text-warning",
      };
    case "not_initialized":
      return {
        label: "Vault Not Initialized",
        className: "bg-warning-muted text-warning",
      };
    case "initializing":
      return {
        label: "Initializing Vault",
        className: "bg-warning-muted text-warning",
      };
    case "ready":
      return {
        label: "Vault Ready",
        className: "bg-success-muted text-success",
      };
    case "validation_failed":
      return {
        label: "Vault Validation Failed",
        className: "bg-danger-muted text-danger",
      };
    case "check_failed":
      return {
        label: "Network Error",
        className: "bg-danger-muted text-danger",
      };
  }
}

export function TransactionFlowPanel({
  initialTargetAddress,
  initialNetwork = "devnet",
}: TransactionFlowPanelProps) {
  const wallet = useWalletAdapter();
  const txFlow = useGuardedTransaction(initialNetwork);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (wallet.connected && wallet.publicKey) {
      txFlow.syncVaultFromAuthority(wallet.publicKey);
    } else {
      txFlow.syncVaultFromAuthority(null);
    }
  }, [wallet.connected, wallet.publicKey, txFlow.syncVaultFromAuthority]);

  useEffect(() => {
    if (initialTargetAddress) {
      txFlow.prefillFromWalletScan(initialTargetAddress, initialNetwork);
    }
  }, [initialTargetAddress, initialNetwork, txFlow.prefillFromWalletScan]);

  const parsedLamports = parseSolToLamports(txFlow.solAmount);
  const vaultBadge = getVaultStatusBadge(txFlow.vaultStatus, wallet.connected);
  const isVaultReady = wallet.connected && txFlow.vaultStatus === "ready";
  const isVaultInitializing = txFlow.vaultStatus === "initializing";

  const handleCopyText = async (field: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const renderExecutionStatusBadge = () => {
    switch (txFlow.executionStatus) {
      case "building":
      case "awaiting_signature":
      case "pending":
        return (
          <span className="inline-flex items-center gap-1.5 rounded bg-warning-muted px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-warning">
            <LoaderCircle size={12} className="animate-spin" />
            {txFlow.executionStatus === "building"
              ? "BUILDING TX"
              : txFlow.executionStatus === "awaiting_signature"
                ? "AWAITING WALLET SIGNATURE"
                : "PENDING CONFIRMATION"}
          </span>
        );
      case "confirmed":
        return (
          <span className="inline-flex items-center gap-1.5 rounded bg-success-muted px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-success">
            <CheckCircle2 size={12} />
            CONFIRMED
          </span>
        );
      case "failed":
        return (
          <span className="inline-flex items-center gap-1.5 rounded bg-danger-muted px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-danger">
            <XCircle size={12} />
            FAILED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 rounded bg-surface-active px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-foreground-muted">
            READY
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Wallet Adapter Bar */}
      <WalletConnectBar
        connected={wallet.connected}
        connecting={wallet.connecting}
        publicKey={wallet.publicKey}
        walletName={wallet.walletName}
        availableWallets={wallet.availableWallets}
        error={wallet.error}
        onConnect={wallet.connect}
        onDisconnect={wallet.disconnect}
      />

      {/* 3-Stage Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          {STAGES.map((item) => {
            const isActive = txFlow.stage === item.id;
            const isUnlocked =
              item.id === 1 ||
              (item.id === 2 && Boolean(txFlow.simulationAssessment)) ||
              (item.id === 3 && Boolean(txFlow.signedResult));

            return (
              <button
                key={item.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => setStageSafe(item.id)}
                className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground font-semibold"
                    : isUnlocked
                      ? "bg-background-elevated text-foreground hover:bg-surface-hover"
                      : "cursor-not-allowed bg-transparent text-foreground-faint opacity-50"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={txFlow.resetFlow}
          className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-foreground-muted transition-colors hover:text-foreground"
        >
          <RotateCcw size={13} />
          Reset flow
        </button>
      </div>

      {/* STAGE 1: Input & Transaction Simulation */}
      {txFlow.stage === 1 && (
        <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
            <div>
              <p className="eyebrow">STAGE 01 / PRE-SIGN SIMULATION</p>
              <h3 className="mt-1 text-base font-semibold text-foreground">
                Transaction Input &amp; Simulation
              </h3>
              <p className="mt-1 text-xs text-foreground-muted">
                Simulate a Base64-serialized Solana transaction to assess risk
                before requesting an Oracle signature.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="tx-network"
                className="font-mono text-[10px] uppercase text-foreground-muted"
              >
                Network
              </label>
              <select
                id="tx-network"
                value={txFlow.network}
                onChange={(e) =>
                  txFlow.setNetwork(e.target.value as SolanaNetwork)
                }
                className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-foreground"
              >
                <option value="devnet">devnet</option>
                <option value="mainnet-beta">mainnet-beta</option>
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="sim-wallet"
                  className="mb-1.5 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  TARGET / FEE PAYER WALLET (OPTIONAL)
                </label>
                <input
                  id="sim-wallet"
                  value={txFlow.walletAddress}
                  onChange={(e) => txFlow.setWalletAddress(e.target.value)}
                  placeholder="Solana wallet address (auto-filled if connected)"
                  className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                />
              </div>

              <div>
                <label
                  htmlFor="sim-recipient"
                  className="mb-1.5 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  RECIPIENT ADDRESS (FOR SAMPLE TX / SIGNING)
                </label>
                <input
                  id="sim-recipient"
                  value={txFlow.recipientAddress}
                  onChange={(e) => txFlow.setRecipientAddress(e.target.value)}
                  placeholder="Destination Solana wallet address"
                  className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="serialized-tx"
                  className="font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  SERIALIZED TRANSACTION (BASE64)
                </label>

                <button
                  type="button"
                  disabled={txFlow.isBuildingSample}
                  onClick={() =>
                    txFlow.generateSampleTransaction(
                      wallet.publicKey || txFlow.walletAddress,
                      txFlow.recipientAddress ||
                        "4ctAq8ee8qXHd8wx2K7gwZw43Jnm3eFbptcotWb4WiA3",
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground disabled:opacity-50"
                >
                  {txFlow.isBuildingSample ? (
                    <LoaderCircle size={12} className="animate-spin" />
                  ) : (
                    <Play size={12} />
                  )}
                  Build sample SOL transfer Base64
                </button>
              </div>

              <textarea
                id="serialized-tx"
                rows={4}
                value={txFlow.serializedTransaction}
                onChange={(e) => txFlow.setSerializedTransaction(e.target.value)}
                placeholder="Paste Base64 serialized Solana transaction (legacy or v0)..."
                disabled={txFlow.isSimulating}
                className="w-full rounded-md border border-border bg-background p-3 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-foreground-faint focus:border-foreground disabled:opacity-60"
              />
            </div>

            {txFlow.simulationError && (
              <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{txFlow.simulationError}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <p className="text-[11px] text-foreground-muted">
                Note: Simulation inspects instructions and balance deltas; it does
                not prevent signing outside the Vault.
              </p>

              <button
                type="button"
                disabled={txFlow.isSimulating}
                onClick={txFlow.runSimulation}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-70"
              >
                {txFlow.isSimulating ? (
                  <>
                    <LoaderCircle size={15} className="animate-spin" />
                    Simulating...
                  </>
                ) : (
                  <>
                    Simulate &amp; Assess Risk
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* STAGE 2: Risk Assessment & Oracle Signing Flow */}
      {txFlow.stage === 2 && txFlow.simulationAssessment && (
        <section className="space-y-6">
          {/* Risk Summary & Rejection Notice */}
          <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
              <div>
                <p className="eyebrow">
                  STAGE 02 / RISK ASSESSMENT &amp; ORACLE SIGNING
                </p>
                <h3 className="mt-1 text-base font-semibold text-foreground">
                  Simulation Risk Score: {txFlow.simulationAssessment.score} / 100 (
                  {txFlow.simulationAssessment.level.toUpperCase()})
                </h3>
                {txFlow.simulationMessage && (
                  <p className="mt-1 text-xs text-foreground-muted">
                    {txFlow.simulationMessage}
                  </p>
                )}
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-mono text-xs font-semibold uppercase ${
                  txFlow.simulationAssessment.level === "critical" ||
                  txFlow.simulationAssessment.level === "high"
                    ? "bg-danger-muted text-danger"
                    : "bg-success-muted text-success"
                }`}
              >
                {txFlow.simulationAssessment.level === "critical" ||
                txFlow.simulationAssessment.level === "high" ? (
                  <ShieldAlert size={14} />
                ) : (
                  <ShieldCheck size={14} />
                )}
                {txFlow.simulationAssessment.level} risk
              </span>
            </div>

            {(txFlow.simulationAssessment.level === "critical" ||
              txFlow.simulationAssessment.level === "high") && (
              <div className="mt-4 flex items-start gap-3 rounded-md border border-danger/30 bg-danger-muted/30 p-4">
                <ShieldAlert size={18} className="mt-0.5 shrink-0 text-danger" />
                <div>
                  <p className="text-xs font-semibold text-danger">
                    High / Critical Risk Detected — Anchor Vault Guardrail Warning
                  </p>
                  <p className="mt-1 text-xs leading-5 text-foreground-secondary">
                    If your Vault&apos;s <code className="font-mono">max_risk_score</code>{" "}
                    (default 30) is below {txFlow.simulationAssessment.score}, the
                    on-chain <code className="font-mono">execute_guarded_transaction</code>{" "}
                    instruction will reject execution with{" "}
                    <code className="font-mono">RiskScoreTooHigh</code>.
                  </p>
                </div>
              </div>
            )}

            {txFlow.simulationDiagnostics && (
              <div className="mt-5 space-y-5">
                <DiagnosticsBar diagnostics={txFlow.simulationDiagnostics} />
                <FactorBreakdownCard
                  factorBreakdown={txFlow.simulationDiagnostics.factorBreakdown}
                />
              </div>
            )}

            <div className="mt-5">
              <FindingsList findings={txFlow.simulationAssessment.findings} />
            </div>
          </div>

          {/* Signing Flow Form (Read-only Derived Vault PDA + Explicit Lifecycle) */}
          <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Request Ed25519 Oracle Signature
                </p>
                <p className="mt-1 text-xs text-foreground-muted">
                  Verifies your on-chain Vault PDA on Solana{" "}
                  {txFlow.network === "mainnet-beta" ? "Mainnet" : "Devnet"}{" "}
                  before issuing an Ed25519 risk signature.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${vaultBadge.className}`}
              >
                {(txFlow.vaultStatus === "checking" ||
                  txFlow.vaultStatus === "initializing") && (
                  <LoaderCircle size={12} className="animate-spin" />
                )}
                {vaultBadge.label}
              </span>
            </div>

            {/* Strictly Read-Only Vault Context Summary */}
            <div className="mt-5 rounded-md border border-border bg-background-elevated p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-foreground-muted">
                      ACTIVE VAULT PDA
                    </p>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                        isVaultReady
                          ? "bg-success-muted text-success"
                          : "border border-border bg-surface text-foreground-muted"
                      }`}
                    >
                      {isVaultReady ? "ON-CHAIN VERIFIED" : "AUTO-DERIVED"}
                    </span>
                  </div>
                  <p
                    title={txFlow.vaultAddress || undefined}
                    className="mt-1 break-all font-mono text-xs font-medium text-foreground"
                  >
                    {wallet.connected && txFlow.vaultAddress
                      ? `Vault PDA: ${txFlow.vaultAddress}`
                      : "Connect your Solana wallet to derive your Vault PDA"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {wallet.connected && txFlow.vaultAddress && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText("vault", txFlow.vaultAddress)
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                    >
                      {copiedField === "vault" ? (
                        <>
                          <Check size={12} className="text-success" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          Copy Address
                        </>
                      )}
                    </button>
                  )}

                  {wallet.connected && (
                    <button
                      type="button"
                      disabled={
                        txFlow.vaultStatus === "checking" || isVaultInitializing
                      }
                      onClick={() => void txFlow.checkVaultStatus(wallet.publicKey)}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-surface px-2.5 font-mono text-[11px] text-foreground-secondary hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                    >
                      <RefreshCw
                        size={11}
                        className={
                          txFlow.vaultStatus === "checking" ? "animate-spin" : ""
                        }
                      />
                      Re-check
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2.5 font-mono text-[11px] sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate text-foreground-secondary">
                    <span className="text-foreground-muted">Connected Wallet:</span>{" "}
                    <span
                      title={wallet.publicKey ?? undefined}
                      className="text-foreground"
                    >
                      {wallet.publicKey
                        ? shortenAddress(wallet.publicKey)
                        : "Not connected"}
                    </span>
                  </span>
                  {wallet.publicKey && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText("wallet", wallet.publicKey ?? "")
                      }
                      title="Copy connected wallet address"
                      aria-label="Copy connected wallet address"
                      className="shrink-0 text-foreground-muted transition-colors hover:text-foreground"
                    >
                      {copiedField === "wallet" ? (
                        <Check size={12} className="text-success" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate text-foreground-secondary">
                    <span className="text-foreground-muted">Vault Authority:</span>{" "}
                    <span
                      title={txFlow.authorityAddress ?? undefined}
                      className="text-foreground"
                    >
                      {txFlow.authorityAddress
                        ? shortenAddress(txFlow.authorityAddress)
                        : "Not connected"}
                    </span>
                  </span>
                  {txFlow.authorityAddress && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          "authority",
                          txFlow.authorityAddress ?? "",
                        )
                      }
                      title="Copy Vault authority address"
                      aria-label="Copy Vault authority address"
                      className="shrink-0 text-foreground-muted transition-colors hover:text-foreground"
                    >
                      {copiedField === "authority" ? (
                        <Check size={12} className="text-success" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  )}
                </div>

                <p className="text-foreground-secondary">
                  <span className="text-foreground-muted">Network:</span>{" "}
                  <span className="text-foreground">{txFlow.network}</span>
                </p>

                <p className="text-foreground-secondary">
                  <span className="text-foreground-muted">Vault Status:</span>{" "}
                  <span className="text-foreground">{vaultBadge.label}</span>
                </p>

                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate text-foreground-secondary">
                    <span className="text-foreground-muted">Recipient:</span>{" "}
                    <span
                      title={txFlow.recipientAddress.trim() || undefined}
                      className="text-foreground"
                    >
                      {txFlow.recipientAddress.trim()
                        ? shortenAddress(txFlow.recipientAddress.trim())
                        : "Not set"}
                    </span>
                  </span>
                  {txFlow.recipientAddress.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          "recipient",
                          txFlow.recipientAddress.trim(),
                        )
                      }
                      title="Copy recipient address"
                      aria-label="Copy recipient address"
                      className="shrink-0 text-foreground-muted transition-colors hover:text-foreground"
                    >
                      {copiedField === "recipient" ? (
                        <Check size={12} className="text-success" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  )}
                </div>

                <p className="text-foreground-secondary">
                  <span className="text-foreground-muted">Amount &amp; TTL:</span>{" "}
                  <span className="text-foreground">
                    {txFlow.solAmount || "0"} SOL · {txFlow.ttlSeconds}s TTL
                  </span>
                </p>
              </div>
            </div>

            {/* Inline Automatic Vault Initialization Prompt when Not Initialized */}
            {wallet.connected &&
              (txFlow.vaultStatus === "not_initialized" ||
                txFlow.vaultStatus === "initializing") && (
                <div className="mt-4 rounded-md border border-warning/40 bg-warning-muted/20 p-4">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-foreground">
                        {isVaultInitializing
                          ? "Initializing Vault on Solana..."
                          : "Vault Not Initialized"}
                      </p>
                      <p className="text-xs leading-5 text-foreground-secondary">
                        This wallet&apos;s Vault PDA does not exist on{" "}
                        <strong className="text-foreground">{txFlow.network}</strong>{" "}
                        yet. Initialize your Vault (creates on-chain VaultState &amp;
                        RiskConfig via one wallet-approved transaction) before
                        requesting an Oracle signature.
                      </p>
                      {txFlow.vaultInitError && (
                        <p className="text-xs text-danger">
                          {txFlow.vaultInitError}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isVaultInitializing || !txFlow.oraclePubkey}
                        onClick={() => {
                          if (wallet.publicKey) {
                            void txFlow.initializeVaultInline({
                              authorityAddress: wallet.publicKey,
                              signTransaction: wallet.signTransaction,
                            });
                          }
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isVaultInitializing ? (
                          <>
                            <LoaderCircle size={14} className="animate-spin" />
                            Initializing...
                          </>
                        ) : txFlow.vaultInitError ? (
                          <>
                            <RefreshCw size={14} />
                            Retry Initialize Vault
                          </>
                        ) : (
                          <>
                            <LockKeyhole size={14} />
                            Initialize Vault Now
                          </>
                        )}
                      </button>

                      <Link
                        href="/vault?returnTo=/scanner?tab=transaction"
                        className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 text-xs font-medium text-foreground hover:bg-surface-hover"
                      >
                        Open Vault Page
                        <ExternalLink size={12} />
                      </Link>
                    </div>
                  </div>
                </div>
              )}

            {/* Validation Failed or Network Error Notice */}
            {wallet.connected &&
              (txFlow.vaultStatus === "validation_failed" ||
                txFlow.vaultStatus === "check_failed") && (
                <div className="mt-4 flex items-start gap-2.5 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                  {txFlow.vaultStatus === "check_failed" ? (
                    <WifiOff size={15} className="mt-0.5 shrink-0" />
                  ) : (
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p className="font-semibold">{vaultBadge.label}</p>
                    <p className="mt-0.5">
                      {txFlow.vaultStatusReason ||
                        "Unable to verify on-chain Vault state."}
                    </p>
                  </div>
                </div>
              )}

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="sign-recipient"
                  className="mb-1.5 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  RECIPIENT ADDRESS
                </label>
                <input
                  id="sign-recipient"
                  value={txFlow.recipientAddress}
                  onChange={(e) => txFlow.setRecipientAddress(e.target.value)}
                  placeholder="Destination recipient public key"
                  className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                />
              </div>

              <div>
                <label
                  htmlFor="sign-amount"
                  className="mb-1.5 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  AMOUNT (SOL)
                </label>
                <input
                  id="sign-amount"
                  value={txFlow.solAmount}
                  onChange={(e) => txFlow.setSolAmount(e.target.value)}
                  placeholder="0.01"
                  className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                />
                <p className="mt-1 font-mono text-[10px] text-foreground-muted">
                  {parsedLamports
                    ? `${parsedLamports.toString()} lamports`
                    : "Invalid SOL amount"}
                </p>
              </div>

              <div>
                <label
                  htmlFor="sign-ttl"
                  className="mb-1.5 block font-mono text-[10px] tracking-wider text-foreground-muted"
                >
                  ASSESSMENT TTL (SECONDS, MAX 300)
                </label>
                <input
                  id="sign-ttl"
                  type="number"
                  min={1}
                  max={300}
                  value={txFlow.ttlSeconds}
                  onChange={(e) =>
                    txFlow.setTtlSeconds(Number(e.target.value) || 180)
                  }
                  className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                />
              </div>
            </div>

            {txFlow.signingError && (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Signing Rejected</p>
                  <p className="mt-0.5">{txFlow.signingError}</p>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => txFlow.setStage(1)}
                className="text-xs font-medium text-foreground-secondary hover:text-foreground"
              >
                &larr; Back to Simulation
              </button>

              <button
                type="button"
                disabled={txFlow.isSigning || !isVaultReady}
                onClick={() => void txFlow.requestSign(wallet.publicKey)}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                {txFlow.isSigning ? (
                  <>
                    <LoaderCircle size={15} className="animate-spin" />
                    Signing Assessment...
                  </>
                ) : (
                  <>
                    <FileSignature size={15} />
                    Request Oracle Signature
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* STAGE 3: Guarded Execution via Anchor Vault */}
      {txFlow.stage === 3 && txFlow.signedResult && (
        <section className="space-y-6">
          <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
              <div>
                <p className="eyebrow">STAGE 03 / ANCHOR VAULT EXECUTION</p>
                <h3 className="mt-1 text-base font-semibold text-foreground">
                  Guarded Transaction Execution
                </h3>
                <p className="mt-1 text-xs text-foreground-muted">
                  Submits atomic 3-instruction transaction:{" "}
                  <code className="font-mono">Ed25519 Verify</code> &rarr;{" "}
                  <code className="font-mono">verify_risk_score</code> &rarr;{" "}
                  <code className="font-mono">execute_guarded_transaction</code>.
                </p>
              </div>

              {renderExecutionStatusBadge()}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-md border border-border bg-background p-4">
                <p className="font-mono text-[10px] text-foreground-muted">
                  SIGNED RISK SCORE
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                  {txFlow.signedResult.signedAssessment.riskScore} / 100
                </p>
              </div>

              <div className="rounded-md border border-border bg-background p-4">
                <p className="font-mono text-[10px] text-foreground-muted">
                  VAULT NONCE
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                  #{txFlow.signedResult.signedAssessment.nonce}
                </p>
              </div>

              <div className="rounded-md border border-border bg-background p-4">
                <p className="font-mono text-[10px] text-foreground-muted">
                  TRANSFER AMOUNT
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                  {formatLamportsToSol(
                    txFlow.signedResult.signedAssessment.amountLamports,
                  )}{" "}
                  SOL
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-md border border-border bg-background-elevated p-4 font-mono text-[11px] space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-foreground-muted">
                SIGNED ORACLE PAYLOAD
              </p>
              <p className="break-all text-foreground-secondary">
                <span className="text-foreground-muted">Program ID:</span>{" "}
                {txFlow.signedResult.signedAssessment.programId}
              </p>
              <p className="break-all text-foreground-secondary">
                <span className="text-foreground-muted">Vault PDA:</span>{" "}
                {txFlow.signedResult.signedAssessment.vault}
              </p>
              <p className="break-all text-foreground-secondary">
                <span className="text-foreground-muted">Recipient:</span>{" "}
                {txFlow.signedResult.signedAssessment.recipient}
              </p>
              <p className="break-all text-foreground-secondary">
                <span className="text-foreground-muted">Oracle Verifier:</span>{" "}
                {txFlow.signedResult.signedAssessment.verifierPublicKey}
              </p>
              <p className="break-all text-foreground-secondary">
                <span className="text-foreground-muted">Ed25519 Signature:</span>{" "}
                {txFlow.signedResult.signedAssessment.signatureBase58}
              </p>
              <p className="text-foreground-secondary">
                <span className="text-foreground-muted">Valid Until:</span>{" "}
                {new Date(
                  txFlow.signedResult.signedAssessment.validUntil * 1000,
                ).toLocaleString()}
              </p>
            </div>

            {txFlow.executionError && (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Execution Failed</p>
                  <p className="mt-0.5 break-all">{txFlow.executionError}</p>
                </div>
              </div>
            )}

            {txFlow.txSignature && (
              <div className="mt-4 flex flex-col justify-between gap-3 rounded-md border border-success/30 bg-success-muted/20 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-success">
                    <Check size={14} />
                    Transaction Submitted ({txFlow.executionStatus})
                  </p>
                  <p className="mt-1 break-all font-mono text-[11px] text-foreground-secondary">
                    {txFlow.txSignature}
                  </p>
                </div>

                {txFlow.explorerUrl && (
                  <a
                    href={txFlow.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
                  >
                    View on Explorer
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => txFlow.setStage(2)}
                className="text-xs font-medium text-foreground-secondary hover:text-foreground"
              >
                &larr; Back to Signing
              </button>

              <button
                type="button"
                disabled={
                  !wallet.connected ||
                  !wallet.publicKey ||
                  txFlow.executionStatus === "building" ||
                  txFlow.executionStatus === "awaiting_signature" ||
                  txFlow.executionStatus === "pending"
                }
                onClick={() => {
                  if (wallet.publicKey) {
                    txFlow.executeGuardedTransaction({
                      authorityAddress: wallet.publicKey,
                      signTransaction: wallet.signTransaction,
                    });
                  }
                }}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                {txFlow.executionStatus === "building" ||
                txFlow.executionStatus === "awaiting_signature" ||
                txFlow.executionStatus === "pending" ? (
                  <>
                    <LoaderCircle size={15} className="animate-spin" />
                    Executing Guarded Tx...
                  </>
                ) : (
                  <>
                    <LockKeyhole size={15} />
                    Execute via Guarded Vault
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  function setStageSafe(target: 1 | 2 | 3) {
    txFlow.setStage(target);
  }
}
