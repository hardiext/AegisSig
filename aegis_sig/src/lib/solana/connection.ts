import { Connection } from "@solana/web3.js";
import { SOLANA_RPC_DEFAULTS } from "@/constants/network.constants";
import type { SolanaNetwork } from "@/types/common.types";

const connectionCache = new Map<string, Connection>();

export function getSolanaRpcUrl(network: SolanaNetwork): string {
  const heliusRpc = process.env.HELIUS_RPC_URL;

  if (network === "devnet") {
    const isDevnetHelius = heliusRpc && !heliusRpc.includes("mainnet");
    return (
      (isDevnetHelius ? heliusRpc : undefined) ||
      process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
      SOLANA_RPC_DEFAULTS.devnet
    );
  }

  const isMainnetHelius = heliusRpc && heliusRpc.includes("mainnet");
  return (
    process.env.SOLANA_MAINNET_RPC_URL ||
    process.env.HELIUS_MAINNET_RPC_URL ||
    (isMainnetHelius ? heliusRpc : undefined) ||
    SOLANA_RPC_DEFAULTS["mainnet-beta"]
  );
}

export function getSolanaConnection(network: SolanaNetwork): Connection {
  const rpcUrl = getSolanaRpcUrl(network);
  const cacheKey = `${network}:${rpcUrl}`;

  const existing = connectionCache.get(cacheKey);
  if (existing) return existing;

  const conn = new Connection(rpcUrl, "confirmed");
  connectionCache.set(cacheKey, conn);
  return conn;
}
