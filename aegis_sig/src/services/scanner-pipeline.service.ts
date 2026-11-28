import type {
  RiskFinding,
  SolanaNetwork,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { FundingGraphSignalInput } from "@/types/api.types";
import type { RiskEvaluationOutput } from "@/features/scanner/types/scanner.types";
import { isValidSolanaAddress } from "@/lib/solana/connection";
import {
  fetchWalletTokenDelegations,
  simulateSerializedTransaction,
} from "@/lib/solana/utils";
import { fetchHeliusTransfers } from "@/lib/helius/client";
import { checkThreatLabels } from "@/services/threat-intel.service";
import { evaluateWalletRisk } from "@/services/risk-engine.service";
import { resolveWalletIntelligenceSignals } from "@/services/intelligence-adapter.service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface RunScannerPipelineParams {
  network: SolanaNetwork;
  walletAddress?: string;
  serializedTransaction?: string;
  fundingGraph?: FundingGraphSignalInput;
  persist?: boolean;
}

export interface RunScannerPipelineResult {
  evaluation: RiskEvaluationOutput;
  persistedScanId: string;
  message: string;
  providersUsed: Array<"helius" | "alchemy" | "solana-rpc">;
}

export async function persistAssessmentToSupabase(params: {
  assessment: WalletRiskAssessment;
  sourceLabel: string;
  findingMetadataById: Record<string, unknown>;
}): Promise<string> {
  const { assessment, sourceLabel, findingMetadataById } = params;
  const supabase = createSupabaseServerClient();

  const { data: scanRow, error: scanInsertError } = await supabase
    .from("wallet_scans")
    .insert({
      wallet_address: assessment.walletAddress,
      network: assessment.network,
      risk_score: assessment.score,
      risk_level: assessment.level,
      status: "completed",
      source: sourceLabel,
      analyzed_at: assessment.analyzedAt,
    })
    .select("id")
    .single();

  if (scanInsertError || !scanRow?.id) {
    throw new Error(
      `Failed to persist wallet_scans record: ${scanInsertError?.message ?? "missing inserted id"}`,
    );
  }

  const scanId = String(scanRow.id);

  if (assessment.findings.length > 0) {
    const findingRows = assessment.findings.map((finding: RiskFinding) => ({
      scan_id: scanId,
      evidence_type: finding.type,
      severity: finding.severity,
      description: finding.description,
      confidence: finding.confidence,
      source: finding.source,
      signature: finding.signature ?? null,
      metadata: findingMetadataById[finding.id] ?? {},
    }));

    const { error: findingsInsertError } = await supabase
      .from("risk_findings")
      .insert(findingRows);

    if (findingsInsertError) {
      throw new Error(
        `Failed to persist risk_findings records: ${findingsInsertError.message}`,
      );
    }
  }

  return scanId;
}



/**
 * Shared server-side pipeline combining pre-sign transaction simulation,
 * threat intelligence, Helius history, and Orang 3's 2-Hop Funding Graph signal.
 */
export async function executeRiskScanPipeline(
  params: RunScannerPipelineParams,
): Promise<RunScannerPipelineResult> {
  const {
    network,
    walletAddress,
    serializedTransaction,
    fundingGraph,
    persist = true,
  } = params;

  const pendingScanId = crypto.randomUUID();
  const analyzedAt = new Date().toISOString();

  if (!serializedTransaction) {
    if (!walletAddress || !isValidSolanaAddress(walletAddress)) {
      throw new Error("A valid Solana walletAddress is required.");
    }

    const [threatIntel, heliusHistory, tokenDelegations, resolvedIntel] =
      await Promise.all([
        checkThreatLabels({ addresses: [walletAddress], network }),
        fetchHeliusTransfers({ walletAddress, network, limit: 25 }),
        fetchWalletTokenDelegations({ walletAddress, network }),
        fundingGraph
          ? Promise.resolve(null)
          : resolveWalletIntelligenceSignals({
              address: walletAddress,
              network,
            }),
      ]);

    const effectiveFundingGraph = fundingGraph ?? resolvedIntel?.fundingGraph;

    const evaluation = evaluateWalletRisk({
      scanId: pendingScanId,
      walletAddress,
      network,
      analyzedAt,
      threatIntel,
      heliusHistory,
      tokenDelegations,
      fundingGraph: effectiveFundingGraph,
      externalThreatIntelligenceScore:
        resolvedIntel?.threatIntelligenceScore ?? null,
      graphMetadata: resolvedIntel
        ? {
            relationDepth: resolvedIntel.relationDepth,
            primaryClusterId: resolvedIntel.primaryClusterId,
          }
        : undefined,
    });

    const persistedScanId = persist
      ? await persistAssessmentToSupabase({
          assessment: evaluation.assessment,
          sourceLabel: heliusHistory.source,
          findingMetadataById: evaluation.findingMetadataById,
        })
      : pendingScanId;

    return {
      evaluation: {
        ...evaluation,
        assessment: {
          ...evaluation.assessment,
          id: persistedScanId,
        },
      },

      persistedScanId,
      message: "Wallet security scan completed",
      providersUsed: resolvedIntel?.providersUsed ?? [],
    };
  }

  const simulation = await simulateSerializedTransaction({
    serializedTransaction,
    network,
    targetWallet: walletAddress,
  });

  const effectiveWallet = walletAddress ?? simulation.feePayer ?? "";
  if (!effectiveWallet || !isValidSolanaAddress(effectiveWallet)) {
    throw new Error(
      "Unable to resolve a valid target wallet address or fee payer from the transaction.",
    );
  }

  const addressesToCheck = Array.from(
    new Set([effectiveWallet, ...simulation.accountsInvolved]),
  ).slice(0, 50);

  const [threatIntel, heliusHistory, resolvedIntel] = await Promise.all([
    checkThreatLabels({ addresses: addressesToCheck, network }),
    fetchHeliusTransfers({ walletAddress: effectiveWallet, network, limit: 25 }),
    fundingGraph
      ? Promise.resolve(null)
      : resolveWalletIntelligenceSignals({
          address: effectiveWallet,
          network,
        }),
  ]);

  const effectiveFundingGraph = fundingGraph ?? resolvedIntel?.fundingGraph;

  const evaluation = evaluateWalletRisk({
    scanId: pendingScanId,
    walletAddress: effectiveWallet,
    network,
    analyzedAt,
    threatIntel,
    heliusHistory,
    simulation,
    fundingGraph: effectiveFundingGraph,
    externalThreatIntelligenceScore:
      resolvedIntel?.threatIntelligenceScore ?? null,
    graphMetadata: resolvedIntel
      ? {
          relationDepth: resolvedIntel.relationDepth,
          primaryClusterId: resolvedIntel.primaryClusterId,
        }
      : undefined,
  });

  const persistedScanId = persist
    ? await persistAssessmentToSupabase({
        assessment: evaluation.assessment,
        sourceLabel:
          simulation.dataSource === "live"
            ? "solana_rpc_simulation"
            : heliusHistory.source,
        findingMetadataById: evaluation.findingMetadataById,
      })
    : pendingScanId;

  return {
    evaluation: {
      ...evaluation,
      assessment: {
        ...evaluation.assessment,
        id: persistedScanId,
      },
    },
    persistedScanId,
    message: "Transaction simulation and risk scan completed",
    providersUsed: resolvedIntel?.providersUsed ?? [],
  };
}
