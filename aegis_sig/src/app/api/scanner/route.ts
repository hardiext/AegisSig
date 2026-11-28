import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  ApiResponse,
  EvidenceType,
  RiskLevel,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { FundingGraphSignalInput } from "@/types/api.types";
import { isValidSolanaAddress } from "@/lib/solana/connection";
import { executeRiskScanPipeline } from "@/services/scanner-pipeline.service";
import type {
  FactorScoreDetail,
  RiskFactorKey,
} from "@/features/scanner/types/scanner.types";


type ScannerDiagnostics = {
  factorBreakdown: Record<RiskFactorKey, FactorScoreDetail>;
  criticalEscalationApplied: boolean;
  dataSourceSummary: "live" | "cached" | "mock";
  providersUsed: Array<"helius" | "alchemy" | "solana-rpc">;
};

type ScannerRouteResponse = ApiResponse<WalletRiskAssessment | null> & {
  diagnostics?: ScannerDiagnostics | null;
};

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

const walletScanSchema = z.object({
  mode: z.literal("wallet"),
  walletAddress: solanaAddressSchema,
  network: networkSchema.optional(),
  fundingGraph: fundingGraphInputSchema.optional(),
});

const transactionScanSchema = z.object({
  mode: z.literal("transaction"),
  serializedTransaction: z.string().trim().min(16).max(4096),
  walletAddress: solanaAddressSchema.optional(),
  network: networkSchema.optional(),
  fundingGraph: fundingGraphInputSchema.optional(),
});

const scannerRequestSchema = z.discriminatedUnion("mode", [
  walletScanSchema,
  transactionScanSchema,
]);

function getDefaultNetwork(): SolanaNetwork {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
    ? "mainnet-beta"
    : "devnet";
}

function normalizeRequestBody(rawBody: unknown): unknown {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return rawBody;
  }

  const record = rawBody as Record<string, unknown>;
  const hasSerializedTx =
    typeof record.serializedTransaction === "string" &&
    record.serializedTransaction.trim().length > 0;

  const inferredMode =
    record.mode === "transaction" || record.mode === "wallet"
      ? record.mode
      : hasSerializedTx
        ? "transaction"
        : "wallet";

  const resolvedWalletAddress =
    typeof record.walletAddress === "string"
      ? record.walletAddress
      : typeof record.address === "string"
        ? record.address
        : undefined;

  return {
    ...record,
    mode: inferredMode,
    ...(resolvedWalletAddress !== undefined
      ? { walletAddress: resolvedWalletAddress }
      : {}),
  };
}
function jsonError(
  status: number,
  error: string,
  message = "Scanner request failed",
): NextResponse<ScannerRouteResponse> {
  return NextResponse.json(
    {
      success: false,
      data: null,
      diagnostics: null,
      error,
      message,
    },
    { status },
  );
}

export async function POST(
  request: NextRequest,
): Promise<NextResponse<ScannerRouteResponse>> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON request body.");
  }

  const normalizedBody = normalizeRequestBody(rawBody);
  const parsed = scannerRequestSchema.safeParse(normalizedBody);

  if (!parsed.success) {
    const issueMessage = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return jsonError(400, issueMessage || "Invalid scanner request payload.");
  }

  const payload = parsed.data;
  const network: SolanaNetwork = payload.network ?? getDefaultNetwork();
  const fundingGraph: FundingGraphSignalInput | undefined = payload.fundingGraph;

  try {
    const result = await executeRiskScanPipeline({
      network,
      walletAddress: payload.walletAddress,
      serializedTransaction:
        payload.mode === "transaction"
          ? payload.serializedTransaction
          : undefined,
      fundingGraph,
      persist: true,
    });

  return NextResponse.json(
  {
    success: true,
    data: result.evaluation.assessment,
    diagnostics: {
      factorBreakdown: result.evaluation.factorBreakdown,
      criticalEscalationApplied:
        result.evaluation.criticalEscalationApplied,
      dataSourceSummary: result.evaluation.dataSourceSummary,
      providersUsed: result.providersUsed,
    },
    error: null,
    message: result.message,
  },
  { status: 200 },
);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Internal scanner error.";
    return jsonError(500, message);
  }
}
