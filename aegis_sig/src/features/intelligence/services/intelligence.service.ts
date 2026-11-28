import { z } from "zod";
import { assertValidSolanaAddress, isValidSolanaAddress } from "@/lib/solana/utils";
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { lookupThreatLabels } from "@/services/threat-intel.service";
import {
  analyzeClustersAndScore,
} from "@/features/intelligence/services/cluster-detector.service";
import {
  buildTwoHopFundingGraph,
  type WalletTransferFetcher,
} from "@/features/intelligence/services/funding-graph.service";
import type {
  AnalyzeIntelligenceRequest,
  IntelligenceAnalysisResult,
  IntelligenceFindingDetail,
} from "@/types/api.types";
import type {
  GraphEdge,
  GraphNode,
  RiskLevel,
  SolanaNetwork,
  ThreatLabel,
  Transfer,
} from "@/types/common.types";
import { clampScore, getRiskLevelFromScore } from "@/constants/risk.constants";

export const analyzeIntelligenceSchema = z.object({
  address: z
    .string()
    .min(32)
    .max(44)
    .refine(isValidSolanaAddress, "Invalid Solana base58 wallet address"),
  network: z.enum(["devnet", "mainnet-beta"]),
  scanId: z.string().uuid().optional(),
  maxHop1Funders: z.number().int().min(1).max(20).optional(),
  maxHop2FundersPerNode: z.number().int().min(1).max(10).optional(),
  txLimitPerWallet: z.number().int().min(5).max(100).optional(),
});

export interface AnalyzeIntelligenceDependencies {
  fetchTransfers?: WalletTransferFetcher;
  lookupThreats?: (
    addresses: string[],
    network: SolanaNetwork
  ) => Promise<{
    labelsByAddress: Map<string, ThreatLabel[]>;
    status: "available" | "unavailable";
    reason?: string;
  }>;
  persistResults?: boolean;
}

async function persistIntelligenceToSupabase(
  scanId: string,
  network: SolanaNetwork,
  transfers: Transfer[],
  edges: Array<GraphEdge & { hop: 1 | 2 }>,
  findings: IntelligenceFindingDetail[]
): Promise<void> {
  if (!isSupabaseServerConfigured()) return;

  const supabase = createSupabaseServerClient();

  if (transfers.length > 0) {
    const transferRows = transfers.map((t) => ({
      signature: t.signature,
      network,
      from_address: t.fromAddress,
      to_address: t.toAddress,
      amount: t.amount,
      mint: t.mint,
      block_time: t.timestamp,
      scan_id: scanId,
    }));

    await supabase
      .from("wallet_transfers")
      .upsert(transferRows, { onConflict: "network,signature", ignoreDuplicates: true });
  }

  if (edges.length > 0) {
    const edgeRows = edges.map((e) => ({
      scan_id: scanId,
      source_address: e.source,
      target_address: e.target,
      hop: e.hop,
      transfer_signature: e.signature,
      amount: e.amount,
    }));

    await supabase.from("graph_edges").insert(edgeRows);
  }

  if (findings.length > 0) {
    const findingRows = findings.map((f) => ({
      scan_id: scanId,
      evidence_type: f.type,
      severity: f.severity,
      description: f.description,
      confidence: f.confidence,
      source: f.source,
      signature: f.signature ?? null,
      metadata: f.metadata ?? {},
    }));

    await supabase.from("risk_findings").insert(findingRows);
  }
}

/**
 * Main entry point for Orang 3 (Wallet Graph & Cluster Analyst).
 * Executes 2-hop funding graph construction, Sybil/bundling cluster detection,
 * threat-label matching, and returns T & G sub-scores + graph + findings for Orang 2 and Orang 4.
 */
export async function analyzeWalletIntelligence(
  rawInput: AnalyzeIntelligenceRequest,
  deps: AnalyzeIntelligenceDependencies = {}
): Promise<IntelligenceAnalysisResult> {
  const parsed = analyzeIntelligenceSchema.parse(rawInput);
  const targetAddress = assertValidSolanaAddress(parsed.address);

  const graph = await buildTwoHopFundingGraph({
    targetAddress,
    network: parsed.network,
    maxHop1Funders: parsed.maxHop1Funders,
    maxHop2FundersPerNode: parsed.maxHop2FundersPerNode,
    txLimitPerWallet: parsed.txLimitPerWallet,
    fetchTransfers: deps.fetchTransfers,
  });

  const allDiscoveredAddresses = Array.from(
    new Set([targetAddress, ...graph.hop1Addresses, ...graph.hop2Addresses])
  );

  const threatLookup = await (deps.lookupThreats ?? lookupThreatLabels)(
    allDiscoveredAddresses,
    parsed.network
  );

  const analysis = analyzeClustersAndScore({
    targetAddress,
    hop1Addresses: graph.hop1Addresses,
    hop2Addresses: graph.hop2Addresses,
    fundingEdges: graph.fundingEdges,
    transfersByWallet: graph.transfersByWallet,
    labelsByAddress: threatLookup.labelsByAddress,
  });

  const availabilityReasons: string[] = [...graph.partialFailures];
  if (threatLookup.status === "unavailable") {
    availabilityReasons.push(
      `Threat intelligence lookup unavailable: ${threatLookup.reason ?? "not configured"}`
    );
  }

  const availability =
    graph.partialFailures.length > 0 || threatLookup.status === "unavailable"
      ? "partial"
      : "complete";

  if (parsed.scanId && deps.persistResults !== false) {
    await persistIntelligenceToSupabase(
      parsed.scanId,
      parsed.network,
      graph.allTransfers,
      graph.fundingEdges,
      analysis.findings
    );
  }

  return {
    scanId: parsed.scanId ?? null,
    targetAddress,
    network: parsed.network,
    dataSource: "live",
    providersUsed: graph.providersUsed,
    availability,
    availabilityReason:
      availabilityReasons.length > 0
        ? availabilityReasons.join(" | ")
        : undefined,
    relationDepth: analysis.relationDepth,
    relationDepthLabel: analysis.relationDepthLabel,
    clusterIds: analysis.clusterIds,
    primaryClusterId: analysis.primaryClusterId,
    relatedWallets: analysis.relatedWallets,
    fundingSources: analysis.fundingSources,
    nodes: analysis.nodes,
    edges: analysis.edges,
    findings: analysis.findings,
    subScores: analysis.subScores,
    graphRiskScore: analysis.graphRiskScore,
    graphRiskLevel: analysis.graphRiskLevel,
    reasons: analysis.reasons,
    clusterSummary: analysis.clusterSummary,
    analyzedAt: new Date().toISOString(),
  };
}

interface StoredScanRow {
  id: string;
  wallet_address: string;
  network: SolanaNetwork;
  risk_score: number;
  risk_level: RiskLevel;
  analyzed_at: string | null;
  created_at: string;
}

interface StoredEdgeRow {
  id: string;
  source_address: string;
  target_address: string;
  hop: 1 | 2;
  transfer_signature: string | null;
  amount: number;
  created_at: string;
}

interface StoredFindingRow {
  id: string;
  evidence_type: IntelligenceFindingDetail["type"];
  severity: RiskLevel;
  description: string;
  confidence: number;
  source: string;
  signature: string | null;
  metadata: Record<string, unknown> | null;
}

/**
 * Loads a cached 2-hop graph & findings from Supabase for a given `scanId`.
 * Used by `GET /api/intelligence/[id]`.
 */
export async function getIntelligenceByScanId(
  scanId: string
): Promise<IntelligenceAnalysisResult | null> {
  if (!isSupabaseServerConfigured()) {
    throw new Error("Supabase server credentials are not configured");
  }

  const supabase = createSupabaseServerClient();

  const { data: scan, error: scanError } = await supabase
    .from("wallet_scans")
    .select("id, wallet_address, network, risk_score, risk_level, analyzed_at, created_at")
    .eq("id", scanId)
    .maybeSingle();

  if (scanError) {
    throw new Error(`Failed to fetch scan: ${scanError.message}`);
  }
  if (!scan) return null;

  const typedScan = scan as StoredScanRow;

  const [{ data: edgeRows, error: edgeError }, { data: findingRows, error: findingError }] =
    await Promise.all([
      supabase
        .from("graph_edges")
        .select("id, source_address, target_address, hop, transfer_signature, amount, created_at")
        .eq("scan_id", scanId),
      supabase
        .from("risk_findings")
        .select("id, evidence_type, severity, description, confidence, source, signature, metadata")
        .eq("scan_id", scanId),
    ]);

  if (edgeError) {
    throw new Error(`Failed to fetch graph edges: ${edgeError.message}`);
  }
  if (findingError) {
    throw new Error(`Failed to fetch risk findings: ${findingError.message}`);
  }

  const typedEdges = (edgeRows ?? []) as StoredEdgeRow[];
  const typedFindings = (findingRows ?? []) as StoredFindingRow[];

  const hopByAddress = new Map<string, 0 | 1 | 2>();
  hopByAddress.set(typedScan.wallet_address, 0);

  for (const edge of typedEdges) {
    if (edge.hop === 1) {
      if (!hopByAddress.has(edge.source_address)) {
        hopByAddress.set(edge.source_address, 1);
      }
    } else if (edge.hop === 2) {
      if (!hopByAddress.has(edge.target_address)) {
        hopByAddress.set(edge.target_address, 1);
      }
      if (!hopByAddress.has(edge.source_address)) {
        hopByAddress.set(edge.source_address, 2);
      }
    }
  }

  const nodes: GraphNode[] = Array.from(hopByAddress.entries()).map(
    ([address, hop]) => {
      const score =
        hop === 0 ? clampScore(Number(typedScan.risk_score)) : 0;
      return {
        id: address,
        address,
        riskScore: score,
        riskLevel: hop === 0 ? typedScan.risk_level : "low",
        hop,
      };
    }
  );

  const edges: GraphEdge[] = typedEdges.map((e) => ({
    id: e.id,
    source: e.source_address,
    target: e.target_address,
    amount: Number(e.amount),
    signature: e.transfer_signature ?? "",
    timestamp: e.created_at,
  }));

  const findings: IntelligenceFindingDetail[] = typedFindings.map((f) => ({
    id: f.id,
    type: f.evidence_type,
    severity: f.severity,
    description: f.description,
    confidence: Number(f.confidence),
    source: f.source,
    signature: f.signature ?? undefined,
    metadata: f.metadata ?? undefined,
  }));

  const cachedHasHop2 = typedEdges.some((e) => e.hop === 2);
  const cachedHasHop1 = typedEdges.some((e) => e.hop === 1);
  const cachedRelationDepth = cachedHasHop2 ? 2 : cachedHasHop1 ? 1 : 0;
  const cachedRelationDepthLabel =
    cachedRelationDepth === 2
      ? "2-hop"
      : cachedRelationDepth === 1
        ? "1-hop"
        : "0-hop";

  const cachedClusterIds = Array.from(
    new Set(
      findings
        .map((f) =>
          typeof f.metadata?.clusterId === "string" ? f.metadata.clusterId : null
        )
        .filter((id): id is string => id !== null)
    )
  );
  const cachedPrimaryClusterId = cachedClusterIds[0] ?? null;

  const cachedRelatedWallets = nodes
    .filter((n): n is GraphNode & { hop: 1 | 2 } => n.hop === 1 || n.hop === 2)
    .map((n) => {
      const outgoing = typedEdges.filter(
        (e) => e.source_address === n.address && e.hop === n.hop
      );
      return {
        address: n.address,
        hop: n.hop,
        relationDepthLabel: (n.hop === 1 ? "1-hop" : "2-hop") as "1-hop" | "2-hop",
        role: (n.hop === 1 ? "direct_funder" : "indirect_funder") as
          | "direct_funder"
          | "indirect_funder",
        totalAmountLamports: outgoing.reduce(
          (sum, e) => sum + Number(e.amount),
          0
        ),
        transferCount: outgoing.length,
        riskScore: n.riskScore,
        riskLevel: n.riskLevel,
        clusterId: cachedPrimaryClusterId,
      };
    });

  const cachedFundingSourcesMap = new Map<
    string,
    {
      funderAddress: string;
      hop: 1 | 2;
      recipients: Set<string>;
      totalAmountLamports: number;
      signatures: Set<string>;
    }
  >();

  for (const edge of typedEdges) {
    const key = `${edge.hop}:${edge.source_address}`;
    const entry = cachedFundingSourcesMap.get(key) ?? {
      funderAddress: edge.source_address,
      hop: edge.hop,
      recipients: new Set<string>(),
      totalAmountLamports: 0,
      signatures: new Set<string>(),
    };
    entry.recipients.add(edge.target_address);
    entry.totalAmountLamports += Number(edge.amount);
    if (edge.transfer_signature) entry.signatures.add(edge.transfer_signature);
    cachedFundingSourcesMap.set(key, entry);
  }

  const cachedFundingSources = Array.from(cachedFundingSourcesMap.values()).map(
    (entry) => ({
      funderAddress: entry.funderAddress,
      hop: entry.hop,
      relationDepthLabel: (entry.hop === 1 ? "1-hop" : "2-hop") as
        | "1-hop"
        | "2-hop",
      fundedRecipients: Array.from(entry.recipients),
      totalAmountLamports: entry.totalAmountLamports,
      signatures: Array.from(entry.signatures),
      isThreatLabeled: findings.some(
        (f) => f.metadata?.flaggedAddress === entry.funderAddress
      ),
      clusterId: cachedPrimaryClusterId,
    })
  );

  const cachedScore = Math.round(clampScore(Number(typedScan.risk_score)));

  return {
    scanId: typedScan.id,
    targetAddress: typedScan.wallet_address,
    network: typedScan.network,
    dataSource: "cached",
    availability: "complete",
    relationDepth: cachedRelationDepth,
    relationDepthLabel: cachedRelationDepthLabel,
    clusterIds: cachedClusterIds,
    primaryClusterId: cachedPrimaryClusterId,
    relatedWallets: cachedRelatedWallets,
    fundingSources: cachedFundingSources,
    nodes,
    edges,
    findings,
    subScores: {
      threatIntelligence: 0,
      fundingGraph: clampScore(Number(typedScan.risk_score)),
      weightedContribution: 0,
    },
    graphRiskScore: cachedScore,
    graphRiskLevel: getRiskLevelFromScore(Number(typedScan.risk_score)),
    reasons:
      findings.length > 0
        ? findings.map((f) => f.description)
        : [
            "No suspicious funding cluster or threat-labeled source recorded for this scan",
          ],
    clusterSummary: {
      clusterIds: cachedClusterIds,
      primaryClusterId: cachedPrimaryClusterId,
      commonFunders: [],
      suspectedClusterSize: 0,
      hasSybilPattern: findings.some(
        (f) =>
          f.source === "aegissig-cluster-detector" ||
          f.source === "aegissig-sybil-detector"
      ),
      hasBurnerPassThrough: findings.some(
        (f) => f.source === "aegissig-burner-detector"
      ),
      matchedThreatLabelsCount: findings.filter(
        (f) =>
          f.type === "threat_intelligence" ||
          f.type === "direct_funding" ||
          f.type === "indirect_funding"
      ).length,
    },
    analyzedAt: typedScan.analyzed_at ?? typedScan.created_at,
  };
}


