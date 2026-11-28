import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  ApiResponse,
  EvidenceType,
  RiskLevel,
  SolanaNetwork,
} from "@/types/common.types";
import {
  getSolanaConnection,
  isValidSolanaAddress,
  parseSolanaPublicKey,
} from "@/lib/solana/connection";
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const querySchema = z.object({
  network: z.enum(["devnet", "mainnet-beta"]).optional(),
  vaultAddress: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, "Invalid Solana vault address")
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

interface WalletScanRow {
  id: string;
  wallet_address: string;
  network: SolanaNetwork;
  risk_score: number | string;
  risk_level: RiskLevel;
  status: string;
  source: string | null;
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

export interface ActivityScanItem {
  id: string;
  walletAddress: string;
  network: SolanaNetwork;
  riskScore: number;
  riskLevel: RiskLevel;
  status: string;
  source: string | null;
  analyzedAt: string;
  findingCount: number;
  primarySignature: string | null;
}

export interface ActivityVaultTxItem {
  signature: string;
  slot: number;
  status: "confirmed" | "failed";
  blockTime: string | null;
  memo: string | null;
  error: string | null;
}

export interface ActivityFeedPayload {
  scans: ActivityScanItem[];
  vaultTransactions: ActivityVaultTxItem[];
  dataSource: "live" | "unavailable";
  vaultError?: string | null;
}

function toSafeNumber(val: number | string): number {
  const num = typeof val === "number" ? val : Number(val);
  return Number.isFinite(num) ? num : 0;
}

export async function GET(
  request: NextRequest,
): Promise<NextResponse<ApiResponse<ActivityFeedPayload | null>>> {
  const { searchParams } = new URL(request.url);
  const rawQuery = {
    network: searchParams.get("network") ?? undefined,
    vaultAddress: searchParams.get("vaultAddress") || undefined,
    limit: searchParams.get("limit") ?? undefined,
  };

  const parsed = querySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: parsed.error.issues.map((i) => i.message).join("; "),
        message: "Invalid activity query parameters",
      },
      { status: 400 },
    );
  }

  const network: SolanaNetwork =
    parsed.data.network ??
    (process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
      ? "mainnet-beta"
      : "devnet");
  const limit = parsed.data.limit ?? 25;

  let scans: ActivityScanItem[] = [];
  let dataSource: "live" | "unavailable" = "unavailable";

  if (isSupabaseServerConfigured()) {
    try {
      const supabase = createSupabaseServerClient();
      const { data: scanRows, error: scanError } = await supabase
        .from("wallet_scans")
        .select(
          "id, wallet_address, network, risk_score, risk_level, status, source, analyzed_at, created_at",
        )
        .eq("network", network)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (scanError) {
        throw new Error(`Supabase wallet_scans error: ${scanError.message}`);
      }

      const typedScans = (scanRows ?? []) as WalletScanRow[];
      const scanIds = typedScans.map((row) => row.id);
      const findingsByScan = new Map<string, RiskFindingRow[]>();

      if (scanIds.length > 0) {
        const { data: findingRows, error: findingsError } = await supabase
          .from("risk_findings")
          .select(
            "id, scan_id, evidence_type, severity, description, confidence, source, signature",
          )
          .in("scan_id", scanIds);

        if (!findingsError && findingRows) {
          for (const row of findingRows as RiskFindingRow[]) {
            const list = findingsByScan.get(row.scan_id) ?? [];
            list.push(row);
            findingsByScan.set(row.scan_id, list);
          }
        }
      }

      scans = typedScans.map((row) => {
        const relatedFindings = findingsByScan.get(row.id) ?? [];
        const sigFinding = relatedFindings.find((f) => Boolean(f.signature));
        return {
          id: row.id,
          walletAddress: row.wallet_address,
          network: row.network,
          riskScore: Math.round(toSafeNumber(row.risk_score)),
          riskLevel: row.risk_level,
          status: row.status,
          source: row.source,
          analyzedAt: row.analyzed_at ?? row.created_at,
          findingCount: relatedFindings.length,
          primarySignature: sigFinding?.signature ?? null,
        };
      });

      dataSource = "live";
    } catch (err) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error:
            err instanceof Error
              ? err.message
              : "Failed to load activity history.",
          message: "Activity query failed",
        },
        { status: 500 },
      );
    }
  }

  let vaultTransactions: ActivityVaultTxItem[] = [];
  let vaultError: string | null = null;

  if (parsed.data.vaultAddress) {
    try {
      const connection = getSolanaConnection(network);
      const vaultPubkey = parseSolanaPublicKey(parsed.data.vaultAddress);
      const sigInfos = await connection.getSignaturesForAddress(vaultPubkey, {
        limit: 15,
      });

      vaultTransactions = sigInfos.map((info) => ({
        signature: info.signature,
        slot: info.slot,
        status: info.err ? "failed" : "confirmed",
        blockTime:
          typeof info.blockTime === "number"
            ? new Date(info.blockTime * 1000).toISOString()
            : null,
        memo: info.memo ?? null,
        error: info.err ? JSON.stringify(info.err) : null,
      }));
      dataSource = "live";
    } catch (err) {
      vaultError =
        err instanceof Error
          ? err.message
          : "Failed to fetch on-chain Vault signatures.";
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        scans,
        vaultTransactions,
        dataSource,
        ...(vaultError ? { vaultError } : {}),
      },
      error: null,
      message: "Activity feed retrieved",
    },
    { status: 200 },
  );
}
