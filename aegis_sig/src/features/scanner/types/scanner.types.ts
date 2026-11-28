import type {
  DataSource,
  RiskLevel,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { FactorAvailabilityStatus } from "@/types/api.types";

export type SimulationInstructionRiskKind =
  | "spl_approve"
  | "spl_approve_checked"
  | "spl_set_authority"
  | "spl_close_account"
  | "spl_transfer"
  | "spl_transfer_checked"
  | "system_transfer"
  | "system_assign";

export interface SimulatedInstructionSignal {
  instructionIndex: number;
  isInnerInstruction: boolean;
  programId: string;
  kind: SimulationInstructionRiskKind;
  severity: RiskLevel;
  summary: string;
  accountsInvolved: string[];
  authorityTarget?: string;
  delegateAddress?: string;
  destinationAddress?: string;
  mintAddress?: string;
  /** Unsigned integer base units serialized as decimal string (lamports or token raw amount). */
  rawAmount?: string;
  isUnlimitedAllowance?: boolean;
}

export interface SolBalanceDelta {
  address: string;
  /** Integer lamports before simulation (1 SOL = 1,000,000,000 lamports). */
  preLamports: string;
  /** Integer lamports after simulation. */
  postLamports: string;
  /** Signed integer lamports delta (post - pre). */
  deltaLamports: string;
}

export interface TokenBalanceDelta {
  tokenAccount: string;
  mint: string;
  owner: string;
  decimals: number | null;
  /** Integer token base units before simulation. */
  preAmountRaw: string;
  /** Integer token base units after simulation. */
  postAmountRaw: string;
  /** Signed integer token base units delta (post - pre). */
  deltaAmountRaw: string;
  newDelegate: string | null;
  newDelegatedAmountRaw: string | null;
}

export interface TransactionSimulationResult {
  dataSource: DataSource | "unavailable";
  status: FactorAvailabilityStatus;
  network: SolanaNetwork;
  transactionVersion: "legacy" | "v0";
  feePayer: string;
  accountsInvolved: string[];
  programIds: string[];
  simulationError: string | null;
  unitsConsumed: number | null;
  logs: string[];
  instructionSignals: SimulatedInstructionSignal[];
  solDeltas: SolBalanceDelta[];
  tokenDeltas: TokenBalanceDelta[];
  hasCriticalMaliciousInstruction: boolean;
  error?: string;
}

export interface ActiveTokenDelegation {
  tokenAccount: string;
  mint: string;
  delegate: string;
  /** Integer token base units delegated (raw amount). */
  delegatedAmountRaw: string;
  /** Integer token balance of the account (raw amount). */
  balanceRaw: string;
  decimals: number;
}

export interface TokenDelegationCheckResult {
  status: FactorAvailabilityStatus;
  dataSource: DataSource | "unavailable";
  delegations: ActiveTokenDelegation[];
  error?: string;
}

export type RiskFactorKey = "T" | "G" | "B" | "A" | "W";

export interface FactorScoreDetail {
  factor: RiskFactorKey;
  label: string;
  weight: number;
  status: FactorAvailabilityStatus;
  rawScore: number | null;
  effectiveWeight: number;
  weightedContribution: number;
  dataSource: DataSource | "unavailable";
  reason?: string;
}

export interface RiskFindingMetadata {
  factor: RiskFactorKey | "SIMULATION_ESCALATION";
  factorStatus: FactorAvailabilityStatus;
  dataSource: DataSource | "unavailable";
  unit?: "lamports" | "token_base_units" | "score_0_100";
  details?: Record<string, unknown>;
}

export interface RiskEvaluationOutput {
  assessment: WalletRiskAssessment;
  findingMetadataById: Record<string, RiskFindingMetadata>;
  factorBreakdown: Record<RiskFactorKey, FactorScoreDetail>;
  criticalEscalationApplied: boolean;
  dataSourceSummary: DataSource;
}

export interface SignedAssessmentBundle {
  programId: string;
  vault: string;
  riskConfigPda: string;
  riskAssessmentPda: string;
  recipient: string;
  /** Unsigned integer lamports serialized as decimal string (u64). */
  amountLamports: string;
  /** Integer risk score in [0, 100] (u8). */
  riskScore: number;
  /** Unsigned integer nonce matching VaultState.next_nonce (u64). */
  nonce: string;
  /** Unix timestamp in seconds (i64). */
  validUntil: number;
  verifierPublicKey: string;
  canonicalMessageHex: string;
  canonicalMessageBase64: string;
  signatureBase58: string;
  signatureBase64: string;
  signatureHex: string;
  ed25519InstructionDataBase64: string;
  verifyRiskScoreInstructionDataBase64: string;
  instructionOrder: [
    "Ed25519SigVerify111111111111111111111111111",
    "verify_risk_score",
  ];
}

export interface SignedScannerResult {
  assessment: WalletRiskAssessment;
  factorBreakdown: Record<RiskFactorKey, FactorScoreDetail>;
  criticalEscalationApplied: boolean;
  fundingGraphStatus: FactorAvailabilityStatus;
  signedAssessment: SignedAssessmentBundle;
}
