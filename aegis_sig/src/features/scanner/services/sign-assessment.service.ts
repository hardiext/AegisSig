import type { SolanaNetwork } from "@/types/common.types";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";
import { getSolanaConnection, parseSolanaPublicKey } from "@/lib/solana/connection";
import {
  checkOnChainVaultStatus,
  type VaultRpcReader,
} from "@/lib/solana/vault-validation";
import {
  buildCanonicalRiskMessage,
  buildEd25519VerifyInstruction,
  buildVerifyRiskScoreInstruction,
  DEFAULT_ASSESSMENT_TTL_SECONDS,
  deriveVaultPdas,
  getAegissigProgramId,
  signRiskAssessment,
} from "@/lib/solana/verifier";
import { executeRiskScanPipeline } from "@/services/scanner-pipeline.service";

export interface SignAssessmentInput {
  network?: SolanaNetwork;
  programId?: string;
  authorityAddress: string;
  vaultAddress: string;
  recipientAddress: string;
  amountLamports: bigint;
  nonce?: bigint;
  ttlSeconds?: number;
  serializedTransaction?: string;
  persist?: boolean;
}

export type SignAssessmentOutcome =
  | {
      ok: true;
      status: 200;
      data: SignedScannerResult;
    }
  | {
      ok: false;
      status: 400 | 403 | 409 | 500 | 503;
      error: string;
      message: string;
    };

export interface SignAssessmentDeps {
  getConnection?: (network: SolanaNetwork) => VaultRpcReader;
  runRiskPipeline?: typeof executeRiskScanPipeline;
  signCanonicalMessage?: typeof signRiskAssessment;
}

function getDefaultNetwork(): SolanaNetwork {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
    ? "mainnet-beta"
    : "devnet";
}

export async function handleSignAssessment(
  payload: SignAssessmentInput,
  deps?: SignAssessmentDeps,
): Promise<SignAssessmentOutcome> {
  const network = payload.network ?? getDefaultNetwork();
  const programId = getAegissigProgramId(payload.programId);
  const vault = parseSolanaPublicKey(payload.vaultAddress);
  const recipient = parseSolanaPublicKey(payload.recipientAddress);
  const connection = (deps?.getConnection ?? getSolanaConnection)(network);

  // 1. Fail-closed on-chain Vault validation BEFORE running Threat Intel / Graph pipeline.
  const vaultValidation = await checkOnChainVaultStatus({
    connection,
    programId: programId.toBase58(),
    authorityAddress: payload.authorityAddress,
    vaultAddress: vault.toBase58(),
    includeRiskConfig: true,
  });

  if (vaultValidation.status === "check_failed") {
    return {
      ok: false,
      status: 503,
      error:
        vaultValidation.reason ||
        `Unable to verify Vault PDA ${vault.toBase58()} on ${network}.`,
      message: "Vault verification unavailable. Transaction signing is blocked.",
    };
  }

  if (vaultValidation.status === "not_initialized") {
    return {
      ok: false,
      status: 409,
      error: `Signing rejected: Vault PDA ${vault.toBase58()} is not initialized on ${network}. Initialize your Vault first.`,
      message: "Vault is not initialized on-chain.",
    };
  }

  if (
    vaultValidation.status === "validation_failed" ||
    !vaultValidation.vaultState
  ) {
    const isAuthorityMismatch = Boolean(
      vaultValidation.reason?.toLowerCase().includes("authority mismatch") ||
        vaultValidation.reason?.toLowerCase().includes("pda mismatch"),
    );
    return {
      ok: false,
      status: isAuthorityMismatch ? 403 : 400,
      error:
        vaultValidation.reason ||
        `Signing rejected: Vault PDA ${vault.toBase58()} failed on-chain validation.`,
      message: "Vault validation failed. Transaction signing is blocked.",
    };
  }

  // 2. Run Risk Scan Pipeline (Threat Intel T + Funding Graph G + Simulation)
  const runRiskPipeline = deps?.runRiskPipeline ?? executeRiskScanPipeline;
  const pipelineResult = await runRiskPipeline({
    network,
    walletAddress: recipient.toBase58(),
    serializedTransaction: payload.serializedTransaction,
    fundingGraph: undefined,
    persist: payload.persist ?? false,
  });

  const { evaluation } = pipelineResult;

  // FAIL-CLOSED: T and G must be available before signing.
  const threatStatus = evaluation.factorBreakdown.T.status;
  const graphStatus = evaluation.factorBreakdown.G.status;

  if (threatStatus !== "available" || graphStatus !== "available") {
    const unavailableFactors = [
      ...(threatStatus !== "available" ? ["Threat Intelligence (T)"] : []),
      ...(graphStatus !== "available" ? ["Funding Graph (G)"] : []),
    ];

    return {
      ok: false,
      status: 503,
      error: `Signing rejected: required security checks unavailable: ${unavailableFactors.join(", ")}`,
      message: "Risk assessment incomplete. Transaction signing is blocked.",
    };
  }

  const riskScore = Math.max(
    0,
    Math.min(100, Math.round(evaluation.assessment.score)),
  );
  const nonce =
    payload.nonce !== undefined
      ? payload.nonce
      : BigInt(vaultValidation.vaultState.nextNonce);

  const ttlSeconds = payload.ttlSeconds ?? DEFAULT_ASSESSMENT_TTL_SECONDS;
  const validUntil = Math.floor(Date.now() / 1000) + ttlSeconds;

  const canonicalMessage = buildCanonicalRiskMessage({
    programId,
    vault,
    recipient,
    amountLamports: payload.amountLamports,
    riskScore,
    nonce,
    validUntil,
  });

  const signCanonicalMessage = deps?.signCanonicalMessage ?? signRiskAssessment;
  const signed = signCanonicalMessage(canonicalMessage);
  const ed25519Ix = buildEd25519VerifyInstruction({
    signature: signed.signature,
    verifierPublicKey: signed.verifierPublicKey,
    canonicalMessage,
  });
  const pdas = deriveVaultPdas({ programId, vault });
  const verifyRiskScoreIx = buildVerifyRiskScoreInstruction({
    programId,
    vault,
    riskConfig: pdas.riskConfig,
    riskAssessment: pdas.riskAssessment,
    recipient,
    amountLamports: payload.amountLamports,
    riskScore,
    validUntil,
  });

  return {
    ok: true,
    status: 200,
    data: {
      assessment: evaluation.assessment,
      factorBreakdown: evaluation.factorBreakdown,
      criticalEscalationApplied: evaluation.criticalEscalationApplied,
      fundingGraphStatus: evaluation.factorBreakdown.G.status,
      signedAssessment: {
        programId: programId.toBase58(),
        vault: vault.toBase58(),
        riskConfigPda: pdas.riskConfig.toBase58(),
        riskAssessmentPda: pdas.riskAssessment.toBase58(),
        recipient: recipient.toBase58(),
        amountLamports: payload.amountLamports.toString(),
        riskScore,
        nonce: nonce.toString(),
        validUntil,
        verifierPublicKey: signed.verifierPublicKeyBase58,
        canonicalMessageHex: canonicalMessage.toString("hex"),
        canonicalMessageBase64: canonicalMessage.toString("base64"),
        signatureBase58: signed.signatureBase58,
        signatureBase64: signed.signatureBase64,
        signatureHex: signed.signatureHex,
        ed25519InstructionDataBase64: Buffer.from(ed25519Ix.data).toString(
          "base64",
        ),
        verifyRiskScoreInstructionDataBase64: Buffer.from(
          verifyRiskScoreIx.data,
        ).toString("base64"),
        instructionOrder: [
          "Ed25519SigVerify111111111111111111111111111",
          "verify_risk_score",
        ],
      },
    },
  };
}
