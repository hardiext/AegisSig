import type { SolanaNetwork } from "@/types/common.types";

export const SOLANA_RPC_DEFAULTS: Record<SolanaNetwork, string> = {
  devnet: "https://api.devnet.solana.com",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
};

export const HELIUS_API_BASE_URL: Record<SolanaNetwork, string> = {
  devnet: "https://api-devnet.helius-rpc.com",
  "mainnet-beta": "https://api-mainnet.helius-rpc.com",
};

export const LAMPORTS_PER_SOL = 1_000_000_000;

export function getDefaultNetwork(): SolanaNetwork {
  const envNet = process.env.NEXT_PUBLIC_SOLANA_NETWORK;
  return envNet === "mainnet-beta" ? "mainnet-beta" : "devnet";
}
