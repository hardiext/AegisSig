import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  ApiResponse,
  EvidenceType,
  RiskLevel,
  SolanaNetwork,
} from "@/types/common.types";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";
import {
  getSolanaConnection,
  isValidSolanaAddress,
  parseSolanaPublicKey,
} from "@/lib/solana/connection";
import {
  buildCanonicalRiskMessage,
  buildEd25519VerifyInstruction,
  buildVerifyRiskScoreInstruction,
  DEFAULT_ASSESSMENT_TTL_SECONDS,
  deriveVaultPdas,
  exportVerifierPublicKey,
  fetchVaultNextNonce,
  getAegissigProgramId,
  MAX_ASSESSMENT_TTL_SECONDS,
  signRiskAssessment,
} from "@/lib/solana/verifier";
import { executeRiskScanPipeline } from "@/services/scanner-pipeline.service";

const solanaAddressSchema = z
  .string()
  .trim()
  .refine(isValidSolanaAddress, "Invalid Solana public key address");

const evidenceTypeSchema = z.enum([
  "direct_funding",
  "indirect_funding",
  "malicious_approval",
  "threat_intelligence",
  "behavioral_anomaly",
] satisfies [EvidenceType, ...EvidenceType[]]);

const riskLevelSchema = z.enum([
  "low",
  "medium",
  "high",
  "critical",
] satisfies [RiskLevel, ...RiskLevel[]]);

const fundingGraphInputSchema = z.object({
  status: z.enum(["available", "unavailable", "unknown"]),
  dataSource: z.enum(["live", "cached", "mock"]),
  score: z.number().min(0).max(100).nullable(),
  findings: z.array(
    z.object({
      id: z.string().min(1),
      type: evidenceTypeSchema,
      severity: riskLevelSchema,
      description: z.string().min(1),
      confidence: z.number().min(0).max(100),
      source: z.string().min(1),
      signature: z.string().optional(),
    }),
  ),
  hop1MatchedCount: z.number().int().nonnegative().optional(),
  hop2MatchedCount: z.number().int().nonnegative().optional(),
  reason: z.string().optional(),
});

const networkSchema = z.enum([
  "devnet",
  "mainnet-beta",
] satisfies [SolanaNetwork, ...SolanaNetwork[]]);

const unsignedIntStringSchema = z
  .union([z.string(), z.number().int().positive()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+$/.test(val), "Must be a positive integer string")
  .transform((val) => BigInt(val));

const unsignedNonceSchema = z
  .union([z.string(), z.number().int().nonnegative()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+$/.test(val), "Nonce must be a non-negative integer")
  .transform((val) => BigInt(val));

const signAssessmentSchema = z.object({
  network: networkSchema.optional(),
  programId: solanaAddressSchema.optional(),
  vaultAddress: solanaAddressSchema,
  recipientAddress: solanaAddressSchema,
  amountLamports: unsignedIntStringSchema.refine(
    (val) => val > BigInt(0),
    "amountLamports must be greater than 0",
  ),
  nonce: unsignedNonceSchema.optional(),
  ttlSeconds: z
    .number()
    .int()
    .min(1)
    .max(MAX_ASSESSMENT_TTL_SECONDS)
    .optional(),
  serializedTransaction: z.string().trim().min(16).max(4096).optional(),
  fundingGraph: fundingGraphInputSchema.optional(),
  persist: z.boolean().optional(),
});

function getDefaultNetwork(): SolanaNetwork {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
    ? "mainnet-beta"
    : "devnet";
}

function jsonError(
  status: number,
  error: string,
  message = "Signed assessment request failed",
): NextResponse<ApiResponse<null>> {
  return NextResponse.json(
    {
      success: false,
      data: null,
      error,
      message,
    },
    { status },
  );
}

/**
 * Returns the public Ed25519 Oracle Verifier key (Base58 & hex) without
 * exposing any private key material.
 */
export async function GET(): Promise<
  NextResponse<
    ApiResponse<{
      verifierPublicKey: string;
      verifierPublicKeyHex: string;
      programId: string;
      maxTtlSeconds: number;
    } | null>
  >
> {
  try {
    const exported = exportVerifierPublicKey();
    const programId = getAegissigProgramId();

    return NextResponse.json(
      {
        success: true,
        data: {
          verifierPublicKey: exported.base58,
          verifierPublicKeyHex: exported.hex,
          programId: programId.toBase58(),
          maxTtlSeconds: MAX_ASSESSMENT_TTL_SECONDS,
        },
        error: null,
        message: "Oracle verifier public key retrieved",
      },
      { status: 200 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load oracle public key.";
    return jsonError(500, message);
  }
}

/**
 * Runs pre-sign simulation + Threat Intel + Orang 3 Wallet Graph evaluation,
 * builds the 137-byte canonical message, signs it with Ed25519, and returns
 * the signed assessment plus on-chain Anchor instruction parameters.
 */
export async function POST(
  request: NextRequest,
): Promise<NextResponse<ApiResponse<SignedScannerResult | null>>> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON request body.");
  }

  const parsed = signAssessmentSchema.safeParse(rawBody);
  if (!parsed.success) {
    const issueMessage = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return jsonError(400, issueMessage || "Invalid signed assessment payload.");
  }

  const payload = parsed.data;
  const network = payload.network ?? getDefaultNetwork();
  const programId = getAegissigProgramId(payload.programId);
  const vault = parseSolanaPublicKey(payload.vaultAddress);
  const recipient = parseSolanaPublicKey(payload.recipientAddress);

  try {
    const pipelineResult = await executeRiskScanPipeline({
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

  return jsonError(
    503,
    `Signing rejected: required security checks unavailable: ${unavailableFactors.join(", ")}`,
    "Risk assessment incomplete. Transaction signing is blocked.",
  );
}


    const riskScore = Math.max(
      0,
      Math.min(100, Math.round(evaluation.assessment.score)),
    );

    const nonce =
      payload.nonce !== undefined
        ? payload.nonce
        : await fetchVaultNextNonce({
            connection: getSolanaConnection(network),
            vault,
            programId,
          });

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

    const signed = signRiskAssessment(canonicalMessage);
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

    return NextResponse.json(
      {
        success: true,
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
        error: null,
        message: "Signed risk assessment generated",
      },
      { status: 200 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sign risk assessment.";
    return jsonError(500, message);
  }
}
