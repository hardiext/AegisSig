import type {
  ApiResponse,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { ActivityFeedData } from "@/features/activity-ui/types/activity-ui.types";

export async function fetchActivityFeed(params: {
  network: SolanaNetwork;
  vaultAddress?: string;
  limit?: number;
}): Promise<ActivityFeedData> {
  const qs = new URLSearchParams();
  qs.set("network", params.network);
  if (params.vaultAddress?.trim()) {
    qs.set("vaultAddress", params.vaultAddress.trim());
  }
  if (params.limit) {
    qs.set("limit", String(params.limit));
  }

  const response = await fetch(`/api/activity?${qs.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  const payload = (await response.json()) as ApiResponse<ActivityFeedData | null>;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Failed to fetch activity feed (${response.status}).`,
    );
  }

  return payload.data;
}

export async function fetchScanAssessmentDetail(
  scanId: string,
): Promise<WalletRiskAssessment> {
  const response = await fetch(
    `/api/scanner/${encodeURIComponent(scanId.trim())}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  const payload = (await response.json()) as ApiResponse<WalletRiskAssessment | null>;

  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(
      payload.error ||
        payload.message ||
        `Failed to load assessment detail (${response.status}).`,
    );
  }

  return payload.data;
}
