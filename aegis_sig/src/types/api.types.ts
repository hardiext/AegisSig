import type {
  ApiResponse,
  DataSource,
  RiskFinding,
  SolanaNetwork,
  WalletRiskAssessment,
  GraphEdge,
  GraphNode,
  RiskLevel,
} from "./common.types";

export interface ApiErrorDetail {
  code?: string;
  field?: string;
  detail?: string;
}

export type ScanMode = "wallet" | "transaction";

export type FactorAvailabilityStatus = "available" | "unavailable" | "unknown";
export type RelationDepth = 0 | 1 | 2;
export type RelationDepthLabel = "0-hop" | "1-hop" | "2-hop";

export interface AnalyzeIntelligenceRequest {
  address: string;
  network: SolanaNetwork;
  scanId?: string;
  maxHop1Funders?: number;
  maxHop2FundersPerNode?: number;
  txLimitPerWallet?: number;
}

export interface FundingGraphSignalInput {
  status: FactorAvailabilityStatus;
dataSource: DataSource | "unavailable";
  score: number | null;
  findings: RiskFinding[];
  hop1MatchedCount?: number;
  hop2MatchedCount?: number;
  reason?: string;
}

export interface ScannerWalletRequest {
  mode?: "wallet";
  walletAddress?: string;
  address?: string;
  network?: SolanaNetwork;
  fundingGraph?: FundingGraphSignalInput;
}

export interface ScannerTransactionRequest {
  mode: "transaction";
  serializedTransaction: string;
  walletAddress?: string;
  address?: string;
  network?: SolanaNetwork;
  fundingGraph?: FundingGraphSignalInput;
}

export interface CommonFunderCluster {
  clusterId: string;
  funderAddress: string;
  funderHop: 1 | 2;
  fundedWallets: string[];
  totalAmountLamports: number;
  windowSeconds: number;
  signatures: string[];
  reason: string;
}

export interface ClusterSummary {
  clusterIds: string[];
  primaryClusterId: string | null;
  commonFunders: CommonFunderCluster[];
  suspectedClusterSize: number;
  hasSybilPattern: boolean;
  hasBurnerPassThrough: boolean;
  matchedThreatLabelsCount: number;
}

export interface RelatedWalletSummary {
  address: string;
  hop: 1 | 2;
  relationDepthLabel: "1-hop" | "2-hop";
  role: "direct_funder" | "indirect_funder" | "cluster_funder";
  totalAmountLamports: number;
  transferCount: number;
  riskScore: number;
  riskLevel: RiskLevel;
  clusterId: string | null;
}

export interface FundingSourceSummary {
  funderAddress: string;
  hop: 1 | 2;
  relationDepthLabel: "1-hop" | "2-hop";
  fundedRecipients: string[];
  totalAmountLamports: number;
  signatures: string[];
  isThreatLabeled: boolean;
  clusterId: string | null;
}

export interface IntelligenceSubScores {
  /** Threat intelligence score (T in R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W), 0-100 */
  threatIntelligence: number;
  /** Funding graph exposure score (G in R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W), 0-100 */
  fundingGraph: number;
  /** Combined partial contribution (0.40T + 0.30G) scaled to 0-70 */
  weightedContribution: number;
}

export type IntelligenceAvailability = "complete" | "partial" | "unavailable";

export interface IntelligenceFindingDetail extends RiskFinding {
  metadata?: Record<string, unknown>;
}

export interface IntelligenceAnalysisResult {
  scanId: string | null;
  targetAddress: string;
  network: SolanaNetwork;
  dataSource: Exclude<DataSource, "mock">;
  providersUsed?: Array<"helius" | "alchemy" | "solana-rpc">;
  availability: IntelligenceAvailability;
  availabilityReason?: string;
  relationDepth: RelationDepth;
  relationDepthLabel: RelationDepthLabel;
  clusterIds: string[];
  primaryClusterId: string | null;
  relatedWallets: RelatedWalletSummary[];
  fundingSources: FundingSourceSummary[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  findings: IntelligenceFindingDetail[];
  subScores: IntelligenceSubScores;
  /** Integer 0-100 graph risk indicator ready for Orang 2 Risk Engine aggregation */
  graphRiskScore: number;
  /** Preliminary graph-only risk level derived from normalized (T, G) score */
  graphRiskLevel: RiskLevel;
  reasons: string[];
  clusterSummary: ClusterSummary;
  analyzedAt: string;
}

export type ScannerRequestPayload =
  | ScannerWalletRequest
  | ScannerTransactionRequest;

export type ScannerAssessmentApiResponse = ApiResponse<WalletRiskAssessment>;