import { NextRequest, NextResponse } from "next/server";
import type { ApiResponse, RiskLevel, SolanaNetwork } from "@/types/common.types";
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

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

export interface DashboardActivityItem {
  id: string;
  walletAddress: string;
  network: SolanaNetwork;
  riskScore: number;
  riskLevel: RiskLevel;
  status: string;
  analyzedAt: string;
}

export interface DashboardDailyBucket {
  label: string;
  totalScans: number;
  threats: number;
}

export interface DashboardSummaryPayload {
  network: SolanaNetwork;
  dataSource: "live" | "unavailable";
  totalAssessments: number;
  uniqueWalletsAnalyzed: number;
  threatsDetected: number;
  averageRiskScore: number;
  riskDistribution: Record<RiskLevel, number>;
  dailyTrend: DashboardDailyBucket[];
  recentActivity: DashboardActivityItem[];
}

function toSafeNumber(val: number | string): number {
  const num = typeof val === "number" ? val : Number(val);
  return Number.isFinite(num) ? num : 0;
}

export async function GET(
  request: NextRequest,
): Promise<NextResponse<ApiResponse<DashboardSummaryPayload | null>>> {
  const { searchParams } = new URL(request.url);
  const rawNet = searchParams.get("network");
  const network: SolanaNetwork =
    rawNet === "mainnet-beta" || rawNet === "devnet"
      ? rawNet
      : process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
        ? "mainnet-beta"
        : "devnet";

  const emptyDistribution: Record<RiskLevel, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      {
        success: true,
        data: {
          network,
          dataSource: "unavailable",
          totalAssessments: 0,
          uniqueWalletsAnalyzed: 0,
          threatsDetected: 0,
          averageRiskScore: 0,
          riskDistribution: emptyDistribution,
          dailyTrend: [],
          recentActivity: [],
        },
        error: null,
        message: "Supabase not configured; returning empty live state.",
      },
      { status: 200 },
    );
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data: rows, error } = await supabase
      .from("wallet_scans")
      .select(
        "id, wallet_address, network, risk_score, risk_level, status, analyzed_at, created_at",
      )
      .eq("network", network)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    const scans = (rows ?? []) as WalletScanRow[];
    const uniqueWallets = new Set<string>();
    const distribution: Record<RiskLevel, number> = { ...emptyDistribution };
    let scoreSum = 0;
    let threatsDetected = 0;

    // Prepare 7-day trend buckets (oldest -> newest)
    const dayBuckets = new Map<string, { totalScans: number; threats: number }>();
    const today = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayBuckets.set(key, { totalScans: 0, threats: 0 });
    }

    for (const scan of scans) {
      uniqueWallets.add(scan.wallet_address);
      const score = Math.round(toSafeNumber(scan.risk_score));
      scoreSum += score;
      distribution[scan.risk_level] = (distribution[scan.risk_level] ?? 0) + 1;

      const isThreat =
        scan.risk_level === "critical" || scan.risk_level === "high";
      if (isThreat) {
        threatsDetected += 1;
      }

      const dateKey = (scan.analyzed_at ?? scan.created_at).slice(0, 10);
      const bucket = dayBuckets.get(dateKey);
      if (bucket) {
        bucket.totalScans += 1;
        if (isThreat) {
          bucket.threats += 1;
        }
      }
    }

    const dailyTrend: DashboardDailyBucket[] = Array.from(
      dayBuckets.entries(),
    ).map(([dateKey, counts]) => ({
      label: new Date(`${dateKey}T00:00:00Z`).toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }).toUpperCase(),
      totalScans: counts.totalScans,
      threats: counts.threats,
    }));

    const recentActivity: DashboardActivityItem[] = scans
      .slice(0, 8)
      .map((scan) => ({
        id: scan.id,
        walletAddress: scan.wallet_address,
        network: scan.network,
        riskScore: Math.round(toSafeNumber(scan.risk_score)),
        riskLevel: scan.risk_level,
        status: scan.status,
        analyzedAt: scan.analyzed_at ?? scan.created_at,
      }));

    return NextResponse.json(
      {
        success: true,
        data: {
          network,
          dataSource: "live",
          totalAssessments: scans.length,
          uniqueWalletsAnalyzed: uniqueWallets.size,
          threatsDetected,
          averageRiskScore:
            scans.length > 0 ? Math.round(scoreSum / scans.length) : 0,
          riskDistribution: distribution,
          dailyTrend,
          recentActivity,
        },
        error: null,
        message: "Dashboard metrics retrieved",
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error:
          err instanceof Error
            ? err.message
            : "Failed to load dashboard metrics.",
        message: "Dashboard query failed",
      },
      { status: 500 },
    );
  }
}
