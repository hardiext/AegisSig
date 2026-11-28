import { Connection, PublicKey } from "@solana/web3.js";
import type { SolanaNetwork } from "@/types/common.types";

/** 1 SOL expressed in integer lamports using BigInt to avoid floating-point drift. */
export const LAMPORTS_PER_SOL_BIGINT = BigInt(1_000_000_000);

const PUBLIC_RPC_ENDPOINTS: Record<SolanaNetwork, string> = {
  devnet: "https://api.devnet.solana.com",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
};

function assertServerOnly(context: string): void {
  if (typeof window !== "undefined") {
    throw new Error(`${context} may only be executed on the server.`);
  }
}

/**
 * Resolves the Solana RPC URL strictly for the requested network so devnet and
 * mainnet-beta data are never mixed.
 */
export function getSolanaRpcUrl(network: SolanaNetwork): string {
  assertServerOnly("getSolanaRpcUrl");

  if (network === "devnet") {
    const explicitDevnetUrl = process.env.HELIUS_DEVNET_RPC_URL?.trim();
    if (explicitDevnetUrl) {
      return explicitDevnetUrl;
    }

    const heliusApiKey = process.env.HELIUS_API_KEY?.trim();
    if (heliusApiKey) {
      return `https://devnet.helius-rpc.com/?api-key=${heliusApiKey}`;
    }

    const publicNetwork = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.trim();
    const publicRpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim();
    if (publicRpcUrl && (!publicNetwork || publicNetwork === "devnet")) {
      return publicRpcUrl;
    }

    return PUBLIC_RPC_ENDPOINTS.devnet;
  }

  const heliusRpcUrl = process.env.HELIUS_RPC_URL?.trim();
  if (heliusRpcUrl && !heliusRpcUrl.includes("devnet")) {
    return heliusRpcUrl;
  }

  const heliusApiKey = process.env.HELIUS_API_KEY?.trim();
  if (heliusApiKey) {
    return `https://mainnet.helius-rpc.com/?api-key=${heliusApiKey}`;
  }

  const publicNetwork = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.trim();
  const publicRpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim();
  if (publicRpcUrl && publicNetwork === "mainnet-beta") {
    return publicRpcUrl;
  }

  return PUBLIC_RPC_ENDPOINTS["mainnet-beta"];
}

/**
 * Creates a server-side Solana RPC Connection bound to a single network.
 */
export function getSolanaConnection(network: SolanaNetwork): Connection {
  const endpoint = getSolanaRpcUrl(network);
  return new Connection(endpoint, "confirmed");
}

export function getSolanaFallbackConnection(
  network: SolanaNetwork
): Connection {
  if (network === "mainnet-beta") {
    assertServerOnly("getSolanaFallbackConnection");

    const alchemyRpcUrl =
      process.env.SOLANA_FALLBACK_RPC_URL?.trim();

    return new Connection(
      alchemyRpcUrl || PUBLIC_RPC_ENDPOINTS["mainnet-beta"],
      "confirmed"
    );
  }

  return getSolanaConnection(network);
}

/**
 * Validates and parses a Base58 Solana public key string.
 */
export function parseSolanaPublicKey(address: string): PublicKey {
  const trimmed = address.trim();
  const publicKey = new PublicKey(trimmed);

  if (publicKey.toBase58() !== trimmed) {
    throw new Error("Non-canonical Solana public key encoding.");
  }

  return publicKey;
}

export function isValidSolanaAddress(address: string): boolean {
  try {
    parseSolanaPublicKey(address);
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats integer lamports as a human-readable SOL decimal string without
 * floating-point arithmetic.
 */
export function formatLamportsToSolString(lamports: bigint): string {
  const sign = lamports < BigInt(0) ? "-" : "";
  const absLamports = lamports < BigInt(0) ? -lamports : lamports;
  const whole = absLamports / LAMPORTS_PER_SOL_BIGINT;
  const fraction = absLamports % LAMPORTS_PER_SOL_BIGINT;

  if (fraction === BigInt(0)) {
    return `${sign}${whole.toString()}`;
  }

  const paddedFraction = fraction.toString().padStart(9, "0").replace(/0+$/, "");
  return `${sign}${whole.toString()}.${paddedFraction}`;
}
