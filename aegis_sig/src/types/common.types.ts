export type SolanaNetwork = "devnet" | "mainnet-beta";

export type RiskLevel =
  | "low"
  | "medium"
  | "high"
  | "critical";

export type ScanStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type EvidenceType =
  | "direct_funding"
  | "indirect_funding"
  | "malicious_approval"
  | "threat_intelligence"
  | "behavioral_anomaly";

export type RiskCategory =
  | "wallet"
  | "transaction"
  | "token_approval"
  | "funding_network";

export type DataSource =
  | "mock"
  | "live"
  | "cached";

export interface Wallet {
  address: string;
  network: SolanaNetwork;
  firstSeenAt?: string;
}

/**
 * Represents a normalized blockchain transfer.
 * Unit convention:
 * - For SOL (`mint === null`), `amount` is an integer in lamports (1 SOL = 1_000_000_000 lamports).
 * - For SPL tokens (`mint !== null`), `amount` is an integer in raw token base units.
 */
export interface Transfer {
  signature: string;
  fromAddress: string;
  toAddress: string;
  amount: number;
  mint: string | null;
  timestamp: string;
}

export interface RiskFinding {
  id: string;
  type: EvidenceType;
  severity: RiskLevel;
  description: string;
  confidence: number;
  source: string;
  signature?: string;
}

export interface WalletRiskAssessment {
  id: string;
  walletAddress: string;
  network: SolanaNetwork;
  score: number;
  level: RiskLevel;
  findings: RiskFinding[];
  analyzedAt: string;
}

export interface ThreatLabel {
  walletAddress: string;
  category: string;
  source: string;
  confidence: number;
  verified: boolean;
  reportedAt?: string;
}

export interface GraphNode {
  id: string;
  address: string;
  riskScore: number;
  riskLevel: RiskLevel;
  hop: 0 | 1 | 2;
}

/**
 * Directed funding edge in the 2-hop wallet graph (`source` funded `target`).
 * Unit convention: `amount` uses the same integer base unit as `Transfer.amount`
 * (lamports for SOL, raw base units for SPL tokens).
 */
export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  amount: number;
  signature: string;
  timestamp: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  message?: string;
}
