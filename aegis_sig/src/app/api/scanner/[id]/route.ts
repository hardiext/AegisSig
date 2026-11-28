import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  ApiResponse,
  EvidenceType,
  RiskFinding,
  RiskLevel,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const scanIdSchema = z.string().uuid("Invalid scan ID format (expected UUID)");

interface WalletScanRow {
  id: string;
  wallet_address: string;
  network: SolanaNetwork;
  risk_score: number | string;
  risk_level: RiskLevel;
  status: string;
  analyzed_at: string | null;
  created_at: string;
}

interface RiskFindingRow {
  id: string;
  scan_id: string;
  evidence_type: EvidenceType;
  severity: RiskLevel;
  description: string;
  confidence: number | string;
  source: string;
  signature: string | null;
}

function toSafeNumber(value: number | string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse<ApiResponse<WalletRiskAssessment | null>>> {
  const resolvedParams = await context.params;
  const parsedId = scanIdSchema.safeParse(resolvedParams.id);

  if (!parsedId.success) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: parsedId.error.issues[0]?.message ?? "Invalid scan ID.",
        message: "Request failed",
      },
      { status: 400 },
    );
  }

  const scanId = parsedId.data;

  try {
    const supabase = createSupabaseServerClient();

    const { data: scanData, error: scanError } = await supabase
      .from("wallet_scans")
      .select(
        "id, wallet_address, network, risk_score, risk_level, status, analyzed_at, created_at",
      )
      .eq("id", scanId)
      .maybeSingle();

    if (scanError) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: `Database query failed: ${scanError.message}`,
          message: "Failed to retrieve scan details",
        },
        { status: 500 },
      );
    }

    if (!scanData) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: "Scan record not found.",
          message: "Scan not found",
        },
        { status: 404 },
      );
    }

    const scanRow = scanData as WalletScanRow;

    const { data: findingsData, error: findingsError } = await supabase
      .from("risk_findings")
      .select(
        "id, scan_id, evidence_type, severity, description, confidence, source, signature",
      )
      .eq("scan_id", scanId)
      .order("created_at", { ascending: true });

    if (findingsError) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: `Failed to retrieve risk findings: ${findingsError.message}`,
          message: "Failed to retrieve scan details",
        },
        { status: 500 },
      );
    }

    const findingRows = (findingsData ?? []) as RiskFindingRow[];
    const findings: RiskFinding[] = findingRows.map((row) => ({
      id: row.id,
      type: row.evidence_type,
      severity: row.severity,
      description: row.description,
      confidence: toSafeNumber(row.confidence),
      source: row.source,
      ...(row.signature ? { signature: row.signature } : {}),
    }));

    const assessment: WalletRiskAssessment = {
      id: scanRow.id,
      walletAddress: scanRow.wallet_address,
      network: scanRow.network,
      score: Math.round(toSafeNumber(scanRow.risk_score)),
      level: scanRow.risk_level,
      findings,
      analyzedAt: scanRow.analyzed_at ?? scanRow.created_at,
    };

    return NextResponse.json(
      {
        success: true,
        data: assessment,
        error: null,
        message: "Scan details retrieved",
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error:
          err instanceof Error ? err.message : "Unexpected database error.",
        message: "Failed to retrieve scan details",
      },
      { status: 500 },
    );
  }
}
