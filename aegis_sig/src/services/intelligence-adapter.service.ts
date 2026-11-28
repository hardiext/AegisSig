import type {
  DataSource,
  GraphEdge,
  GraphNode,
  RiskFinding,
  RiskLevel,
  SolanaNetwork,
} from "@/types/common.types";
import type { FundingGraphSignalInput } from "@/types/api.types";

/**
 * Contract matching Orang 3's IntelligenceAnalysisResult documented in
 * Intelligence Module README.md (2-hop funding graph & Sybil/cluster analysis).
 */
export interface IntelligenceRelatedWallet {
  address: string;
  hop: 0 | 1 | 2;
  role: string;
  /** Integer lamports or raw token base units. */
  totalAmountLamports: string | number | bigint;
  riskScore: number;
  clusterId: string | null;
}

export interface IntelligenceFundingSource {
  funderAddress: string;
  hop: 1 | 2;
  fundedRecipients: string[];
  /** Integer lamports or raw token base units. */
  totalAmountLamports: string | number | bigint;
  signatures: string[];
  isThreatLabeled: boolean;
  clusterId: string | null;
}

export interface IntelligenceAnalysisResult {
  targetAddress: string;
  network?: SolanaNetwork;
  relatedWallets: IntelligenceRelatedWallet[];
  fundingSources: IntelligenceFundingSource[];
  relationDepth: 0 | 1 | 2;
  relationDepthLabel: "0-hop" | "1-hop" | "2-hop";
  primaryClusterId: string | null;
  clusterIds: string[];
  findings: RiskFinding[];
  reasons: string[];
  subScores: {
    threatIntelligence: number;
    fundingGraph: number;
  };
  graphRiskScore: number;
  graphRiskLevel: RiskLevel;
  nodes?: GraphNode[];
  edges?: GraphEdge[];
  dataSource?: DataSource;
}

export interface MappedIntelligenceSignals {
  fundingGraph: FundingGraphSignalInput;
  threatIntelligenceScore: number | null;
  relationDepth: 0 | 1 | 2 | null;
  primaryClusterId: string | null;
}

const DEFAULT_INTELLIGENCE_TIMEOUT_MS = 6000;

function clampScore(score: number): number {
  if (!Number.isFinite(score)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Maps Orang 3's `IntelligenceAnalysisResult` into `FundingGraphSignalInput`
 * and cross-hop threat intelligence score for Orang 2's Risk Engine.
 */
export function mapIntelligenceResultToSignals(
  intel: IntelligenceAnalysisResult,
): MappedIntelligenceSignals {
  const hop1MatchedCount = intel.fundingSources.filter(
    (source) => source.hop === 1,
  ).length;
  const hop2MatchedCount = intel.fundingSources.filter(
    (source) => source.hop === 2,
  ).length;

  const clusterInfo = intel.primaryClusterId
    ? `primaryClusterId=${intel.primaryClusterId}, `
    : "";

  return {
    fundingGraph: {
      status: "available",
      dataSource: intel.dataSource ?? "live",
      score: clampScore(intel.subScores.fundingGraph),
      findings: Array.isArray(intel.findings) ? intel.findings : [],
      hop1MatchedCount,
      hop2MatchedCount,
      reason: `2-hop intelligence (${intel.relationDepthLabel}, ${clusterInfo}${intel.reasons.length} reason(s))`,
    },
    threatIntelligenceScore: clampScore(intel.subScores.threatIntelligence),
    relationDepth: intel.relationDepth,
    primaryClusterId: intel.primaryClusterId,
  };
}

/**
 * Resolves 2-hop Wallet Graph Intelligence for a target address.
 * - Uses `INTERNAL_INTELLIGENCE_API_URL` if configured (e.g., Orang 3's
 *   `POST /api/intelligence` endpoint) with timeout & graceful fallback.
 * - When Orang 3's module is not yet present/configured in the workspace,
 *   safely returns `status: "unavailable"` instead of failing or assuming 0 risk.
 */
export async function resolveWalletIntelligenceSignals(params: {
  address: string;
  network: SolanaNetwork;
  timeoutMs?: number;
}): Promise<MappedIntelligenceSignals> {
  const {
    address,
    network,
    timeoutMs = DEFAULT_INTELLIGENCE_TIMEOUT_MS,
  } = params;

  const intelligenceApiUrl = process.env.INTERNAL_INTELLIGENCE_API_URL?.trim();
  if (!intelligenceApiUrl) {
    return {
      fundingGraph: {
        status: "unavailable",
        dataSource: "cached",
        score: null,
        findings: [],
        reason:
          "Orang 3 intelligence module (src/features/intelligence/services/intelligence.service.ts) is not yet available in this workspace.",
      },
      threatIntelligenceScore: null,
      relationDepth: null,
      primaryClusterId: null,
    };
  }

  try {
    const response = await fetch(intelligenceApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ address, network }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        fundingGraph: {
          status: "unavailable",
          dataSource: "cached",
          score: null,
          findings: [],
          reason: `Intelligence service returned HTTP ${response.status}.`,
        },
        threatIntelligenceScore: null,
        relationDepth: null,
        primaryClusterId: null,
      };
    }

    const payload = (await response.json()) as {
      success?: boolean;
      data?: IntelligenceAnalysisResult | null;
      error?: string | null;
    };

    if (!payload?.success || !payload.data) {
      return {
        fundingGraph: {
          status: "unavailable",
          dataSource: "cached",
          score: null,
          findings: [],
          reason:
            payload?.error ??
            "Intelligence service returned an empty or unsuccessful payload.",
        },
        threatIntelligenceScore: null,
        relationDepth: null,
        primaryClusterId: null,
      };
    }

    return mapIntelligenceResultToSignals(payload.data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Intelligence lookup failed.";
    return {
      fundingGraph: {
        status: "unavailable",
        dataSource: "cached",
        score: null,
        findings: [],
        reason: `Graceful fallback: ${message}`,
      },
      threatIntelligenceScore: null,
      relationDepth: null,
      primaryClusterId: null,
    };
  }
}
