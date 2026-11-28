import {
  fetchWalletTransfers,
  type FetchTransfersResult,
} from "@/lib/helius/client";
import type { GraphEdge, SolanaNetwork, Transfer } from "@/types/common.types";

export type WalletTransferFetcher = (
  address: string,
  network: SolanaNetwork,
  options?: { limit?: number }
) => Promise<FetchTransfersResult>;

export interface BuildGraphOptions {
  targetAddress: string;
  network: SolanaNetwork;
  maxHop1Funders?: number;
  maxHop2FundersPerNode?: number;
  txLimitPerWallet?: number;
  fetchTransfers?: WalletTransferFetcher;
}

export interface BuiltFundingGraph {
  targetAddress: string;
  hop1Addresses: string[];
  hop2Addresses: string[];
  fundingEdges: Array<GraphEdge & { hop: 1 | 2 }>;
  allTransfers: Transfer[];
  transfersByWallet: Map<string, Transfer[]>;
  providersUsed: Array<"helius" | "alchemy" | "solana-rpc">;
  partialFailures: string[];
}

const DEFAULT_MAX_HOP1 = 8;
const DEFAULT_MAX_HOP2_PER_NODE = 2;
const DEFAULT_TX_LIMIT = 25;
const CONCURRENCY_LIMIT = 2;

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    const batch = items.slice(i, i + limit);
    const batchResults = await Promise.all(batch.map(worker));
    results.push(...batchResults);
  }
  return results;
}

function selectTopIncomingSenders(
  transfers: Transfer[],
  recipientAddress: string,
  maxSenders: number,
  excludeAddresses: Set<string>
): Transfer[] {
  const incoming = transfers.filter(
    (t) =>
      t.toAddress === recipientAddress &&
      t.fromAddress !== recipientAddress &&
      !excludeAddresses.has(t.fromAddress)
  );

  // Sort most recent first so recent funding sources are prioritized
  const sorted = [...incoming].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)
  );

  // Keep up to `maxSenders` distinct senders, retaining all their edges among selected senders
  const chosenSenders = new Set<string>();
  for (const tx of sorted) {
    if (chosenSenders.size >= maxSenders) break;
    chosenSenders.add(tx.fromAddress);
  }

  return sorted.filter((tx) => chosenSenders.has(tx.fromAddress));
}

function deduplicateTransfers(transfers: Transfer[]): Transfer[] {
  const seen = new Set<string>();
  const unique: Transfer[] = [];
  for (const t of transfers) {
    const key = `${t.signature}:${t.fromAddress}:${t.toAddress}:${t.mint ?? "SOL"}:${t.amount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
  }
  return unique;
}

/**
 * Traverses incoming funding transfers up to 2 hops backwards from `targetAddress`.
 * Also fetches outgoing activity of Hop-1 and Hop-2 funders for Sybil/bundling burst detection.
 */
export async function buildTwoHopFundingGraph(
  options: BuildGraphOptions
): Promise<BuiltFundingGraph> {
  const {
    targetAddress,
    network,
    maxHop1Funders = DEFAULT_MAX_HOP1,
    maxHop2FundersPerNode = DEFAULT_MAX_HOP2_PER_NODE,
    txLimitPerWallet = DEFAULT_TX_LIMIT,
    fetchTransfers = fetchWalletTransfers,
  } = options;

  const transfersByWallet = new Map<string, Transfer[]>();
  const providersSet = new Set<"helius" | "alchemy" | "solana-rpc">();
  const partialFailures: string[] = [];

  // Hop 0: fetch target wallet transfers
  const targetRes = await fetchTransfers(targetAddress, network, {
    limit: txLimitPerWallet,
  });
  providersSet.add(targetRes.provider);
  transfersByWallet.set(targetAddress, targetRes.transfers);

  const hop1Incoming = selectTopIncomingSenders(
    targetRes.transfers,
    targetAddress,
    maxHop1Funders,
    new Set([targetAddress])
  );

  const hop1Addresses = Array.from(
    new Set(hop1Incoming.map((t) => t.fromAddress))
  );

  const fundingEdges: Array<GraphEdge & { hop: 1 | 2 }> = [];
  const edgeKeys = new Set<string>();

  const addFundingEdge = (transfer: Transfer, hop: 1 | 2) => {
    const edgeKey = `${hop}:${transfer.signature}:${transfer.fromAddress}:${transfer.toAddress}:${transfer.mint ?? "SOL"}`;
    if (edgeKeys.has(edgeKey)) return;
    edgeKeys.add(edgeKey);
    fundingEdges.push({
      id: edgeKey,
      source: transfer.fromAddress,
      target: transfer.toAddress,
      amount: transfer.amount,
      signature: transfer.signature,
      timestamp: transfer.timestamp,
      hop,
    });
  };

  for (const tx of hop1Incoming) {
    addFundingEdge(tx, 1);
  }

  // Hop 1: fetch transfers for each Hop-1 funder to uncover Hop-2 sources and burst patterns
  const hop2AddressSet = new Set<string>();
  const excludeForHop2 = new Set<string>([targetAddress]);

  await runWithConcurrency(hop1Addresses, CONCURRENCY_LIMIT, async (hop1Addr) => {
    try {
      const res = await fetchTransfers(hop1Addr, network, {
        limit: txLimitPerWallet,
      });
      providersSet.add(res.provider);
      transfersByWallet.set(hop1Addr, res.transfers);

      const hop2Incoming = selectTopIncomingSenders(
        res.transfers,
        hop1Addr,
        maxHop2FundersPerNode,
        excludeForHop2
      );

      for (const tx of hop2Incoming) {
        addFundingEdge(tx, 2);
        hop2AddressSet.add(tx.fromAddress);
      }
    } catch (err) {
      partialFailures.push(
        `Hop-1 fetch failed for ${hop1Addr}: ${
          err instanceof Error ? err.message : "Unknown error"
        }`
      );
    }
  });

  // Hop 2: fetch transfers for discovered Hop-2 funders (if not already fetched)
  // so Sybil dispersion by Hop-2 wallets is also detected.
  const hop2Addresses = Array.from(hop2AddressSet);
  const hop2ToFetch = hop2Addresses.filter(
    (addr) => !transfersByWallet.has(addr)
  );

  await runWithConcurrency(hop2ToFetch, CONCURRENCY_LIMIT, async (hop2Addr) => {
    try {
      const res = await fetchTransfers(hop2Addr, network, {
        limit: txLimitPerWallet,
      });
      providersSet.add(res.provider);
      transfersByWallet.set(hop2Addr, res.transfers);
    } catch (err) {
      partialFailures.push(
        `Hop-2 fetch failed for ${hop2Addr}: ${
          err instanceof Error ? err.message : "Unknown error"
        }`
      );
    }
  });

  const allTransfers = deduplicateTransfers(
    Array.from(transfersByWallet.values()).flat()
  );

  return {
    targetAddress,
    hop1Addresses,
    hop2Addresses,
    fundingEdges,
    allTransfers,
    transfersByWallet,
    providersUsed: Array.from(providersSet),
    partialFailures,
  };
}
