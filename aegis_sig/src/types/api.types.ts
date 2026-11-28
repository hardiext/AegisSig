import type {
  ApiResponse,
  DataSource,
  RiskFinding,
  SolanaNetwork,
  WalletRiskAssessment,
} from "./common.types";

export interface ApiErrorDetail {
  code?: string;
  field?: string;
  detail?: string;
}

export type ScanMode = "wallet" | "transaction";

export type FactorAvailabilityStatus = "available" | "unavailable" | "unknown";

export interface FundingGraphSignalInput {
  status: FactorAvailabilityStatus;
  dataSource: DataSource;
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

export type ScannerRequestPayload =
  | ScannerWalletRequest
  | ScannerTransactionRequest;

export type ScannerAssessmentApiResponse = ApiResponse<WalletRiskAssessment>;
