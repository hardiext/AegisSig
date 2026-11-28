import type {
  RiskLevel,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";

export interface ActivityScanRecord {
  id: string;
  walletAddress: string;
  network: SolanaNetwork;
  riskScore: number;
  riskLevel: RiskLevel;
  status: string;
  source: string | null;
  analyzedAt: string;
  findingCount: number;
  primarySignature: string | null;
}

export interface ActivityVaultTransactionRecord {
  signature: string;
  slot: number;
  status: "confirmed" | "failed";
  blockTime: string | null;
  memo: string | null;
  error: string | null;
}

export interface ActivityFeedData {
  scans: ActivityScanRecord[];
  vaultTransactions: ActivityVaultTransactionRecord[];
  dataSource: "live" | "unavailable";
  vaultError?: string | null;
}

export type ActivityFilterTab = "all" | "scans" | "vault";

export type SelectedActivityDetail =
  | { kind: "scan"; summary: ActivityScanRecord; full: WalletRiskAssessment | null }
  | { kind: "vault"; tx: ActivityVaultTransactionRecord };
