import type {
  ParsedInstruction,
  ParsedTransactionWithMeta,
  PartiallyDecodedInstruction,
} from "@solana/web3.js";
import { PublicKey } from "@solana/web3.js";
import { HELIUS_API_BASE_URL } from "@/constants/network.constants";
import {
  getSolanaConnection,
  parseSolanaPublicKey,
    getSolanaFallbackConnection,
} from "@/lib/solana/connection";
import type { SolanaNetwork, Transfer } from "@/types/common.types";

const HELIUS_REQUEST_TIMEOUT_MS = 8000;

interface HeliusNativeTransfer {
  fromUserAccount?: string | null;
  toUserAccount?: string | null;
  amount?: number;
}

interface HeliusTokenTransfer {
  fromUserAccount?: string | null;
  toUserAccount?: string | null;
  fromTokenAccount?: string | null;
  toTokenAccount?: string | null;
  tokenAmount?: number;
  mint?: string | null;
}

interface HeliusTokenBalanceChange {
  userAccount?: string;
  tokenAccount?: string;
  mint?: string;
  rawTokenAmount?: {
    tokenAmount?: string;
    decimals?: number;
  };
}

interface HeliusAccountData {
  account?: string;
  tokenBalanceChanges?: HeliusTokenBalanceChange[];
}

interface HeliusEnhancedTransaction {
  signature: string;
  timestamp: number;
  transactionError?: unknown;
  nativeTransfers?: HeliusNativeTransfer[];
  tokenTransfers?: HeliusTokenTransfer[];
  accountData?: HeliusAccountData[];
}

// ===== Public types (kontrak lama dipertahankan) =====

export interface FetchTransfersOptions {
  limit?: number;
}
export interface FetchTransfersResult {
  transfers: Transfer[];
  provider: "helius" | "alchemy" | "solana-rpc";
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

// ===== Helpers =====

function getHeliusEnhancedTransactionsBaseUrl(network: SolanaNetwork): string {
  const override = process.env.HELIUS_API_BASE_URL?.trim();
  if (override) {
    return override.replace(/\/$/, "");
  }
  return HELIUS_API_BASE_URL[network];
}

function isParsedInstruction(
  ix: ParsedInstruction | PartiallyDecodedInstruction
): ix is ParsedInstruction {
  return "parsed" in ix && typeof ix.parsed === "object" && ix.parsed !== null;
}

function extractRawTokenAmountFromAccountData(
  tx: HeliusEnhancedTransaction,
  mint: string,
  toUserAccount: string
): number | null {
  if (!tx.accountData) return null;
  for (const entry of tx.accountData) {
    for (const change of entry.tokenBalanceChanges ?? []) {
      if (
        change.mint === mint &&
        change.userAccount === toUserAccount &&
        change.rawTokenAmount?.tokenAmount
      ) {
        const parsed = Number(change.rawTokenAmount.tokenAmount);
        if (Number.isFinite(parsed) && parsed > 0) {
          return Math.trunc(parsed);
        }
      }
    }
  }
  return null;
}

/**
 * Parses Helius Enhanced Transaction objects into normalized Transfer records.
 * Native SOL amounts from Helius are already in integer lamports.
 *
 * NOTE: Signature & return type dipertahankan (Transfer[]) untuk backward compatibility.
 * Gunakan `parseHeliusTransactionsWithMeta` bila butuh `earliestObservedAt`.
 */
export function parseHeliusTransactions(
  transactions: HeliusEnhancedTransaction[]
): Transfer[] {
  return parseHeliusTransactionsWithMeta(transactions).transfers;
}

/**
 * Sama seperti `parseHeliusTransactions`, tapi juga mengembalikan
 * `earliestObservedAt` dari batch transaksi.
 */
export function parseHeliusTransactionsWithMeta(
  transactions: HeliusEnhancedTransaction[]
): { transfers: Transfer[]; earliestObservedAt?: string } {
  const transfers: Transfer[] = [];
  let earliestEpochMs: number | null = null;

  for (const tx of transactions) {
    if (tx.transactionError) continue;

    const timestamp = tx.timestamp
      ? new Date(tx.timestamp * 1000).toISOString()
      : new Date(0).toISOString();

    const epochMs = Date.parse(timestamp);
    if (
      !Number.isNaN(epochMs) &&
      (earliestEpochMs === null || epochMs < earliestEpochMs)
    ) {
      earliestEpochMs = epochMs;
    }

    for (const nt of tx.nativeTransfers ?? []) {
      if (
        nt.fromUserAccount &&
        nt.toUserAccount &&
        typeof nt.amount === "number" &&
        nt.amount > 0 &&
        nt.fromUserAccount !== nt.toUserAccount
      ) {
        transfers.push({
          signature: tx.signature,
          fromAddress: nt.fromUserAccount,
          toAddress: nt.toUserAccount,
          amount: Math.trunc(nt.amount),
          mint: null,
          timestamp,
        });
      }
    }

    for (const tt of tx.tokenTransfers ?? []) {
      const from = tt.fromUserAccount ?? tt.fromTokenAccount;
      const to = tt.toUserAccount ?? tt.toTokenAccount;
      const mint = tt.mint ?? null;
      if (!from || !to || !mint || from === to) continue;

      const rawFromAccountData = tt.toUserAccount
        ? extractRawTokenAmountFromAccountData(tx, mint, tt.toUserAccount)
        : null;
      const fallbackAmount =
        typeof tt.tokenAmount === "number" && Number.isFinite(tt.tokenAmount)
          ? Math.round(tt.tokenAmount)
          : 0;
      const amount = rawFromAccountData ?? fallbackAmount;

      if (amount > 0) {
        transfers.push({
          signature: tx.signature,
          fromAddress: from,
          toAddress: to,
          amount,
          mint,
          timestamp,
        });
      }
    }
  }

  return {
    transfers,
    earliestObservedAt:
      earliestEpochMs !== null
        ? new Date(earliestEpochMs).toISOString()
        : undefined,
  };
}

/**
 * Strictly parses Solana RPC `ParsedTransactionWithMeta` instructions and inner instructions.
 * Never infers transfers solely from `accountKeys`.
 */
export function parseSolanaRpcTransaction(
  signature: string,
  tx: ParsedTransactionWithMeta
): Transfer[] {
  if (!tx.meta || tx.meta.err) return [];

  const transfers: Transfer[] = [];
  const timestamp = tx.blockTime
    ? new Date(tx.blockTime * 1000).toISOString()
    : new Date(0).toISOString();

  const tokenAccountInfo = new Map<string, { owner: string; mint: string }>();
  const accountKeys = tx.transaction.message.accountKeys;
  for (const tb of [
    ...(tx.meta.preTokenBalances ?? []),
    ...(tx.meta.postTokenBalances ?? []),
  ]) {
    const tokenAccountKey = accountKeys[tb.accountIndex]?.pubkey?.toBase58();
    if (tokenAccountKey && tb.owner && tb.mint) {
      tokenAccountInfo.set(tokenAccountKey, {
        owner: tb.owner,
        mint: tb.mint,
      });
    }
  }

  const allInstructions: Array<
    ParsedInstruction | PartiallyDecodedInstruction
  > = [
    ...tx.transaction.message.instructions,
    ...(tx.meta.innerInstructions ?? []).flatMap((inner) => inner.instructions),
  ];

  for (const ix of allInstructions) {
    if (!isParsedInstruction(ix)) continue;
    const info = ix.parsed?.info as Record<string, unknown> | undefined;
    const type = ix.parsed?.type as string | undefined;
    if (!info || !type) continue;

    if (
      ix.program === "system" &&
      (type === "transfer" || type === "transferWithSeed")
    ) {
      const source = typeof info.source === "string" ? info.source : null;
      const destination =
        typeof info.destination === "string" ? info.destination : null;
      const lamports =
        typeof info.lamports === "number" ? Math.trunc(info.lamports) : 0;

      if (source && destination && lamports > 0 && source !== destination) {
        transfers.push({
          signature,
          fromAddress: source,
          toAddress: destination,
          amount: lamports,
          mint: null,
          timestamp,
        });
      }
      continue;
    }

    if (
      (ix.program === "spl-token" || ix.program === "spl-token-2022") &&
      (type === "transfer" || type === "transferChecked")
    ) {
      const sourceAccount =
        typeof info.source === "string" ? info.source : null;
      const destAccount =
        typeof info.destination === "string" ? info.destination : null;
      if (!sourceAccount || !destAccount) continue;

      const sourceMeta = tokenAccountInfo.get(sourceAccount);
      const destMeta = tokenAccountInfo.get(destAccount);
      const fromAddress =
        sourceMeta?.owner ??
        (typeof info.authority === "string" ? info.authority : sourceAccount);
      const toAddress = destMeta?.owner ?? destAccount;
      const mint =
        (typeof info.mint === "string" ? info.mint : null) ??
        destMeta?.mint ??
        sourceMeta?.mint ??
        null;

      let rawAmount = 0;
      if (typeof info.amount === "string") {
        rawAmount = Math.trunc(Number(info.amount));
      } else if (
        info.tokenAmount &&
        typeof (info.tokenAmount as Record<string, unknown>).amount === "string"
      ) {
        rawAmount = Math.trunc(
          Number((info.tokenAmount as Record<string, unknown>).amount)
        );
      }

      if (
        fromAddress &&
        toAddress &&
        fromAddress !== toAddress &&
        rawAmount > 0 &&
        mint
      ) {
        transfers.push({
          signature,
          fromAddress,
          toAddress,
          amount: rawAmount,
          mint,
          timestamp,
        });
      }
    }
  }

  return transfers;
}

// ===== Helius fetch (dua varian: array-only & with-meta) =====

/**
 * Fetch + parse dari Helius Enhanced Transactions API.
 * Return: Transfer[] — signature lama dipertahankan.
 */
async function fetchTransfersFromHelius(
  address: string,
  network: SolanaNetwork,
  apiKey: string,
  limit: number
): Promise<Transfer[]> {
  const result = await fetchTransfersFromHeliusWithMeta(
    address,
    network,
    apiKey,
    limit
  );
  return result.transfers;
}

/**
 * Varian internal: sama seperti `fetchTransfersFromHelius`,
 * tapi mengembalikan metadata (`observedSignatureCount`, `earliestObservedAt`)
 * yang dibutuhkan `fetchHeliusTransfers`.
 */
async function fetchTransfersFromHeliusWithMeta(
  address: string,
  network: SolanaNetwork,
  apiKey: string,
  limit: number
): Promise<{
  transfers: Transfer[];
  observedSignatureCount: number;
  earliestObservedAt?: string;
}> {
  const baseUrl = getHeliusEnhancedTransactionsBaseUrl(network);
  const url = `${baseUrl}/v0/addresses/${encodeURIComponent(
    address
  )}/transactions?api-key=${encodeURIComponent(apiKey)}&limit=${limit}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    HELIUS_REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(
        `Helius API error (${response.status}): ${response.statusText}`
      );
    }

    const payload = (await response.json()) as unknown;
    if (!Array.isArray(payload)) {
      throw new Error("Unexpected Helius response payload");
    }

    const items = payload as HeliusEnhancedTransaction[];
    const parsed = parseHeliusTransactionsWithMeta(items);

    return {
      transfers: parsed.transfers,
      observedSignatureCount: items.length,
      earliestObservedAt: parsed.earliestObservedAt,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchTransfersFromSolanaRpc(
  address: string,
  network: SolanaNetwork,
  limit: number
): Promise<Transfer[]> {
 const connection = getSolanaFallbackConnection(network);
  const pubkey = new PublicKey(address);
  const sigInfos = await connection.getSignaturesForAddress(pubkey, { limit });

  const validSigs = sigInfos
    .filter((item) => item.err === null)
    .map((item) => item.signature);

  if (validSigs.length === 0) return [];

  const parsedTxs = await connection.getParsedTransactions(validSigs, {
    maxSupportedTransactionVersion: 0,
  });

  const transfers: Transfer[] = [];
  for (let i = 0; i < validSigs.length; i++) {
    const tx = parsedTxs[i];
    if (!tx) continue;
    transfers.push(...parseSolanaRpcTransaction(validSigs[i], tx));
  }
  return transfers;
}

// ===== Public API #1: fetchWalletTransfers (kontrak lama, TIDAK berubah) =====

/**
 * Fetches parsed SOL and SPL token transfers for a wallet address on a specific Solana network.
 * Uses Helius Enhanced Transactions API when `HELIUS_API_KEY` is configured on the server,
 * falling back to Solana RPC `getParsedTransactions` when Helius is unconfigured.
 */
export async function fetchWalletTransfers(
  address: string,
  network: SolanaNetwork,
  options: FetchTransfersOptions = {}
): Promise<FetchTransfersResult> {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
  const heliusApiKey = process.env.HELIUS_API_KEY;
  const fallbackProvider =
  network === "mainnet-beta" &&
  Boolean(process.env.SOLANA_FALLBACK_RPC_URL?.trim())
    ? "alchemy"
    : "solana-rpc";

  if (heliusApiKey) {
    try {
      const transfers = await fetchTransfersFromHelius(
        address,
        network,
        heliusApiKey,
        limit
      );
      return { transfers, provider: "helius" };
    } catch (heliusError) {
      try {
        const transfers = await fetchTransfersFromSolanaRpc(
          address,
          network,
          limit
        );
        return { transfers, provider: fallbackProvider };
            } catch (rpcError) {
        const heliusMessage =
          heliusError instanceof Error
            ? heliusError.message
            : String(heliusError);

        const rpcMessage =
          rpcError instanceof Error
            ? rpcError.message
            : String(rpcError);

        throw new Error(
          `Helius failed: ${heliusMessage}. Solana RPC fallback failed: ${rpcMessage}`
        );
      }
    }
  }

  const transfers = await fetchTransfersFromSolanaRpc(address, network, limit);
  return { transfers, provider: fallbackProvider };
}

// ===== Public API #2: fetchHeliusTransfers (fitur file 2) =====

async function fetchRpcSignatureFallback(
  walletAddress: string,
  network: SolanaNetwork,
  limit: number,
  heliusReason: string
): Promise<HeliusHistoryResult> {
  try {
    const connection = getSolanaConnection(network);
    const pubkey = parseSolanaPublicKey(walletAddress);
    const signatures = await connection.getSignaturesForAddress(pubkey, {
      limit,
    });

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
    throw new Error(
      "fetchHeliusTransfers may only be executed on the server."
    );
  }

  const { walletAddress, network, limit = 25 } = params;
  const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const apiKey = process.env.HELIUS_API_KEY?.trim();

  if (apiKey) {
    try {
      const result = await fetchTransfersFromHeliusWithMeta(
        walletAddress,
        network,
        apiKey,
        boundedLimit
      );
      return {
        status: "live",
        source: "helius",
        transfers: result.transfers,
        observedSignatureCount: result.observedSignatureCount,
        earliestObservedAt: result.earliestObservedAt,
      };
    } catch (err) {
      const heliusErrMsg =
        err instanceof Error ? err.message : "Helius API request failed.";
      return fetchRpcSignatureFallback(
        walletAddress,
        network,
        boundedLimit,
        heliusErrMsg
      );
    }
  }

  return fetchRpcSignatureFallback(
    walletAddress,
    network,
    boundedLimit,
    "HELIUS_API_KEY is not configured."
  );
}