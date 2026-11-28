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

export type DataSource = "mock" | "live" | "cached";

export interface Wallet {
  address: string;
  network: SolanaNetwork;
  firstSeenAt?: string;
}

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
