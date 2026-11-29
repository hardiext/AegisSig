import type { SolanaNetwork } from "@/types/common.types";
import type { VaultValidationStatus } from "@/lib/solana/vault-validation";

export type VaultLifecycleStatus =
  | "idle"
  | "checking"
  | "not_initialized"
  | "initializing"
  | "ready"
  | "validation_failed"
  | "check_failed";

export interface OnChainVaultData {
  initialized: boolean;
  validationStatus: VaultValidationStatus;
  validationReason: string | null;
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

export interface EnsureVaultInitializedResult {
  status: VaultValidationStatus;
  alreadyInitialized: boolean;
  signature: string | null;
  explorerUrl: string | null;
  vaultAddress: string;
  reason: string | null;
}
