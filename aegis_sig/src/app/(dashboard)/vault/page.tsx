
"use client";

import { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  LockKeyhole,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  Settings2,
  Check,
  X,
  Clock3,
  Activity,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
  Info,
} from "lucide-react";

type Policy = {
  id: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  severity: "Critical" | "High" | "Medium";
};

type EnforcementEvent = {
  id: string;
  type: string;
  wallet: string;
  amount: string;
  status: "Blocked" | "Allowed" | "Flagged";
  time: string;
  reason: string;
};

const initialPolicies: Policy[] = [
  {
    id: "funding",
    title: "Suspicious funding detection",
    description:
      "Flag transactions originating from wallets connected to known suspicious funding clusters.",
    category: "Wallet intelligence",
    enabled: true,
    severity: "Critical",
  },
  {
    id: "approval",
    title: "Unrestricted token approval",
    description:
      "Prevent unlimited token approvals to unverified or suspicious spending addresses.",
    category: "Token security",
    enabled: true,
    severity: "Critical",
  },
  {
    id: "high-value",
    title: "High-value transaction limit",
    description:
      "Require additional verification when a transaction exceeds the configured SOL threshold.",
    category: "Transaction limits",
    enabled: true,
    severity: "High",
  },
  {
    id: "unknown",
    title: "Unknown contract interaction",
    description:
      "Flag interactions with programs that are not included in the trusted program list.",
    category: "Program security",
    enabled: true,
    severity: "High",
  },
  {
    id: "new-wallet",
    title: "New wallet restriction",
    description:
      "Apply additional checks to wallets with limited transaction history.",
    category: "Wallet intelligence",
    enabled: false,
    severity: "Medium",
  },
];

const initialEvents: EnforcementEvent[] = [
  {
    id: "EV-001",
    type: "Suspicious funding source",
    wallet: "7xKp...D9eC",
    amount: "12.50 SOL",
    status: "Blocked",
    time: "2 min ago",
    reason: "Connected to a high-risk funding cluster.",
  },
  {
    id: "EV-002",
    type: "Token approval request",
    wallet: "9mQ2...L3sT",
    amount: "Unlimited",
    status: "Blocked",
    time: "18 min ago",
    reason: "Unrestricted approval to an unverified spender.",
  },
  {
    id: "EV-003",
    type: "Standard transfer",
    wallet: "4nW8...H5jF",
    amount: "0.85 SOL",
    status: "Allowed",
    time: "34 min ago",
    reason: "Transaction passed the configured security policies.",
  },
  {
    id: "EV-004",
    type: "Unknown program interaction",
    wallet: "2vR4...P8kM",
    amount: "3.20 SOL",
    status: "Flagged",
    time: "1 hour ago",
    reason: "Program is not included in the trusted program list.",
  },
];

function StatusBadge({ status }: { status: EnforcementEvent["status"] }) {
  const styles = {
    Blocked: "bg-danger-muted text-danger",
    Allowed: "bg-success-muted text-success",
    Flagged: "bg-warning-muted text-warning",
  };

  const icons = {
    Blocked: X,
    Allowed: Check,
    Flagged: AlertTriangle,
  };

  const Icon = icons[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${styles[status]}`}
    >
      <Icon size={12} />
      {status}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: Policy["severity"] }) {
  const styles = {
    Critical: "text-danger bg-danger-muted",
    High: "text-warning bg-warning-muted",
    Medium: "text-info bg-info-muted",
  };

  return (
    <span className={`rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${styles[severity]}`}>
      {severity}
    </span>
  );
}

export default function VaultPage() {
  const [policies, setPolicies] = useState(initialPolicies);
  const [events, setEvents] = useState(initialEvents);
  const [threshold, setThreshold] = useState("10");
  const [saved, setSaved] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const activePolicies = policies.filter((policy) => policy.enabled).length;

  const togglePolicy = (id: string) => {
    setPolicies((current) =>
      current.map((policy) =>
        policy.id === id ? { ...policy, enabled: !policy.enabled } : policy
      )
    );
    setSaved(false);
  };

  const saveConfiguration = () => {
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  const simulateEnforcement = () => {
    const newEvent: EnforcementEvent = {
      id: `EV-${String(events.length + 1).padStart(3, "0")}`,
      type: "Suspicious transaction simulation",
      wallet: "8pL2...M7xQ",
      amount: "15.00 SOL",
      status: "Blocked",
      time: "Just now",
      reason: "Transaction exceeded the configured security threshold.",
    };

    setEvents((current) => [newEvent, ...current]);
  };

  const resetConfiguration = () => {
    setPolicies(initialPolicies);
    setThreshold("10");
    setConfirmReset(false);
    setSaved(false);
  };

  const displayedEvents = showAllEvents ? events : events.slice(0, 4);

  return (
    <div className="w-full min-w-0 space-y-9 overflow-x-clip">
      {/* Page heading */}
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="eyebrow mb-3 flex items-center gap-2">
            <LockKeyhole size={13} />
            SECURITY CONFIGURATION
          </div>
          <h1 className="editorial-title text-3xl font-semibold tracking-tight sm:text-4xl">
            Guardrail vault
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-foreground-muted">
            Configure transaction protection policies and review enforcement
            decisions across your protected wallet.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
            <span className="h-2 w-2 rounded-full bg-success" />
            Devnet preview
          </span>
        </div>
      </section>

      {/* Vault overview */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border-t-2 border-foreground py-4">
          <div className="flex items-center justify-between">
            <span className="eyebrow">VAULT STATUS</span>
            <ShieldCheck size={17} className="text-success" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-2xl font-semibold tracking-tight">Active</span>
            <span className="rounded bg-success-muted px-2 py-1 text-[10px] font-semibold uppercase text-success">
              Protected
            </span>
          </div>
          <p className="mt-2 text-xs text-foreground-muted">
            Demo protection environment
          </p>
        </div>

        <div className="border-t border-border py-4">
          <div className="flex items-center justify-between">
            <span className="eyebrow">PROTECTED ASSETS</span>
            <Wallet size={17} className="text-foreground-muted" />
          </div>
          <p className="mt-3 font-data text-2xl font-semibold">245.80 SOL</p>
          <p className="mt-2 text-xs text-foreground-muted">
            Example vault balance
          </p>
        </div>

        <div className="border-t border-border py-4">
          <div className="flex items-center justify-between">
            <span className="eyebrow">ACTIVE POLICIES</span>
            <Settings2 size={17} className="text-foreground-muted" />
          </div>
          <p className="mt-3 font-data text-2xl font-semibold">
            {activePolicies}
            <span className="ml-1 text-sm font-normal text-foreground-muted">
              / {policies.length}
            </span>
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Security rules enabled
          </p>
        </div>

        <div className="border-t border-border py-4">
          <div className="flex items-center justify-between">
            <span className="eyebrow">BLOCKED EVENTS</span>
            <ShieldAlert size={17} className="text-danger" />
          </div>
          <p className="mt-3 font-data text-2xl font-semibold">
            {events.filter((event) => event.status === "Blocked").length}
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Simulated enforcement events
          </p>
        </div>
      </section>

      {/* Main content */}
      <section className="grid min-w-0 grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.85fr)]">
        {/* Policy configuration */}
        <div className="min-w-0 space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <div className="eyebrow mb-2">01 / ACCESS CONTROL</div>
              <h2 className="text-xl font-semibold tracking-tight">
                Security policies
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">
                Enable or disable individual transaction protection rules.
              </p>
            </div>
            <span className="text-xs text-foreground-muted">
              {activePolicies} of {policies.length} enabled
            </span>
          </div>

          <div className="divide-y divide-border border-y border-border">
            {policies.map((policy) => (
              <div
                key={policy.id}
                className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded ${
                      policy.enabled
                        ? "bg-primary-muted text-foreground"
                        : "bg-surface-active text-foreground-muted"
                    }`}
                  >
                    <ShieldCheck size={17} />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">
                        {policy.title}
                      </h3>
                      <SeverityBadge severity={policy.severity} />
                    </div>
                    <p className="mt-1 max-w-xl text-xs leading-5 text-foreground-muted">
                      {policy.description}
                    </p>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wider text-foreground-faint">
                      {policy.category}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={policy.enabled}
                  aria-label={`Toggle ${policy.title}`}
                  onClick={() => togglePolicy(policy.id)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    policy.enabled ? "bg-foreground" : "bg-border"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full transition-all ${
                      policy.enabled
                        ? "left-6 bg-primary"
                        : "left-1 bg-surface"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          {/* Transaction threshold */}
          <div className="border border-border bg-surface p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-warning-muted text-warning">
                <Activity size={17} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">
                  Transaction value threshold
                </h3>
                <p className="mt-1 text-xs leading-5 text-foreground-muted">
                  Set the maximum SOL amount before additional verification is
                  required.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="threshold"
                  className="mb-2 block text-xs font-medium text-foreground-secondary"
                >
                  Maximum transaction value
                </label>
                <div className="flex items-center border border-border bg-background px-3 focus-within:border-foreground">
                  <input
                    id="threshold"
                    type="number"
                    min="0.1"
                    max="100000"
                    step="0.1"
                    value={threshold}
                    onChange={(event) => {
                      setThreshold(event.target.value);
                      setSaved(false);
                    }}
                    className="h-11 w-full bg-transparent font-data text-sm outline-none"
                  />
                  <span className="text-xs font-semibold text-foreground-muted">
                    SOL
                  </span>
                </div>
              </div>

              <p className="pb-3 text-[11px] text-foreground-muted sm:max-w-[180px]">
                Transactions above this value will require additional checks.
              </p>
            </div>
          </div>

          {/* Save actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-1 py-2 text-xs text-foreground-muted transition-colors hover:text-foreground"
            >
              <RefreshCw size={13} />
              Reset configuration
            </button>

            <button
              type="button"
              onClick={saveConfiguration}
              disabled={!threshold || Number(threshold) <= 0}
              className="inline-flex items-center gap-2 rounded bg-foreground px-5 py-3 text-xs font-semibold text-background transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saved ? <Check size={14} /> : <LockKeyhole size={14} />}
              {saved ? "Configuration saved" : "Save configuration"}
            </button>
          </div>

          {saved && (
            <p className="flex items-center gap-2 text-xs text-success">
              <Check size={13} />
              Demo configuration updated successfully.
            </p>
          )}
        </div>

        {/* Vault side panel */}
        <aside className="min-w-0 space-y-6">
          <div className="overflow-hidden border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <div className="eyebrow mb-1">VAULT OVERVIEW</div>
                <h3 className="text-sm font-semibold">Protected wallet</h3>
              </div>
              <ShieldCheck size={19} className="text-success" />
            </div>

            <div className="space-y-5 p-5">
              <div>
                <p className="text-xs text-foreground-muted">Vault address</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="font-data text-xs font-medium">
                    8xQm...4pLz
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      navigator.clipboard?.writeText(
                        "8xQm7vR2nK9wP3dF6aT1sL5zB8cH4pLz"
                      )
                    }
                    className="text-[10px] text-foreground-muted hover:text-foreground"
                  >
                    Copy address
                  </button>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-foreground-muted">
                    Protection coverage
                  </span>
                  <span className="font-data text-sm font-semibold">
                    {Math.round((activePolicies / policies.length) * 100)}%
                  </span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-active">
                  <div
                    className="h-full rounded-full bg-primary-strong transition-all"
                    style={{
                      width: `${(activePolicies / policies.length) * 100}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[10px] text-foreground-muted">
                  Based on enabled demo policies
                </p>
              </div>

              <div className="border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-foreground-muted">
                    Network
                  </span>
                  <span className="text-xs font-medium">Solana Devnet</span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-foreground-muted">
                    Enforcement mode
                  </span>
                  <span className="rounded bg-warning-muted px-2 py-1 text-[10px] font-semibold text-warning">
                    Simulation
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Enforcement flow */}
          <div className="border border-border p-5">
            <div className="eyebrow mb-2">HOW IT WORKS</div>
            <h3 className="text-sm font-semibold">Enforcement pipeline</h3>

            <div className="mt-5 space-y-0">
              {[
                {
                  number: "01",
                  title: "Transaction received",
                  description: "A wallet submits a transaction.",
                },
                {
                  number: "02",
                  title: "Policy evaluation",
                  description: "Security rules evaluate transaction context.",
                },
                {
                  number: "03",
                  title: "Enforcement decision",
                  description: "Allow, flag, or block based on policy.",
                },
              ].map((step, index) => (
                <div key={step.number} className="relative flex gap-3 pb-5 last:pb-0">
                  <div className="relative flex flex-col items-center">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-active font-data text-[10px] font-semibold">
                      {step.number}
                    </span>
                    {index !== 2 && (
                      <span className="absolute top-7 h-full w-px bg-border" />
                    )}
                  </div>
                  <div className="min-w-0 pb-1">
                    <p className="text-xs font-semibold">{step.title}</p>
                    <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                      {step.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Demo action */}
          <div className="border border-border bg-background-elevated p-5">
            <div className="flex items-start gap-3">
              <Info size={16} className="mt-0.5 shrink-0 text-info" />
              <div>
                <h3 className="text-xs font-semibold">Test enforcement</h3>
                <p className="mt-1 text-[11px] leading-5 text-foreground-muted">
                  Generate a simulated suspicious transaction to see how the
                  vault records an enforcement decision.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={simulateEnforcement}
              className="mt-4 flex w-full items-center justify-center gap-2 border border-border bg-surface px-4 py-2.5 text-xs font-semibold transition-colors hover:bg-surface-hover"
            >
              Simulate blocked transaction
              <ArrowUpRight size={13} />
            </button>
          </div>
        </aside>
      </section>

      {/* Enforcement history */}
      <section className="min-w-0 space-y-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="eyebrow mb-2">02 / AUDIT TRAIL</div>
            <h2 className="text-xl font-semibold tracking-tight">
              Recent enforcement
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Transaction decisions recorded by the demo vault environment.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-foreground-muted">
            <Clock3 size={13} />
            Latest events first
          </span>
        </div>

        <div className="overflow-x-auto border-y border-border">
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-b border-border text-[10px] uppercase tracking-wider text-foreground-faint">
                <th className="py-3 pr-4 font-medium">Event</th>
                <th className="px-4 py-3 font-medium">Wallet</th>
                <th className="px-4 py-3 font-medium">Value</th>
                <th className="px-4 py-3 font-medium">Decision</th>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="py-3 pl-4 text-right font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {displayedEvents.map((event) => (
                <tr
                  key={event.id}
                  className="border-b border-border-subtle last:border-0"
                >
                  <td className="py-4 pr-4">
                    <p className="text-xs font-medium">{event.type}</p>
                    <p className="mt-1 font-data text-[10px] text-foreground-faint">
                      {event.id}
                    </p>
                  </td>
                  <td className="px-4 py-4 font-data text-xs text-foreground-secondary">
                    {event.wallet}
                  </td>
                  <td className="px-4 py-4 font-data text-xs">
                    {event.amount}
                  </td>
                  <td className="px-4 py-4">
                    <StatusBadge status={event.status} />
                  </td>
                  <td className="px-4 py-4 text-xs text-foreground-muted">
                    {event.time}
                  </td>
                  <td className="py-4 pl-4 text-right">
                    <button
                      type="button"
                      title={event.reason}
                      onClick={() => window.alert(event.reason)}
                      className="inline-flex items-center gap-1 text-xs text-foreground-muted transition-colors hover:text-foreground"
                    >
                      Inspect
                      <ChevronRight size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {events.length > 4 && (
          <button
            type="button"
            onClick={() => setShowAllEvents((value) => !value)}
            className="inline-flex items-center gap-2 text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground"
          >
            {showAllEvents ? "Show less" : "View all events"}
            <ChevronRight
              size={13}
              className={showAllEvents ? "rotate-90" : ""}
            />
          </button>
        )}
      </section>

      {/* Disclaimer */}
      <div className="flex items-start gap-3 border-t border-border pt-5">
        <Info size={15} className="mt-0.5 shrink-0 text-foreground-muted" />
        <p className="max-w-3xl text-[11px] leading-5 text-foreground-muted">
          This page currently uses simulated vault data and local interface
          state. Policy changes, wallet balances, and enforcement decisions are
          not submitted to or enforced by an on-chain smart contract.
        </p>
      </div>

      {/* Reset confirmation */}
      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm border border-border bg-surface p-6 shadow-xl">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-warning-muted text-warning">
              <RefreshCw size={18} />
            </div>
            <h3 className="mt-4 text-base font-semibold">
              Reset configuration?
            </h3>
            <p className="mt-2 text-sm leading-6 text-foreground-muted">
              All policy toggles and transaction thresholds will return to
              their initial demo values.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2.5 text-xs font-medium text-foreground-secondary hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={resetConfiguration}
                className="bg-foreground px-4 py-2.5 text-xs font-semibold text-background hover:opacity-85"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
