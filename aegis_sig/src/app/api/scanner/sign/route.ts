import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  ApiResponse,
  EvidenceType,
  RiskLevel,
  SolanaNetwork,
} from "@/types/common.types";
import type { SignedScannerResult } from "@/features/scanner/types/scanner.types";
import { isValidSolanaAddress } from "@/lib/solana/connection";
import {
  exportVerifierPublicKey,
  getAegissigProgramId,
  MAX_ASSESSMENT_TTL_SECONDS,
} from "@/lib/solana/verifier";
import { handleSignAssessment } from "@/features/scanner/services/sign-assessment.service";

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
  authorityAddress: solanaAddressSchema,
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
 * Validates on-chain VaultState + authority/PDA consistency (fail-closed),
 * runs pre-sign simulation + Threat Intel + Funding Graph evaluation,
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

  try {
    const outcome = await handleSignAssessment(parsed.data);

    if (!outcome.ok) {
      return jsonError(outcome.status, outcome.error, outcome.message);
    }

    return NextResponse.json(
      {
        success: true,
        data: outcome.data,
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
