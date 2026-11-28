"use client";

import { AlertTriangle, LoaderCircle, LogOut, Wallet } from "lucide-react";

interface WalletConnectBarProps {
  connected: boolean;
  connecting: boolean;
  publicKey: string | null;
  walletName: string | null;
  availableWallets: string[];
  error: string | null;
  onConnect: (preferredName?: string) => void;
  onDisconnect: () => void;
}

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function WalletConnectBar({
  connected,
  connecting,
  publicKey,
  walletName,
  availableWallets,
  error,
  onConnect,
  onDisconnect,
}: WalletConnectBarProps) {
  return (
    <div className="rounded-lg border border-border bg-background-elevated p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-muted text-foreground">
            <Wallet size={17} />
          </div>
          <div>
            <p className="text-xs font-semibold text-foreground">
              Solana Wallet Adapter
            </p>
            {connected && publicKey ? (
              <p className="mt-0.5 font-mono text-[11px] text-success">
                Connected ({walletName}): {shortenAddress(publicKey)}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-foreground-muted">
                {availableWallets.length > 0
                  ? `Detected: ${availableWallets.join(", ")}`
                  : "Connect Phantom, Solflare, or Backpack to execute guarded transactions"}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <LogOut size={13} />
              Disconnect
            </button>
          ) : availableWallets.length > 1 ? (
            availableWallets.map((name) => (
              <button
                key={name}
                type="button"
                disabled={connecting}
                onClick={() => onConnect(name)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:opacity-60"
              >
                {connecting ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Wallet size={13} />
                )}
                Connect {name}
              </button>
            ))
          ) : (
            <button
              type="button"
              disabled={connecting}
              onClick={() => onConnect()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:opacity-60"
            >
              {connecting ? (
                <>
                  <LoaderCircle size={13} className="animate-spin" />
                  Connecting...
                </>
              ) : (
                <>
                  <Wallet size={13} />
                  Connect Wallet
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-2 text-xs text-danger">
          <AlertTriangle size={13} />
          {error}
        </p>
      )}
    </div>
  );
}
