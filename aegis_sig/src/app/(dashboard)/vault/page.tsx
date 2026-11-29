"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  WifiOff,
  XCircle,
} from "lucide-react";
import type { SolanaNetwork } from "@/types/common.types";
import { WalletConnectBar } from "@/features/scanner/components/WalletConnectBar";
import { useWalletAdapter } from "@/features/scanner/hooks/useWalletAdapter";
import { formatLamportsToSol } from "@/features/scanner/services/vault-execution.service";
import { useVaultManager } from "@/features/vault-ui/hooks/useVaultManager";
import type { VaultLifecycleStatus } from "@/features/vault-ui/types/vault-ui.types";

function shorten(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function getExplorerUrl(signature: string, network: SolanaNetwork): string {
  const cluster = network === "mainnet-beta" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${cluster}`;
}

function getLifecycleLabel(status: VaultLifecycleStatus): string {
  switch (status) {
    case "checking":
      return "Checking Vault";
    case "not_initialized":
      return "Vault Not Initialized";
    case "initializing":
      return "Initializing Vault";
    case "ready":
      return "Vault Ready";
    case "validation_failed":
      return "Vault Validation Failed";
    case "check_failed":
      return "Network Error";
    default:
      return "Idle";
  }
}

export default function VaultPage() {
  const wallet = useWalletAdapter();
  const vault = useVaultManager(
    wallet.publicKey,
    wallet.signTransaction,
    "devnet",
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const target = params.get("returnTo");
    if (target && target.startsWith("/")) {
      setReturnTo(target);
    }
  }, []);

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const isTxBusy =
    vault.txStatus === "signing_oracle" ||
    vault.txStatus === "building" ||
    vault.txStatus === "awaiting_signature" ||
    vault.txStatus === "pending" ||
    vault.lifecycleStatus === "initializing";

  const statusLabel = getLifecycleLabel(vault.lifecycleStatus);

  return (
    <div className="w-full min-w-0 space-y-8 overflow-x-clip">
      {/* Page heading */}
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="eyebrow mb-3 flex items-center gap-2">
            <LockKeyhole size={13} />
            ON-CHAIN GUARDRAIL VAULT
          </div>
          <h1 className="editorial-title text-3xl font-semibold tracking-tight sm:text-4xl">
            Guardrail <span className="text-foreground-muted">vault.</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-foreground-secondary">
            Inspect your on-chain Custody PDA, SOL balance, risk score ceiling,
            spending limits, and execute Anchor deposits, guarded withdrawals,
            and policy updates.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {returnTo && (
            <Link
              href={returnTo}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
            >
              <ArrowLeft size={13} />
              Return to Scanner
            </Link>
          )}

          <select
            aria-label="Solana network"
            value={vault.network}
            onChange={(e) =>
              vault.setNetwork(e.target.value as SolanaNetwork)
            }
            className="h-9 rounded-md border border-border bg-surface px-2.5 font-mono text-xs text-foreground outline-none"
          >
            <option value="devnet">devnet</option>
            <option value="mainnet-beta">mainnet-beta</option>
          </select>

          <button
            type="button"
            disabled={!wallet.connected || vault.isLoading || isTxBusy}
            onClick={() => void vault.refreshVault()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={vault.isLoading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </section>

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

      {/* Transaction Status Banner */}
      {vault.txStatus !== "idle" && (
        <section
          className={`rounded-lg border p-4 ${
            vault.txStatus === "confirmed" && vault.lifecycleStatus === "ready"
              ? "border-success/30 bg-success-muted/20"
              : vault.txStatus === "failed"
                ? "border-danger/30 bg-danger-muted/30"
                : "border-warning/30 bg-warning-muted/20"
          }`}
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              {isTxBusy ? (
                <LoaderCircle
                  size={16}
                  className="mt-0.5 shrink-0 animate-spin text-warning"
                />
              ) : vault.txStatus === "confirmed" ? (
                <CheckCircle2
                  size={16}
                  className="mt-0.5 shrink-0 text-success"
                />
              ) : (
                <XCircle size={16} className="mt-0.5 shrink-0 text-danger" />
              )}

              <div>
                <p className="text-xs font-semibold text-foreground">
                  {vault.txActionLabel ?? "Vault Transaction"} —{" "}
                  <span className="font-mono uppercase">
                    {vault.txStatus.replace(/_/g, " ")}
                  </span>
                </p>
                {vault.txError && (
                  <p className="mt-1 break-all text-xs text-danger">
                    {vault.txError}
                  </p>
                )}
                {vault.txSignature && (
                  <p className="mt-1 break-all font-mono text-[11px] text-foreground-secondary">
                    Signature: {vault.txSignature}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {returnTo && vault.lifecycleStatus === "ready" && (
                <Link
                  href={returnTo}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-strong"
                >
                  Continue to Signing
                </Link>
              )}
              {vault.txExplorerUrl && (
                <a
                  href={vault.txExplorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-hover"
                >
                  Explorer
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Empty state if wallet not connected */}
      {!wallet.connected && (
        <section className="rounded-lg border border-dashed border-border px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background-elevated text-foreground-muted">
            <Wallet size={20} />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">
            Connect your Solana wallet to manage your Vault
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-foreground-muted">
            Your Vault PDA, Custody SOL balance, risk threshold, and spend
            limits are derived directly from your connected wallet authority.
          </p>
        </section>
      )}

      {/* Checking Vault State */}
      {wallet.connected &&
        vault.lifecycleStatus === "checking" &&
        !vault.vaultData && (
          <section className="rounded-lg border border-border bg-surface p-10 text-center">
            <LoaderCircle
              size={28}
              className="mx-auto animate-spin text-foreground"
            />
            <p className="mt-4 text-sm font-medium text-foreground">
              Checking Vault
            </p>
            <p className="mt-1 text-xs text-foreground-muted">
              Verifying VaultState, RiskConfig, and Custody PDA on{" "}
              {vault.network}...
            </p>
          </section>
        )}

      {/* Network Error (check_failed) */}
      {wallet.connected && vault.lifecycleStatus === "check_failed" && (
        <section className="rounded-lg border border-danger/30 bg-danger-muted/30 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <WifiOff size={18} className="mt-0.5 shrink-0 text-danger" />
              <div>
                <p className="text-sm font-semibold text-danger">
                  Network Error — Unable to Verify Vault
                </p>
                <p className="mt-1 text-xs text-foreground-secondary">
                  {vault.loadError ||
                    `Could not reach Solana ${vault.network} RPC. Vault initialization status cannot be determined.`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void vault.refreshVault()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-surface-hover"
            >
              <RefreshCw size={13} />
              Retry Check
            </button>
          </div>
        </section>
      )}

      {/* Vault Validation Failed */}
      {wallet.connected && vault.lifecycleStatus === "validation_failed" && (
        <section className="rounded-lg border border-danger/30 bg-danger-muted/30 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" />
              <div>
                <p className="text-sm font-semibold text-danger">
                  Vault Validation Failed
                </p>
                <p className="mt-1 text-xs text-foreground-secondary">
                  {vault.loadError ||
                    "The on-chain Vault PDA failed ownership, data layout, or authority verification."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void vault.refreshVault()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-surface-hover"
            >
              <RefreshCw size={13} />
              Re-verify Vault
            </button>
          </div>
        </section>
      )}

      {/* Loaded Vault Content (not_initialized, initializing, or ready) */}
      {wallet.connected &&
        vault.vaultData &&
        vault.lifecycleStatus !== "check_failed" &&
        vault.lifecycleStatus !== "validation_failed" && (
          <>
            {/* Overview Metrics */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="border-t-2 border-foreground py-4">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">VAULT STATUS</span>
                  {vault.lifecycleStatus === "ready" ? (
                    <ShieldCheck size={17} className="text-success" />
                  ) : vault.lifecycleStatus === "checking" ||
                    vault.lifecycleStatus === "initializing" ? (
                    <LoaderCircle
                      size={17}
                      className="animate-spin text-warning"
                    />
                  ) : (
                    <ShieldAlert size={17} className="text-warning" />
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xl font-semibold tracking-tight">
                    {statusLabel}
                  </span>
                  <span
                    className={`rounded px-2 py-1 text-[10px] font-semibold uppercase ${
                      vault.lifecycleStatus === "ready"
                        ? "bg-success-muted text-success"
                        : "bg-warning-muted text-warning"
                    }`}
                  >
                    {vault.vaultData.network}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2 font-mono text-[11px] text-foreground-muted">
                  <span>Vault: {shorten(vault.vaultData.vaultAddress)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy("vault", vault.vaultData?.vaultAddress ?? "")
                    }
                    className="inline-flex items-center gap-1 hover:text-foreground"
                    aria-label="Copy Vault PDA"
                  >
                    {copiedKey === "vault" ? (
                      <Check size={11} />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                </div>
              </div>

              <div className="border-t border-border py-4">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">CUSTODY BALANCE</span>
                  <Wallet size={17} className="text-foreground-muted" />
                </div>
                <p className="mt-3 font-mono text-2xl font-semibold">
                  {formatLamportsToSol(vault.vaultData.custodyBalanceLamports)} SOL
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      "custody",
                      vault.vaultData?.custodyAddress ?? "",
                    )
                  }
                  className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] text-foreground-muted hover:text-foreground"
                >
                  Custody: {shorten(vault.vaultData.custodyAddress)}
                  {copiedKey === "custody" ? (
                    <Check size={11} />
                  ) : (
                    <Copy size={11} />
                  )}
                </button>
              </div>

              <div className="border-t border-border py-4">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">MAX RISK SCORE</span>
                  <Settings2 size={17} className="text-foreground-muted" />
                </div>
                <p className="mt-3 font-mono text-2xl font-semibold">
                  {vault.vaultData.maxRiskScore}
                  <span className="ml-1 text-sm font-normal text-foreground-muted">
                    / 100
                  </span>
                </p>
                <p className="mt-2 text-xs text-foreground-muted">
                  On-chain guardrail ceiling
                </p>
              </div>

              <div className="border-t border-border py-4">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">WINDOW SPEND LIMIT</span>
                  <LockKeyhole size={17} className="text-foreground-muted" />
                </div>
                <p className="mt-3 font-mono text-2xl font-semibold">
                  {formatLamportsToSol(vault.vaultData.spendLimitLamports)} SOL
                </p>
                <p className="mt-2 font-mono text-[11px] text-foreground-muted">
                  Spent:{" "}
                  {formatLamportsToSol(vault.vaultData.spentInWindowLamports)} SOL
                  {" · "}Nonce #{vault.vaultData.nextNonce}
                </p>
              </div>
            </section>

            {/* Initialize Vault if not_initialized or initializing */}
            {vault.lifecycleStatus !== "ready" ? (
              <section className="rounded-lg border border-border bg-surface p-6">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="eyebrow">AUTOMATIC VAULT INITIALIZATION</p>
                    <h2 className="mt-1 text-lg font-semibold text-foreground">
                      {vault.lifecycleStatus === "initializing"
                        ? "Initializing Vault on Solana..."
                        : "Initialize your Guardrail Vault PDA"}
                    </h2>
                  </div>
                  <span className="rounded bg-warning-muted px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-warning">
                    {statusLabel}
                  </span>
                </div>

                <div className="mt-4 rounded-md border border-border bg-background-elevated p-4 text-xs leading-5 text-foreground-secondary">
                  <p>
                    Your connected wallet does not have an initialized{" "}
                    <code className="font-mono">VaultState</code> account on{" "}
                    <strong className="text-foreground">{vault.network}</strong>{" "}
                    yet. Initializing creates your on-chain{" "}
                    <code className="font-mono">VaultState</code>,{" "}
                    <code className="font-mono">RiskConfig</code>,{" "}
                    <code className="font-mono">RiskAssessment</code>, and{" "}
                    <code className="font-mono">Custody</code> PDAs and requires
                    approving one Solana wallet transaction (rent + network fee).
                  </p>
                  <p className="mt-2 break-all font-mono text-[11px] text-foreground-muted">
                    Derived Vault PDA: {vault.vaultData.vaultAddress}
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] text-foreground-muted">
                      SPEND LIMIT (SOL)
                    </label>
                    <input
                      value={vault.spendLimitSolInput}
                      disabled={isTxBusy}
                      onChange={(e) => vault.setSpendLimitSolInput(e.target.value)}
                      className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] text-foreground-muted">
                      WINDOW DURATION (SECONDS)
                    </label>
                    <input
                      value={vault.windowSecondsInput}
                      disabled={isTxBusy}
                      onChange={(e) => vault.setWindowSecondsInput(e.target.value)}
                      className="h-11 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] text-foreground-muted">
                      ORACLE VERIFIER (READ-ONLY)
                    </label>
                    <input
                      readOnly
                      value={
                        vault.oraclePubkey || "Loading from /api/scanner/sign..."
                      }
                      className="h-11 w-full rounded-md border border-border bg-background-elevated px-3 font-mono text-xs text-foreground-muted outline-none"
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-foreground-muted">
                    Status transitions to <strong className="text-foreground">Vault Ready</strong>{" "}
                    only after on-chain confirmation and post-init account verification succeed.
                  </p>

                  <button
                    type="button"
                    disabled={isTxBusy || !vault.oraclePubkey}
                    onClick={() => void vault.initializeVault()}
                    className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isTxBusy ? (
                      <>
                        <LoaderCircle size={14} className="animate-spin" />
                        Initializing Vault...
                      </>
                    ) : vault.txStatus === "failed" ? (
                      <>
                        <RefreshCw size={14} />
                        Retry Initialize Vault
                      </>
                    ) : (
                      <>
                        <LockKeyhole size={14} />
                        Initialize Vault
                      </>
                    )}
                  </button>
                </div>
              </section>
            ) : (
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* Deposit & Guarded Withdrawal */}
                <section className="space-y-6 rounded-lg border border-border bg-surface p-5 sm:p-6">
                  <div>
                    <p className="eyebrow">FUNDS MANAGEMENT</p>
                    <h2 className="mt-1 text-base font-semibold text-foreground">
                      Deposit &amp; Guarded Withdrawal
                    </h2>
                  </div>

                  {/* Deposit */}
                  <div className="rounded-md border border-border bg-background p-4">
                    <div className="flex items-center gap-2">
                      <ArrowDownLeft size={15} className="text-success" />
                      <h3 className="text-xs font-semibold text-foreground">
                        Deposit SOL to Custody PDA
                      </h3>
                    </div>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={vault.depositSol}
                        onChange={(e) => vault.setDepositSol(e.target.value)}
                        placeholder="0.1"
                        className="h-10 flex-1 rounded-md border border-border bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                      />
                      <button
                        type="button"
                        disabled={isTxBusy}
                        onClick={() => void vault.depositToVault()}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-strong disabled:opacity-60"
                      >
                        Deposit SOL
                      </button>
                    </div>
                  </div>

                  {/* Guarded Withdrawal */}
                  <div className="rounded-md border border-border bg-background p-4">
                    <div className="flex items-center gap-2">
                      <ArrowUpRight size={15} className="text-warning" />
                      <h3 className="text-xs font-semibold text-foreground">
                        Guarded Withdrawal (Ed25519 + Risk Check)
                      </h3>
                    </div>
                    <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                      Withdrawals from Custody require a signed backend risk
                      assessment (<code className="font-mono">POST /api/scanner/sign</code>)
                      and atomic execution via{" "}
                      <code className="font-mono">execute_guarded_transaction</code>.
                    </p>

                    <div className="mt-3 space-y-2.5">
                      <input
                        value={vault.withdrawRecipient}
                        onChange={(e) =>
                          vault.setWithdrawRecipient(e.target.value)
                        }
                        placeholder="Recipient Solana address"
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                      />
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          value={vault.withdrawSol}
                          onChange={(e) => vault.setWithdrawSol(e.target.value)}
                          placeholder="0.01"
                          className="h-10 flex-1 rounded-md border border-border bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                        />
                        <button
                          type="button"
                          disabled={isTxBusy}
                          onClick={() => void vault.withdrawGuarded()}
                          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-60"
                        >
                          Withdraw via Guardrail
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Configuration Updates */}
                <section className="space-y-6 rounded-lg border border-border bg-surface p-5 sm:p-6">
                  <div>
                    <p className="eyebrow">POLICY CONFIGURATION</p>
                    <h2 className="mt-1 text-base font-semibold text-foreground">
                      Risk Threshold &amp; Spend Limit
                    </h2>
                  </div>

                  {/* Update max_risk_score */}
                  <div className="rounded-md border border-border bg-background p-4">
                    <label
                      htmlFor="max-risk-input"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Maximum Allowed Risk Score (0–100)
                    </label>
                    <p className="mt-1 text-[11px] text-foreground-muted">
                      Transactions with risk score above this threshold are
                      rejected on-chain.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="max-risk-input"
                        type="number"
                        min={0}
                        max={100}
                        value={vault.maxRiskScoreInput}
                        onChange={(e) =>
                          vault.setMaxRiskScoreInput(e.target.value)
                        }
                        className="h-10 flex-1 rounded-md border border-border bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                      />
                      <button
                        type="button"
                        disabled={isTxBusy}
                        onClick={() => void vault.updateRiskConfiguration()}
                        className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-strong disabled:opacity-60"
                      >
                        Update Risk Config
                      </button>
                    </div>
                  </div>

                  {/* Update spend_limit_lamports */}
                  <div className="rounded-md border border-border bg-background p-4">
                    <label
                      htmlFor="spend-limit-input"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Window Spend Limit (SOL)
                    </label>
                    <p className="mt-1 text-[11px] text-foreground-muted">
                      Maximum SOL allowed per {vault.vaultData.windowSeconds}s
                      window.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="spend-limit-input"
                        value={vault.spendLimitSolInput}
                        onChange={(e) =>
                          vault.setSpendLimitSolInput(e.target.value)
                        }
                        className="h-10 flex-1 rounded-md border border-border bg-surface px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
                      />
                      <button
                        type="button"
                        disabled={isTxBusy}
                        onClick={() => void vault.updateSpendLimit()}
                        className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-border bg-background-elevated px-4 text-xs font-semibold text-foreground hover:bg-surface-hover disabled:opacity-60"
                      >
                        Update Spend Limit
                      </button>
                    </div>
                  </div>

                  <div className="rounded-md border border-border bg-background-elevated p-3 font-mono text-[11px] space-y-1">
                    <p className="break-all text-foreground-secondary">
                      <span className="text-foreground-muted">Vault PDA:</span>{" "}
                      {vault.vaultData.vaultAddress}
                    </p>
                    <p className="break-all text-foreground-secondary">
                      <span className="text-foreground-muted">Verifier:</span>{" "}
                      {vault.vaultData.authorizedVerifier || "N/A"}
                    </p>
                  </div>
                </section>
              </div>
            )}

            {/* Recent On-Chain Vault Transactions */}
            <section className="rounded-lg border border-border bg-surface">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-sm font-semibold text-foreground">
                  Recent On-Chain Vault Signatures ({vault.recentTxs.length})
                </h2>
                <span className="font-mono text-[10px] text-foreground-muted">
                  {vault.network.toUpperCase()}
                </span>
              </div>

              {vault.recentTxs.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-foreground-muted">
                  No on-chain transactions recorded for this Vault PDA yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left">
                    <thead>
                      <tr className="border-b border-border text-[10px] uppercase tracking-wider text-foreground-faint">
                        <th className="px-5 py-3 font-medium">Signature</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Slot</th>
                        <th className="px-5 py-3 text-right font-medium">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vault.recentTxs.map((tx) => (
                        <tr
                          key={tx.signature}
                          className="border-b border-border-subtle last:border-0"
                        >
                          <td className="px-5 py-3.5 font-mono text-xs">
                            <a
                              href={getExplorerUrl(tx.signature, vault.network)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-foreground hover:underline"
                            >
                              {shorten(tx.signature, 10, 8)}
                              <ExternalLink size={11} />
                            </a>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                tx.status === "confirmed"
                                  ? "bg-success-muted text-success"
                                  : "bg-danger-muted text-danger"
                              }`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-foreground-secondary">
                            {tx.slot.toLocaleString()}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-[11px] text-foreground-muted">
                            {tx.blockTime
                              ? new Date(tx.blockTime).toLocaleString()
                              : "Pending"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
    </div>
  );
}
