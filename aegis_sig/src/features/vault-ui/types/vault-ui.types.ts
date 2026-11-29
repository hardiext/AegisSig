import type { SolanaNetwork } from "@/types/common.types";

export interface OnChainVaultData {
  initialized: boolean;
  network: SolanaNetwork;
  programId: string;
  authorityAddress: string;
  vaultAddress: string;
  custodyAddress: string;
  riskConfigAddress: string;
  riskAssessmentAddress: string;
  custodyBalanceLamports: string;
  spendLimitLamports: string;
  spentInWindowLamports: string;
  windowStartedAt: number;
  windowSeconds: number;
  nextNonce: string;
  maxRiskScore: number;
  authorizedVerifier: string;
}

export type VaultTxStatus =
  | "idle"
  | "signing_oracle"
  | "building"
  | "awaiting_signature"
  | "pending"
  | "confirmed"
  | "failed";

export interface VaultRecentTx {
  signature: string;
  slot: number;
  status: "confirmed" | "failed";
  blockTime: string | null;
}
