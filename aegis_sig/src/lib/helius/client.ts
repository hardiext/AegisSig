import type { SolanaNetwork, Transfer } from "@/types/common.types";
import { getSolanaConnection, parseSolanaPublicKey } from "@/lib/solana/connection";

const HELIUS_REQUEST_TIMEOUT_MS = 8000;

interface HeliusNativeTransfer {
  fromUserAccount?: unknown;
  toUserAccount?: unknown;
  amount?: unknown;
}

interface HeliusTokenTransfer {
  fromUserAccount?: unknown;
  toUserAccount?: unknown;
  tokenAmount?: unknown;
  mint?: unknown;
}

interface HeliusEnhancedTransaction {
  signature?: unknown;
  timestamp?: unknown;
  nativeTransfers?: unknown;
  tokenTransfers?: unknown;
}

export interface HeliusHistoryResult {
  status: "live" | "unavailable";
  source: "helius" | "solana_rpc_fallback" | "unavailable";
  transfers: Transfer[];
  /** Number of recent transaction signatures observed on-chain (even if zero transfers parsed). */
  observedSignatureCount: number;
  earliestObservedAt?: string;
  error?: string;
}

function getHeliusEnhancedTransactionsBaseUrl(network: SolanaNetwork): string {
  const override = process.env.HELIUS_API_BASE_URL?.trim();
  if (override) {
    return override.replace(/\/$/, "");
  }

  return network === "devnet"
    ? "https://api-devnet.helius-rpc.com"
    : "https://api.helius-rpc.com";
}

function toIsoTimestamp(unixSeconds: unknown): string {
  if (typeof unixSeconds === "number" && Number.isFinite(unixSeconds) && unixSeconds > 0) {
    return new Date(unixSeconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function normalizeHeliusTransactions(
  items: HeliusEnhancedTransaction[],
): { transfers: Transfer[]; earliestObservedAt?: string } {
  const transfers: Transfer[] = [];
  let earliestEpochMs: number | null = null;

  for (const tx of items) {
    const signature = typeof tx.signature === "string" ? tx.signature : "";
    if (!signature) {
      continue;
    }

    const timestamp = toIsoTimestamp(tx.timestamp);
    const epochMs = Date.parse(timestamp);
    if (!Number.isNaN(epochMs) && (earliestEpochMs === null || epochMs < earliestEpochMs)) {
      earliestEpochMs = epochMs;
    }

    // Helius nativeTransfers.amount is in integer lamports (1 SOL = 1,000,000,000 lamports).
    if (Array.isArray(tx.nativeTransfers)) {
      for (const rawNative of tx.nativeTransfers) {
        const nativeTx = rawNative as HeliusNativeTransfer;
        const fromAddress =
          typeof nativeTx.fromUserAccount === "string" ? nativeTx.fromUserAccount : "";
        const toAddress =
          typeof nativeTx.toUserAccount === "string" ? nativeTx.toUserAccount : "";
        const rawAmount =
          typeof nativeTx.amount === "number" && Number.isFinite(nativeTx.amount)
            ? Math.trunc(nativeTx.amount)
            : 0;

        if (fromAddress && toAddress && rawAmount > 0) {
          transfers.push({
            signature,
            fromAddress,
            toAddress,
            amount: rawAmount,
            mint: null,
            timestamp,
          });
        }
      }
    }

    // Helius tokenTransfers.tokenAmount represents token UI amount for the associated mint.
    if (Array.isArray(tx.tokenTransfers)) {
      for (const rawToken of tx.tokenTransfers) {
        const tokenTx = rawToken as HeliusTokenTransfer;
        const fromAddress =
          typeof tokenTx.fromUserAccount === "string" ? tokenTx.fromUserAccount : "";
        const toAddress =
          typeof tokenTx.toUserAccount === "string" ? tokenTx.toUserAccount : "";
        const mint = typeof tokenTx.mint === "string" ? tokenTx.mint : null;
        const tokenAmount =
          typeof tokenTx.tokenAmount === "number" && Number.isFinite(tokenTx.tokenAmount)
            ? tokenTx.tokenAmount
            : 0;

        if (fromAddress && toAddress && mint && tokenAmount > 0) {
          transfers.push({
            signature,
            fromAddress,
            toAddress,
            amount: tokenAmount,
            mint,
            timestamp,
          });
        }
      }
    }
  }

  return {
    transfers,
    earliestObservedAt:
      earliestEpochMs !== null ? new Date(earliestEpochMs).toISOString() : undefined,
  };
}

/**
 * Server-only client for fetching parsed transaction history from Helius.
 * Falls back to basic Solana RPC signature metadata if Helius is unconfigured or unavailable,
 * without fabricating mock transactions.
 */
export async function fetchHeliusTransfers(params: {
  walletAddress: string;
  network: SolanaNetwork;
  limit?: number;
}): Promise<HeliusHistoryResult> {
  if (typeof window !== "undefined") {
    throw new Error("fetchHeliusTransfers may only be executed on the server.");
  }

  const { walletAddress, network, limit = 25 } = params;
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const apiKey = process.env.HELIUS_API_KEY?.trim();

  if (apiKey) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), HELIUS_REQUEST_TIMEOUT_MS);

    try {
      const baseUrl = getHeliusEnhancedTransactionsBaseUrl(network);
      const url = `${baseUrl}/v0/addresses/${encodeURIComponent(walletAddress)}/transactions?api-key=${encodeURIComponent(apiKey)}&limit=${boundedLimit}`;

      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Helius API returned HTTP ${response.status}.`);
      }

      const payload = (await response.json()) as unknown;
      if (!Array.isArray(payload)) {
        throw new Error("Unexpected Helius Enhanced Transactions payload.");
      }

      const normalized = normalizeHeliusTransactions(
        payload as HeliusEnhancedTransaction[],
      );

      return {
        status: "live",
        source: "helius",
        transfers: normalized.transfers,
        observedSignatureCount: payload.length,
        earliestObservedAt: normalized.earliestObservedAt,
      };
    } catch (err) {
      const heliusErrMsg =
        err instanceof Error ? err.message : "Helius API request failed.";

      return fetchRpcSignatureFallback(walletAddress, network, boundedLimit, heliusErrMsg);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return fetchRpcSignatureFallback(
    walletAddress,
    network,
    boundedLimit,
    "HELIUS_API_KEY is not configured.",
  );
}

async function fetchRpcSignatureFallback(
  walletAddress: string,
  network: SolanaNetwork,
  limit: number,
  heliusReason: string,
): Promise<HeliusHistoryResult> {
  try {
    const connection = getSolanaConnection(network);
    const pubkey = parseSolanaPublicKey(walletAddress);
    const signatures = await connection.getSignaturesForAddress(pubkey, { limit });

    let earliestBlockTime: number | null = null;
    for (const sig of signatures) {
      if (
        typeof sig.blockTime === "number" &&
        (earliestBlockTime === null || sig.blockTime < earliestBlockTime)
      ) {
        earliestBlockTime = sig.blockTime;
      }
    }

    return {
      status: "live",
      source: "solana_rpc_fallback",
      transfers: [],
      observedSignatureCount: signatures.length,
      earliestObservedAt:
        earliestBlockTime !== null
          ? new Date(earliestBlockTime * 1000).toISOString()
          : undefined,
      error: `Helius unavailable (${heliusReason}); used Solana RPC signature fallback without parsed transfers.`,
    };
  } catch (rpcErr) {
    const rpcErrMsg =
      rpcErr instanceof Error ? rpcErr.message : "Solana RPC fallback failed.";
    return {
      status: "unavailable",
      source: "unavailable",
      transfers: [],
      observedSignatureCount: 0,
      error: `Helius unavailable (${heliusReason}); RPC fallback also failed (${rpcErrMsg}).`,
    };
  }
}
