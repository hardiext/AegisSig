import type {
  AnalyzeIntelligenceRequest,
  IntelligenceAnalysisResult,
} from "@/types/api.types";
import type { ApiResponse, SolanaNetwork } from "@/types/common.types";

/**
 * Frontend service wrapper for Orang 4 (Visual UX) to fetch 2-hop graph & cluster results
 * without directly calling Helius or Supabase from UI components.
 */
export async function fetchWalletIntelligence(
  payload: AnalyzeIntelligenceRequest
): Promise<ApiResponse<IntelligenceAnalysisResult>> {
  const response = await fetch("/api/intelligence", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const result = (await response.json()) as ApiResponse<IntelligenceAnalysisResult>;

  if (!response.ok) {
    throw new Error(result.error ?? "Failed to analyze wallet intelligence");
  }

  return result;
}

export async function getIntelligenceGraphById(
  id: string,
  network: SolanaNetwork = "devnet"
): Promise<ApiResponse<IntelligenceAnalysisResult>> {
  const response = await fetch(
    `/api/intelligence/${encodeURIComponent(id)}?network=${encodeURIComponent(network)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    }
  );

  const result = (await response.json()) as ApiResponse<IntelligenceAnalysisResult>;

  if (!response.ok) {
    throw new Error(result.error ?? "Failed to load intelligence graph");
  }

  return result;
}
