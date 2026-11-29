"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Transaction } from "@solana/web3.js";
import {
  detectAvailableWallets,
  getWalletProviderByName,
  type SolanaWalletProvider,
} from "@/features/scanner/services/wallet-adapter.service";
import type { WalletAdapterState } from "@/features/scanner/types/scanner-ui.types";

export function useWalletAdapter() {
  const providerRef = useRef<SolanaWalletProvider | null>(null);
  const [state, setState] = useState<WalletAdapterState>({
    connected: false,
    connecting: false,
    publicKey: null,
    walletName: null,
    availableWallets: [],
    error: null,
  });

  const refreshWallets = useCallback(() => {
    const detected = detectAvailableWallets();
    setState((prev) => ({
      ...prev,
      availableWallets: detected.map((w) => w.name),
    }));
  }, []);

  useEffect(() => {
    refreshWallets();
    const timer = window.setTimeout(refreshWallets, 500);
    return () => window.clearTimeout(timer);
  }, [refreshWallets]);

  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || !state.connected) {
      return;
    }

    const handleDisconnect = () => {
      providerRef.current = null;
      setState((prev) => ({
        ...prev,
        connected: false,
        connecting: false,
        publicKey: null,
        walletName: null,
      }));
    };

    const handleAccountChanged = () => {
      const nextKey = provider.publicKey?.toBase58?.() ?? null;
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
  }, [state.connected]);

  const connect = useCallback(async (preferredName?: string) => {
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
        response?.publicKey?.toBase58?.() ??
        detected.provider.publicKey?.toBase58?.() ??
        null;

      if (!pubkeyStr) {
        throw new Error("Wallet connected without returning a public key.");
      }

      providerRef.current = detected.provider;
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
  }, []);

  const disconnect = useCallback(async () => {
    const provider = providerRef.current;
    try {
      if (provider) {
        await provider.disconnect();
      }
    } catch {
      // Ignore provider disconnect errors and clear local state
    } finally {
      providerRef.current = null;
      setState((prev) => ({
        ...prev,
        connected: false,
        connecting: false,
        publicKey: null,
        walletName: null,
        error: null,
      }));
    }
  }, []);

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

  return {
    ...state,
    connect,
    disconnect,
    signTransaction,
    refreshWallets,
  };
}
