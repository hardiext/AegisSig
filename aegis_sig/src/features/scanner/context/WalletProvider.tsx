"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Transaction } from "@solana/web3.js";
import {
  detectAvailableWallets,
  getWalletProviderByName,
  type SolanaWalletProvider,
} from "@/features/scanner/services/wallet-adapter.service";
import type { WalletAdapterState } from "@/features/scanner/types/scanner-ui.types";

const AUTO_CONNECT_STORAGE_KEY = "aegissig:wallet:autoconnect";
const PROVIDER_STORAGE_KEY = "aegissig:wallet:provider";
const AUTO_CONNECT_RETRY_DELAYS_MS = [0, 150, 400, 800, 1400];

export interface WalletContextValue extends WalletAdapterState {
  connect: (preferredName?: string) => Promise<string | null>;
  disconnect: () => Promise<void>;
  signTransaction: (transaction: Transaction) => Promise<Transaction>;
  signAllTransactions: (transactions: Transaction[]) => Promise<Transaction[]>;
  refreshWallets: () => void;
}

export const WalletContext = createContext<WalletContextValue | null>(null);

function extractPublicKeyBase58(candidate: unknown): string | null {
  if (
    candidate &&
    typeof candidate === "object" &&
    "toBase58" in candidate &&
    typeof (candidate as { toBase58?: unknown }).toBase58 === "function"
  ) {
    try {
      return (candidate as { toBase58(): string }).toBase58();
    } catch {
      return null;
    }
  }
  return null;
}

function persistAutoConnect(providerName: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTO_CONNECT_STORAGE_KEY, "1");
    window.localStorage.setItem(PROVIDER_STORAGE_KEY, providerName);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearPersistedAutoConnect(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTO_CONNECT_STORAGE_KEY);
    window.localStorage.removeItem(PROVIDER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function useWalletStateEngine(enabled = true): WalletContextValue {
  const providerRef = useRef<SolanaWalletProvider | null>(null);
  const manualActionRef = useRef(false);
  const [state, setState] = useState<WalletAdapterState>({
    connected: false,
    connecting: false,
    publicKey: null,
    walletName: null,
    availableWallets: [],
    error: null,
  });

  const refreshWallets = useCallback(() => {
    if (!enabled) return;
    const detected = detectAvailableWallets();
    const names = detected.map((w) => w.name);
    setState((prev) => {
      if (
        prev.availableWallets.length === names.length &&
        prev.availableWallets.every((n, i) => n === names[i])
      ) {
        return prev;
      }
      return {
        ...prev,
        availableWallets: names,
      };
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    refreshWallets();
    const timer = window.setTimeout(refreshWallets, 500);
    return () => window.clearTimeout(timer);
  }, [enabled, refreshWallets]);

  // Silent auto-reconnect (onlyIfTrusted: true) across reloads
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let shouldAutoConnect = false;
    let savedProvider: string | undefined;
    try {
      shouldAutoConnect =
        window.localStorage.getItem(AUTO_CONNECT_STORAGE_KEY) === "1";
      savedProvider =
        window.localStorage.getItem(PROVIDER_STORAGE_KEY) ?? undefined;
    } catch {
      shouldAutoConnect = false;
    }

    if (!shouldAutoConnect || state.connected || providerRef.current) {
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const attemptSilentConnect = async (attemptIdx: number) => {
      if (cancelled || manualActionRef.current || providerRef.current) {
        return;
      }

      refreshWallets();
      const detected = getWalletProviderByName(savedProvider);
      if (!detected) {
        return;
      }

      try {
        const response = await detected.provider.connect({
          onlyIfTrusted: true,
        });
        if (cancelled || manualActionRef.current) {
          return;
        }

        const pubkeyStr =
          extractPublicKeyBase58(response?.publicKey) ??
          extractPublicKeyBase58(detected.provider.publicKey);

        if (!pubkeyStr) {
          return;
        }

        providerRef.current = detected.provider;
        persistAutoConnect(detected.name);
        setState((prev) => ({
          ...prev,
          connected: true,
          connecting: false,
          publicKey: pubkeyStr,
          walletName: detected.name,
          error: null,
        }));
      } catch {
        // Provider rejected silent connection (not trusted or locked); clear flag on final attempt
        if (attemptIdx >= AUTO_CONNECT_RETRY_DELAYS_MS.length - 1) {
          clearPersistedAutoConnect();
        }
      }
    };

    AUTO_CONNECT_RETRY_DELAYS_MS.forEach((delay, idx) => {
      const id = window.setTimeout(() => {
        void attemptSilentConnect(idx);
      }, delay);
      timers.push(id);
    });

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [enabled, refreshWallets, state.connected]);

  // Centralized single wallet event listener for disconnect & accountChanged
  useEffect(() => {
    if (!enabled) return;
    const provider = providerRef.current;
    if (!provider || !state.connected) {
      return;
    }

    const handleDisconnect = () => {
      providerRef.current = null;
      clearPersistedAutoConnect();
      setState((prev) => ({
        ...prev,
        connected: false,
        connecting: false,
        publicKey: null,
        walletName: null,
      }));
    };

    const handleAccountChanged = (nextPubkeyArg?: unknown) => {
      const nextKey =
        extractPublicKeyBase58(nextPubkeyArg) ??
        extractPublicKeyBase58(provider.publicKey);

      if (!nextKey) {
        handleDisconnect();
        return;
      }

      setState((prev) => ({
        ...prev,
        publicKey: nextKey,
        error: null,
      }));
    };

    provider.on?.("disconnect", handleDisconnect);
    provider.on?.("accountChanged", handleAccountChanged);

    return () => {
      provider.removeListener?.("disconnect", handleDisconnect);
      provider.removeListener?.("accountChanged", handleAccountChanged);
    };
  }, [enabled, state.connected, state.walletName]);

  const connect = useCallback(
    async (preferredName?: string) => {
      if (!enabled) return null;
      manualActionRef.current = true;
      const detected = getWalletProviderByName(preferredName);
      if (!detected) {
        setState((prev) => ({
          ...prev,
          error:
            "No Solana browser wallet detected. Install Phantom, Solflare, or Backpack to sign transactions.",
        }));
        return null;
      }

      setState((prev) => ({
        ...prev,
        connecting: true,
        error: null,
      }));

      try {
        const response = await detected.provider.connect();
        const pubkeyStr =
          extractPublicKeyBase58(response?.publicKey) ??
          extractPublicKeyBase58(detected.provider.publicKey);

        if (!pubkeyStr) {
          throw new Error("Wallet connected without returning a public key.");
        }

        providerRef.current = detected.provider;
        persistAutoConnect(detected.name);
        setState((prev) => ({
          ...prev,
          connected: true,
          connecting: false,
          publicKey: pubkeyStr,
          walletName: detected.name,
          error: null,
        }));

        return pubkeyStr;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to connect wallet.";
        setState((prev) => ({
          ...prev,
          connecting: false,
          error: message,
        }));
        return null;
      }
    },
    [enabled],
  );

  const disconnect = useCallback(async () => {
    if (!enabled) return;
    manualActionRef.current = true;
    const provider = providerRef.current;
    try {
      if (provider) {
        await provider.disconnect();
      }
    } catch {
      // Ignore provider disconnect errors and clear local state
    } finally {
      providerRef.current = null;
      clearPersistedAutoConnect();
      setState((prev) => ({
        ...prev,
        connected: false,
        connecting: false,
        publicKey: null,
        walletName: null,
        error: null,
      }));
    }
  }, [enabled]);

  const signTransaction = useCallback(
    async (transaction: Transaction): Promise<Transaction> => {
      const provider = providerRef.current;
      if (!provider || !state.connected) {
        throw new Error("Connect a Solana wallet before signing.");
      }

      return provider.signTransaction(transaction);
    },
    [state.connected],
  );

  const signAllTransactions = useCallback(
    async (transactions: Transaction[]): Promise<Transaction[]> => {
      const provider = providerRef.current;
      if (!provider || !state.connected) {
        throw new Error("Connect a Solana wallet before signing.");
      }

      if (typeof provider.signAllTransactions === "function") {
        return provider.signAllTransactions(transactions);
      }

      const signed: Transaction[] = [];
      for (const tx of transactions) {
        signed.push(await provider.signTransaction(tx));
      }
      return signed;
    },
    [state.connected],
  );

  return {
    ...state,
    connect,
    disconnect,
    signTransaction,
    signAllTransactions,
    refreshWallets,
  };
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const value = useWalletStateEngine(true);

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function useWalletContext(): WalletContextValue | null {
  return useContext(WalletContext);
}
