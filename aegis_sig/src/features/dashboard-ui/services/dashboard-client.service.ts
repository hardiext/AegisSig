import type { ApiResponse, RiskLevel, SolanaNetwork } from "@/types/common.types";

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

export interface DashboardSummaryData {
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

export async function fetchDashboardSummary(
  network: SolanaNetwork,
): Promise<DashboardSummaryData> {
  const response = await fetch(
    `/api/dashboard?network=${encodeURIComponent(network)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  const payload = (await response.json()) as ApiResponse<DashboardSummaryData | null>;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Failed to load dashboard summary (${response.status}).`,
    );
  }

  return payload.data;
}
