

import type {
  FundingGraphSignalInput,
  IntelligenceAnalysisResult,
} from "@/types/api.types";
import type { SolanaNetwork } from "@/types/common.types";
import { analyzeWalletIntelligence } from "@/features/intelligence/services/intelligence.service";

export interface MappedIntelligenceSignals {
  fundingGraph: FundingGraphSignalInput;
  threatIntelligenceScore: number | null;
  providersUsed?: Array<"helius" | "alchemy" | "solana-rpc">;
  relationDepth: 0 | 1 | 2 | null;
  primaryClusterId: string | null;
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function mapIntelligenceResultToSignals(
  intel: IntelligenceAnalysisResult
): MappedIntelligenceSignals {
  const availabilityReasons = (intel.availabilityReason ?? "")
    .split(" | ")
    .filter(Boolean);

  const threatUnavailable = availabilityReasons.some((reason) =>
    reason.toLowerCase().startsWith("threat intelligence lookup unavailable:")
  );

  const graphFailures = availabilityReasons.filter(
    (reason) =>
      !reason.toLowerCase().startsWith(
        "threat intelligence lookup unavailable:"
      )
  );

  const graphUnavailable = intel.availability === "unavailable";
  const graphPartial = graphFailures.length > 0;

  const hop1MatchedCount = intel.fundingSources.filter(
    (source) => source.hop === 1
  ).length;

  const hop2MatchedCount = intel.fundingSources.filter(
    (source) => source.hop === 2
  ).length;

  const fundingGraph: FundingGraphSignalInput = {
    status: graphUnavailable
      ? "unavailable"
      : graphPartial
        ? "unknown"
        : "available",
    dataSource: intel.dataSource,
    score: graphUnavailable ? null : clampScore(intel.subScores.fundingGraph),
    findings: intel.findings ?? [],
    hop1MatchedCount,
    hop2MatchedCount,
    reason: [
      `Wallet graph ${intel.relationDepthLabel}`,
      intel.primaryClusterId
        ? `cluster ${intel.primaryClusterId}`
        : "no primary cluster",
      `${intel.reasons.length} finding(s)/reason(s)`,
      ...graphFailures,
    ].join(" | "),
  };

  return {
    fundingGraph,
    threatIntelligenceScore: threatUnavailable
      ? null
      : clampScore(intel.subScores.threatIntelligence),
    relationDepth: intel.relationDepth,
    primaryClusterId: intel.primaryClusterId,
    providersUsed: intel.providersUsed,
  };
}

export async function resolveWalletIntelligenceSignals(params: {
  address: string;
  network: SolanaNetwork;
}): Promise<MappedIntelligenceSignals> {
  const { address, network } = params;

  try {
    const intel = await analyzeWalletIntelligence({
      address,
      network,
    });

    return mapIntelligenceResultToSignals(intel);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown intelligence error";

    return {
      fundingGraph: {
        status: "unavailable",
        dataSource: "cached",
        score: null,
        findings: [],
        reason: `Wallet intelligence unavailable: ${message}`,
      },
      threatIntelligenceScore: null,
      relationDepth: null,
      primaryClusterId: null,
    };
  }
}
