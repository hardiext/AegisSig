import type {
  ApiResponse,
  DataSource,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type {
  FactorScoreDetail,
  RiskFactorKey,
  SignedScannerResult,
} from "@/features/scanner/types/scanner.types";

export type ProviderName = "helius" | "alchemy" | "solana-rpc";

export interface ScannerDiagnostics {
  factorBreakdown: Record<RiskFactorKey, FactorScoreDetail>;
  criticalEscalationApplied: boolean;
  dataSourceSummary: DataSource;
  providersUsed: ProviderName[];
}

export interface ScannerRouteApiResponse
  extends ApiResponse<WalletRiskAssessment | null> {
  diagnostics?: ScannerDiagnostics | null;
}

export interface OraclePublicKeyInfo {
  verifierPublicKey: string;
  verifierPublicKeyHex: string;
  programId: string;
  maxTtlSeconds: number;
}

export interface SignAssessmentRequest {
  network?: SolanaNetwork;
  programId?: string;
  authorityAddress: string;
  vaultAddress: string;
  recipientAddress: string;
  amountLamports: string;
  nonce?: string;
  ttlSeconds?: number;
  serializedTransaction?: string;
  persist?: boolean;
}

export type SignAssessmentApiResponse = ApiResponse<SignedScannerResult | null>;

export type TransactionStage = 1 | 2 | 3;

export type ExecutionStatus =
  | "idle"
  | "building"
  | "awaiting_signature"
  | "pending"
  | "confirmed"
  | "failed";

export interface WalletAdapterState {
  connected: boolean;
  connecting: boolean;
  publicKey: string | null;
  walletName: string | null;
  availableWallets: string[];
  error: string | null;
}
