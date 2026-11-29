"use client";

import {
  useWalletContext,
  useWalletStateEngine,
} from "@/features/scanner/context/WalletProvider";

/**
 * Consumes the shared layout-level WalletProvider session, with a standalone
 * fallback if rendered outside the provider.
 */
export function useWalletAdapter() {
  const ctx = useWalletContext();
  const fallback = useWalletStateEngine(!ctx);
  return ctx ?? fallback;
}
