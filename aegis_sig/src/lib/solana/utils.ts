import { PublicKey } from "@solana/web3.js";
import { LAMPORTS_PER_SOL } from "@/constants/network.constants";

/**
 * Validates a Solana base58 public key using `@solana/web3.js` `PublicKey`.
 */
export function isValidSolanaAddress(address: string): boolean {
  if (!address || typeof address !== "string") return false;
  try {
    const key = new PublicKey(address.trim());
    return key.toBase58() === address.trim();
  } catch {
    return false;
  }
}

/**
 * Normalizes a valid Solana address or throws an explicit error.
 */
export function assertValidSolanaAddress(address: string): string {
  const trimmed = address.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error(`Invalid Solana wallet address: ${address}`);
  }
  return trimmed;
}

/**
 * Formats integer lamports into a fixed-decimal SOL string without mutating integer source values.
 */
export function formatLamportsToSol(lamports: number, decimals = 4): string {
  if (!Number.isFinite(lamports)) return "0";
  return (lamports / LAMPORTS_PER_SOL).toFixed(decimals);
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
