import { clampScore, getRiskLevelFromScore } from "@/constants/risk.constants";
import { shortenAddress } from "@/lib/solana/utils";
import type {
  ClusterSummary,
  CommonFunderCluster,
  FundingSourceSummary,
  IntelligenceFindingDetail,
  IntelligenceSubScores,
  RelatedWalletSummary,
  RelationDepth,
  RelationDepthLabel,
} from "@/types/api.types";
import type {
  GraphEdge,
  GraphNode,
  RiskLevel,
  ThreatLabel,
  Transfer,
} from "@/types/common.types";

export interface ClusterAnalysisInput {
  targetAddress: string;
  hop1Addresses: string[];
  hop2Addresses: string[];
  fundingEdges: Array<GraphEdge & { hop: 1 | 2 }>;
  transfersByWallet: Map<string, Transfer[]>;
  labelsByAddress: Map<string, ThreatLabel[]>;
}

export interface ClusterAnalysisOutput {
  relationDepth: RelationDepth;
  relationDepthLabel: RelationDepthLabel;
  clusterIds: string[];
  primaryClusterId: string | null;
  relatedWallets: RelatedWalletSummary[];
  fundingSources: FundingSourceSummary[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  findings: IntelligenceFindingDetail[];
  subScores: IntelligenceSubScores;
  graphRiskScore: number;
  graphRiskLevel: RiskLevel;
  reasons: string[];
  clusterSummary: ClusterSummary;
}

const SYBIL_BURST_WINDOW_SECONDS = 900; // 15 minutes
const SYBIL_MIN_OUTGOING_RECIPIENTS = 3;
const BURNER_PASSTHROUGH_WINDOW_SECONDS = 3600; // 1 hour
const BURNER_MIN_FORWARD_RATIO = 0.7;

function makeClusterId(funderAddress: string, hop: 1 | 2): string {
  return `CLU-${funderAddress.slice(0, 8)}-H${hop}`;
}

function toEpochSeconds(isoTimestamp: string): number {
  const ms = Date.parse(isoTimestamp);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function getTimeSpanSeconds(timestamps: string[]): number {
  const epochs = timestamps.map(toEpochSeconds).filter((t) => t > 0);
  if (epochs.length <= 1) return 0;
  return Math.max(...epochs) - Math.min(...epochs);
}

function scoreLabelsForAddress(
  labels: ThreatLabel[],
  hopWeight: number
): number {
  if (labels.length === 0) return 0;
  let best = 0;
  for (const label of labels) {
    const verificationMultiplier = label.verified ? 1.0 : 0.75;
    const weighted = label.confidence * hopWeight * verificationMultiplier;
    if (weighted > best) best = weighted;
  }
  return clampScore(best);
}

/**
 * Evaluates 2-hop funding graph structure, Sybil/bundling common-funder clusters,
 * rapid pass-through burner hops, and threat label exposure.
 */
export function analyzeClustersAndScore(
  input: ClusterAnalysisInput
): ClusterAnalysisOutput {
  const {
    targetAddress,
    hop1Addresses,
    hop2Addresses,
    fundingEdges,
    transfersByWallet,
    labelsByAddress,
  } = input;

  const findings: IntelligenceFindingDetail[] = [];
  const commonFunders: CommonFunderCluster[] = [];
  const nodeScores = new Map<string, number>();
  const walletClusterMap = new Map<string, string>();

  let findingIdx = 1;
  const nextId = (prefix: string) => `${prefix}-${findingIdx++}`;

  // 1. Threat Intelligence Matching (T score, 0-100)
  // Differentiate Hop 0 (direct target), Hop 1 (direct funder), and Hop 2 (indirect funder).
  let threatScore = 0;
  let matchedThreatLabelsCount = 0;

  const hopMap = new Map<string, 0 | 1 | 2>();
  hopMap.set(targetAddress, 0);
  for (const addr of hop1Addresses) {
    if (!hopMap.has(addr)) hopMap.set(addr, 1);
  }
  for (const addr of hop2Addresses) {
    if (!hopMap.has(addr)) hopMap.set(addr, 2);
  }

  for (const [address, hop] of hopMap.entries()) {
    const labels = labelsByAddress.get(address) ?? [];
    if (labels.length === 0) continue;

    matchedThreatLabelsCount += labels.length;
    const hopWeight = hop === 0 ? 1.0 : hop === 1 ? 0.75 : 0.45;
    const addrThreatScore = scoreLabelsForAddress(labels, hopWeight);
    threatScore = Math.max(threatScore, addrThreatScore);
    nodeScores.set(address, Math.max(nodeScores.get(address) ?? 0, addrThreatScore));

    for (const label of labels) {
      const relatedEdge = fundingEdges.find(
        (e) => e.source === address || e.target === address
      );
      const evidenceType =
        hop === 0
          ? "threat_intelligence"
          : hop === 1
            ? "direct_funding"
            : "indirect_funding";

      findings.push({
        id: nextId("threat"),
        type: evidenceType,
        severity: getRiskLevelFromScore(addrThreatScore),
        description:
          hop === 0
            ? `Target wallet ${shortenAddress(address)} matches threat label "${label.category}" (${label.source}).`
            : `Hop-${hop} funder ${shortenAddress(address)} matches threat label "${label.category}" (${label.source}), creating indirect funding exposure.`,
        confidence: clampScore(label.confidence * (label.verified ? 1 : 0.8)),
        source: label.source,
        signature: relatedEdge?.signature,
        metadata: {
          hop,
          flaggedAddress: address,
          category: label.category,
          verified: label.verified,
        },
      });
    }
  }

  // 2. Common Funder Detection (Hop 2 -> multiple Hop 1 wallets -> Target)
  let fundingGraphScore = 0;
  const hop2ToHop1Edges = new Map<string, Array<GraphEdge & { hop: 1 | 2 }>>();
  for (const edge of fundingEdges) {
    if (edge.hop === 2) {
      const list = hop2ToHop1Edges.get(edge.source) ?? [];
      list.push(edge);
      hop2ToHop1Edges.set(edge.source, list);
    }
  }

  let hasSybilPattern = false;
  const clusterWalletsSet = new Set<string>();

  for (const [funderAddress, edgesFromFunder] of hop2ToHop1Edges.entries()) {
    const uniqueFundedHop1 = Array.from(
      new Set(edgesFromFunder.map((e) => e.target))
    );
    if (uniqueFundedHop1.length >= 2) {
      hasSybilPattern = true;
      const clusterId = makeClusterId(funderAddress, 2);
      const totalAmountLamports = edgesFromFunder.reduce(
        (sum, e) => sum + e.amount,
        0
      );
      const windowSeconds = getTimeSpanSeconds(
        edgesFromFunder.map((e) => e.timestamp)
      );
      const isTightWindow = windowSeconds <= SYBIL_BURST_WINDOW_SECONDS;
      const clusterPoints = Math.min(
        60,
        25 + (uniqueFundedHop1.length - 1) * 15 + (isTightWindow ? 15 : 0)
      );
      fundingGraphScore = Math.max(fundingGraphScore, clusterPoints);

      for (const w of uniqueFundedHop1) {
        clusterWalletsSet.add(w);
        walletClusterMap.set(w, clusterId);
        nodeScores.set(w, Math.max(nodeScores.get(w) ?? 0, 55));
      }
      clusterWalletsSet.add(funderAddress);
      walletClusterMap.set(funderAddress, clusterId);
      nodeScores.set(
        funderAddress,
        Math.max(nodeScores.get(funderAddress) ?? 0, clusterPoints)
      );

      commonFunders.push({
        clusterId,
        funderAddress,
        funderHop: 2,
        fundedWallets: uniqueFundedHop1,
        totalAmountLamports,
        windowSeconds,
        signatures: edgesFromFunder.map((e) => e.signature),
        reason: `Single Hop-2 source funded ${uniqueFundedHop1.length} distinct Hop-1 wallets connected to target within ${windowSeconds}s.`,
      });

      findings.push({
        id: nextId("cluster"),
        type: "indirect_funding",
        severity: getRiskLevelFromScore(clusterPoints),
        description: `Common-funder cluster [${clusterId}] detected: ${shortenAddress(
          funderAddress
        )} (Hop 2) funded ${uniqueFundedHop1.length} Hop-1 wallets feeding target (${
          isTightWindow ? `burst within ${windowSeconds}s` : `span ${windowSeconds}s`
        }).`,
        confidence: isTightWindow ? 85 : 70,
        source: "aegissig-cluster-detector",
        signature: edgesFromFunder[0]?.signature,
        metadata: {
          clusterId,
          funderAddress,
          funderHop: 2,
          fundedWallets: uniqueFundedHop1,
          windowSeconds,
          totalAmountLamports,
        },
      });
    }
  }

  // 3. Dispenser / Sybil Burst Detection (funder sprays >= 3 distinct wallets within 15 min)
  const inspectedSenders = new Set<string>([...hop1Addresses, ...hop2Addresses]);
  for (const sender of inspectedSenders) {
    const txs = transfersByWallet.get(sender) ?? [];
    const outgoing = txs.filter(
      (t) => t.fromAddress === sender && t.toAddress !== sender
    );
    if (outgoing.length < SYBIL_MIN_OUTGOING_RECIPIENTS) continue;

    // Sort outgoing transfers chronologically to find tight burst windows
    const sorted = [...outgoing].sort(
      (a, b) => toEpochSeconds(a.timestamp) - toEpochSeconds(b.timestamp)
    );

    let bestBurstRecipients: string[] = [];
    let bestBurstWindow = 0;
    let bestBurstTotal = 0;
    let bestBurstSigs: string[] = [];

    for (let i = 0; i < sorted.length; i++) {
      const startEpoch = toEpochSeconds(sorted[i].timestamp);
      const recipients = new Set<string>();
      const sigs: string[] = [];
      let total = 0;
      let endEpoch = startEpoch;

      for (let j = i; j < sorted.length; j++) {
        const curEpoch = toEpochSeconds(sorted[j].timestamp);
        if (curEpoch - startEpoch <= SYBIL_BURST_WINDOW_SECONDS) {
          recipients.add(sorted[j].toAddress);
          sigs.push(sorted[j].signature);
          total += sorted[j].amount;
          endEpoch = curEpoch;
        } else {
          break;
        }
      }

      if (recipients.size > bestBurstRecipients.length) {
        bestBurstRecipients = Array.from(recipients);
        bestBurstWindow = endEpoch - startEpoch;
        bestBurstTotal = total;
        bestBurstSigs = sigs;
      }
    }

    if (bestBurstRecipients.length >= SYBIL_MIN_OUTGOING_RECIPIENTS) {
      hasSybilPattern = true;
      const hop = hopMap.get(sender) === 1 ? 1 : 2;
      const clusterId =
        walletClusterMap.get(sender) ?? makeClusterId(sender, hop);
      const burstScore = Math.min(
        75,
        35 + (bestBurstRecipients.length - SYBIL_MIN_OUTGOING_RECIPIENTS) * 10
      );
      fundingGraphScore = Math.max(fundingGraphScore, burstScore);
      nodeScores.set(sender, Math.max(nodeScores.get(sender) ?? 0, burstScore));

      for (const r of bestBurstRecipients) {
        clusterWalletsSet.add(r);
        if (hopMap.has(r) && !walletClusterMap.has(r)) {
          walletClusterMap.set(r, clusterId);
        }
      }
      clusterWalletsSet.add(sender);
      walletClusterMap.set(sender, clusterId);

      // Avoid duplicating the exact same funder if already recorded from Hop-2 diamond check
      if (!commonFunders.some((c) => c.funderAddress === sender)) {
        commonFunders.push({
          clusterId,
          funderAddress: sender,
          funderHop: hop,
          fundedWallets: bestBurstRecipients,
          totalAmountLamports: bestBurstTotal,
          windowSeconds: bestBurstWindow,
          signatures: bestBurstSigs.slice(0, 10),
          reason: `Wallet dispersed funds to ${bestBurstRecipients.length} distinct recipients within ${bestBurstWindow}s (Sybil/bundling dispersion pattern).`,
        });
      }

      findings.push({
        id: nextId("sybil"),
        type: hop === 1 ? "direct_funding" : "indirect_funding",
        severity: getRiskLevelFromScore(burstScore),
        description: `Sybil/bundling dispersion [${clusterId}] detected: Hop-${hop} wallet ${shortenAddress(
          sender
        )} funded ${bestBurstRecipients.length} distinct wallets within ${bestBurstWindow}s.`,
        confidence: 80,
        source: "aegissig-sybil-detector",
        signature: bestBurstSigs[0],
        metadata: {
          clusterId,
          funderAddress: sender,
          hop,
          recipientCount: bestBurstRecipients.length,
          windowSeconds: bestBurstWindow,
        },
      });
    }
  }

  // 4. Rapid Pass-Through / Burner Hop Detection (Hop 2 -> Hop 1 -> Target within 1 hour)
  let hasBurnerPassThrough = false;
  for (const hop1 of hop1Addresses) {
    const incomingToHop1 = fundingEdges.filter(
      (e) => e.hop === 2 && e.target === hop1
    );
    const outgoingToTarget = fundingEdges.filter(
      (e) => e.hop === 1 && e.source === hop1 && e.target === targetAddress
    );

    if (incomingToHop1.length === 0 || outgoingToTarget.length === 0) continue;

    for (const outEdge of outgoingToTarget) {
      const outTime = toEpochSeconds(outEdge.timestamp);
      const matchingIn = incomingToHop1.find((inEdge) => {
        const inTime = toEpochSeconds(inEdge.timestamp);
        const delta = outTime - inTime;
        return (
          delta >= 0 &&
          delta <= BURNER_PASSTHROUGH_WINDOW_SECONDS &&
          inEdge.amount > 0 &&
          outEdge.amount / inEdge.amount >= BURNER_MIN_FORWARD_RATIO
        );
      });

      if (matchingIn) {
        hasBurnerPassThrough = true;
        fundingGraphScore = Math.min(100, fundingGraphScore + 25);
        nodeScores.set(hop1, Math.max(nodeScores.get(hop1) ?? 0, 50));

        findings.push({
          id: nextId("burner"),
          type: "behavioral_anomaly",
          severity: "medium",
          description: `Rapid pass-through detected via ${shortenAddress(
            hop1
          )}: forwarded funds from ${shortenAddress(
            matchingIn.source
          )} to target within ${
            outTime - toEpochSeconds(matchingIn.timestamp)
          }s.`,
          confidence: 75,
          source: "aegissig-burner-detector",
          signature: outEdge.signature,
          metadata: {
            burnerAddress: hop1,
            upstreamSource: matchingIn.source,
            inboundAmount: matchingIn.amount,
            outboundAmount: outEdge.amount,
          },
        });
        break;
      }
    }
  }

  // 5. Threat-exposure propagation to fundingGraphScore (G)
  if (threatScore > 0) {
    const exposureBonus = threatScore * 0.35;
    fundingGraphScore = clampScore(Math.max(fundingGraphScore, exposureBonus));
  }

  threatScore = clampScore(threatScore);
  fundingGraphScore = clampScore(fundingGraphScore);

  // Target node's graph-derived score combines T and G normalized to 0-100
  const normalizedGraphScore = clampScore(
    (0.4 * threatScore + 0.3 * fundingGraphScore) / 0.7
  );
  const graphRiskScore = Math.round(normalizedGraphScore);

  nodeScores.set(
    targetAddress,
    Math.max(nodeScores.get(targetAddress) ?? 0, normalizedGraphScore)
  );

  const nodes: GraphNode[] = [];
  for (const [address, hop] of hopMap.entries()) {
    const score = clampScore(nodeScores.get(address) ?? 0);
    nodes.push({
      id: address,
      address,
      riskScore: score,
      riskLevel: getRiskLevelFromScore(score),
      hop,
    });
  }

  const edges: GraphEdge[] = fundingEdges.map(
    ({ id, source, target, amount, signature, timestamp }) => ({
      id,
      source,
      target,
      amount,
      signature,
      timestamp,
    })
  );

  const relationDepth: RelationDepth =
    hop2Addresses.length > 0 ? 2 : hop1Addresses.length > 0 ? 1 : 0;
  const relationDepthLabel: RelationDepthLabel =
    relationDepth === 2
      ? "2-hop"
      : relationDepth === 1
        ? "1-hop"
        : "0-hop";

  const clusterIds = Array.from(
    new Set(commonFunders.map((c) => c.clusterId))
  );
  const primaryClusterId = clusterIds[0] ?? null;

  // Build structured relatedWallets & fundingSources for Orang 2 (2A)
  const relatedWallets: RelatedWalletSummary[] = [];
  for (const [address, hop] of hopMap.entries()) {
    if (hop === 0) continue;
    const inboundOrOutbound = fundingEdges.filter(
      (e) => e.source === address && e.hop === hop
    );
    const totalAmountLamports = inboundOrOutbound.reduce(
      (sum, e) => sum + e.amount,
      0
    );
    const score = clampScore(nodeScores.get(address) ?? 0);
    const clusterId = walletClusterMap.get(address) ?? null;

    relatedWallets.push({
      address,
      hop,
      relationDepthLabel: hop === 1 ? "1-hop" : "2-hop",
      role:
        clusterId && commonFunders.some((c) => c.funderAddress === address)
          ? "cluster_funder"
          : hop === 1
            ? "direct_funder"
            : "indirect_funder",
      totalAmountLamports,
      transferCount: inboundOrOutbound.length,
      riskScore: score,
      riskLevel: getRiskLevelFromScore(score),
      clusterId,
    });
  }

  const fundingSourcesMap = new Map<
    string,
    {
      funderAddress: string;
      hop: 1 | 2;
      recipients: Set<string>;
      totalAmountLamports: number;
      signatures: Set<string>;
    }
  >();

  for (const edge of fundingEdges) {
    const key = `${edge.hop}:${edge.source}`;
    const entry = fundingSourcesMap.get(key) ?? {
      funderAddress: edge.source,
      hop: edge.hop,
      recipients: new Set<string>(),
      totalAmountLamports: 0,
      signatures: new Set<string>(),
    };
    entry.recipients.add(edge.target);
    entry.totalAmountLamports += edge.amount;
    entry.signatures.add(edge.signature);
    fundingSourcesMap.set(key, entry);
  }

  const fundingSources: FundingSourceSummary[] = Array.from(
    fundingSourcesMap.values()
  ).map((entry) => ({
    funderAddress: entry.funderAddress,
    hop: entry.hop,
    relationDepthLabel: entry.hop === 1 ? "1-hop" : "2-hop",
    fundedRecipients: Array.from(entry.recipients),
    totalAmountLamports: entry.totalAmountLamports,
    signatures: Array.from(entry.signatures),
    isThreatLabeled: (labelsByAddress.get(entry.funderAddress)?.length ?? 0) > 0,
    clusterId: walletClusterMap.get(entry.funderAddress) ?? null,
  }));

  const reasons =
    findings.length > 0
      ? findings.map((f) => f.description)
      : [
          "No suspicious funding cluster, burner pass-through, or threat-labeled source detected within 2 hops",
        ];

  const weightedContribution =
    Math.round((0.4 * threatScore + 0.3 * fundingGraphScore) * 100) / 100;

  return {
    relationDepth,
    relationDepthLabel,
    clusterIds,
    primaryClusterId,
    relatedWallets,
    fundingSources,
    nodes,
    edges,
    findings,
    subScores: {
      threatIntelligence: threatScore,
      fundingGraph: fundingGraphScore,
      weightedContribution,
    },
    graphRiskScore,
    graphRiskLevel: getRiskLevelFromScore(normalizedGraphScore),
    reasons,
    clusterSummary: {
      clusterIds,
      primaryClusterId,
      commonFunders,
      suspectedClusterSize: clusterWalletsSet.size,
      hasSybilPattern,
      hasBurnerPassThrough,
      matchedThreatLabelsCount,
    },
  };
}


