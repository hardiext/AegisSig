import { RISK_THRESHOLDS, RISK_WEIGHTS,  getRiskLevelFromScore, } from "@/constants/risk.constants";
import type {
  DataSource,
  RiskFinding,
  RiskLevel,
  SolanaNetwork,
  ThreatLabel,
  Transfer,
  WalletRiskAssessment,
} from "@/types/common.types";
import type { FundingGraphSignalInput } from "@/types/api.types";
import type {
  FactorScoreDetail,
  RiskEvaluationOutput,
  RiskFactorKey,
  RiskFindingMetadata,
  TokenDelegationCheckResult,
  TransactionSimulationResult,
} from "@/features/scanner/types/scanner.types";
import type { HeliusHistoryResult } from "@/lib/helius/client";
import type { ThreatIntelCheckResult } from "@/services/threat-intel.service";

const CRITICAL_ESCALATION_MIN_SCORE = 85;
const SEVERE_ESCALATION_MIN_SCORE = 92;

export interface RiskEngineInput {
  scanId: string;
  walletAddress: string;
  network: SolanaNetwork;
  analyzedAt?: string;
  threatIntel: ThreatIntelCheckResult;
  heliusHistory: HeliusHistoryResult;
  simulation?: TransactionSimulationResult;
  tokenDelegations?: TokenDelegationCheckResult;
  /** Optional 2-Hop Funding Graph result supplied by Orang 3's intelligence module. */
  fundingGraph?: FundingGraphSignalInput;
  /** Optional cross-hop (0–2) threat intelligence score from Orang 3. */
  externalThreatIntelligenceScore?: number | null;
  /** Optional graph context metadata from Orang 3. */
  graphMetadata?: {
    relationDepth?: 0 | 1 | 2 | null;
    primaryClusterId?: string | null;
  };
}

function clampScore(score: number): number {
  if (!Number.isFinite(score)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function mapScoreToRiskLevel(score: number): RiskLevel {
  const clamped = clampScore(score);
  if (clamped <= RISK_THRESHOLDS.LOW) {
    return "low";
  }
  if (clamped <= RISK_THRESHOLDS.MEDIUM) {
    return "medium";
  }
  if (clamped <= RISK_THRESHOLDS.HIGH) {
    return "high";
  }
  return "critical";
}

function createFindingId(prefix: string, index: number): string {
  return `${prefix}-${index + 1}-${crypto.randomUUID().slice(0, 8)}`;
}

function scoreThreatIntelligence(params: {
  threatIntel: ThreatIntelCheckResult;
  findings: RiskFinding[];
  metadataById: Record<string, RiskFindingMetadata>;
}): FactorScoreDetail {
  const { threatIntel, findings, metadataById } = params;

  if (threatIntel.status === "unavailable") {
    const id = createFindingId("threat-unavailable", findings.length);
    findings.push({
      id,
      type: "threat_intelligence",
      severity: "medium",
      description:
        "Threat intelligence lookup against Supabase threat_labels is unavailable; target address could not be verified as clean.",
      confidence: 0,
      source: "supabase_threat_intel:unavailable",
    });
    metadataById[id] = {
      factor: "T",
      factorStatus: "unavailable",
      dataSource: "unavailable",
      details: {
        reason: threatIntel.error ?? "threat_labels database check failed.",
      },
    };

    return {
      factor: "T",
      label: "Threat Intelligence",
      weight: RISK_WEIGHTS.THREAT_INTELLIGENCE,
      status: "unavailable",
      rawScore: null,
      effectiveWeight: 0,
      weightedContribution: 0,
      dataSource: "unavailable",
      reason: threatIntel.error,
    };
  }

  const labels: ThreatLabel[] = threatIntel.labels;
  if (labels.length === 0) {
    return {
      factor: "T",
      label: "Threat Intelligence",
      weight: RISK_WEIGHTS.THREAT_INTELLIGENCE,
      status: "available",
      rawScore: 0,
      effectiveWeight: RISK_WEIGHTS.THREAT_INTELLIGENCE,
      weightedContribution: 0,
      dataSource: "live",
    };
  }

  let maxLabelScore = 0;
  labels.forEach((label, idx) => {
    const verifiedBoost = label.verified ? 15 : 0;
    const labelScore = clampScore(label.confidence + verifiedBoost);
    if (labelScore > maxLabelScore) {
      maxLabelScore = labelScore;
    }

    const severity: RiskLevel =
      label.verified && label.confidence >= 80
        ? "critical"
        : labelScore >= 70
          ? "high"
          : "medium";

    const id = createFindingId("threat", idx);
    findings.push({
      id,
      type: "threat_intelligence",
      severity,
      description: `Address ${label.walletAddress} matched ${label.verified ? "verified " : ""}threat label "${label.category}" from ${label.source}.`,
      confidence: clampScore(label.confidence),
      source: `supabase_threat_intel:${label.source}`,
    });
    metadataById[id] = {
      factor: "T",
      factorStatus: "available",
      dataSource: "live",
      unit: "score_0_100",
      details: {
        matchedAddress: label.walletAddress,
        category: label.category,
        verified: label.verified,
        reportedAt: label.reportedAt ?? null,
      },
    };
  });

  return {
    factor: "T",
    label: "Threat Intelligence",
    weight: RISK_WEIGHTS.THREAT_INTELLIGENCE,
    status: "available",
    rawScore: maxLabelScore,
    effectiveWeight: RISK_WEIGHTS.THREAT_INTELLIGENCE,
    weightedContribution: 0,
    dataSource: "live",
  };
}

function scoreFundingGraph(params: {
  fundingGraph?: FundingGraphSignalInput;
  findings: RiskFinding[];
  metadataById: Record<string, RiskFindingMetadata>;
}): FactorScoreDetail {
  const { fundingGraph, findings, metadataById } = params;

  if (
    !fundingGraph ||
    fundingGraph.status !== "available" ||
    fundingGraph.score === null
  ) {
    const status = fundingGraph?.status ?? "unavailable";
    const reason =
      fundingGraph?.reason ??
      "2-hop funding graph from the intelligence module was not provided for this scan.";
    const id = createFindingId("graph-unavailable", findings.length);

    findings.push({
      id,
      type: "indirect_funding",
      severity: "medium",
      description:
        "2-hop funding graph analysis is unavailable; funding exposure risk is marked unknown rather than assumed zero.",
      confidence: 0,
      source: `intelligence_graph:${status}`,
    });
    metadataById[id] = {
      factor: "G",
      factorStatus: status,
      dataSource: "unavailable",
      details: {
        reason,
      },
    };

    return {
      factor: "G",
      label: "Funding Graph Exposure (2-Hop)",
      weight: RISK_WEIGHTS.FUNDING_GRAPH,
      status,
      rawScore: null,
      effectiveWeight: 0,
      weightedContribution: 0,
      dataSource: "unavailable",
      reason,
    };
  }

  for (const graphFinding of fundingGraph.findings) {
    findings.push(graphFinding);
    metadataById[graphFinding.id] = {
      factor: "G",
      factorStatus: "available",
      dataSource: fundingGraph.dataSource,
      unit: "score_0_100",
      details: {
        hop1MatchedCount: fundingGraph.hop1MatchedCount ?? null,
        hop2MatchedCount: fundingGraph.hop2MatchedCount ?? null,
      },
    };
  }

  return {
    factor: "G",
    label: "Funding Graph Exposure (2-Hop)",
    weight: RISK_WEIGHTS.FUNDING_GRAPH,
    status: "available",
    rawScore: clampScore(fundingGraph.score),
    effectiveWeight: RISK_WEIGHTS.FUNDING_GRAPH,
    weightedContribution: 0,
    dataSource: fundingGraph.dataSource,
  };
}

function scoreBehavioralAndContext(params: {
  walletAddress: string;
  heliusHistory: HeliusHistoryResult;
  findings: RiskFinding[];
  metadataById: Record<string, RiskFindingMetadata>;
}): { factorB: FactorScoreDetail; factorW: FactorScoreDetail } {
  const { walletAddress, heliusHistory, findings, metadataById } = params;

  if (heliusHistory.status === "unavailable") {
    const id = createFindingId("behavior-unavailable", findings.length);
    findings.push({
      id,
      type: "behavioral_anomaly",
      severity: "low",
      description:
        "Transaction history via Helius and RPC fallback is unavailable; behavioral anomaly and wallet context are marked unavailable.",
      confidence: 0,
      source: "helius:unavailable",
    });
    metadataById[id] = {
      factor: "B",
      factorStatus: "unavailable",
      dataSource: "unavailable",
      details: { reason: heliusHistory.error ?? "History lookup unavailable." },
    };

    return {
      factorB: {
        factor: "B",
        label: "Behavioral Anomaly",
        weight: RISK_WEIGHTS.BEHAVIORAL_ANOMALY,
        status: "unavailable",
        rawScore: null,
        effectiveWeight: 0,
        weightedContribution: 0,
        dataSource: "unavailable",
        reason: heliusHistory.error,
      },
      factorW: {
        factor: "W",
        label: "Wallet Context",
        weight: RISK_WEIGHTS.WALLET_CONTEXT,
        status: "unavailable",
        rawScore: null,
        effectiveWeight: 0,
        weightedContribution: 0,
        dataSource: "unavailable",
        reason: heliusHistory.error,
      },
    };
  }

  // Wallet Context (W): Note per standard Section 9.2, new wallets are NOT automatically malicious.
  const sigCount = heliusHistory.observedSignatureCount;
  let contextScore = 10;
  if (sigCount === 0) {
    contextScore = 25;
  } else if (sigCount < 5) {
    contextScore = 15;
  } else if (sigCount >= 20) {
    contextScore = 5;
  }

  const factorW: FactorScoreDetail = {
    factor: "W",
    label: "Wallet Context",
    weight: RISK_WEIGHTS.WALLET_CONTEXT,
    status: "available",
    rawScore: contextScore,
    effectiveWeight: RISK_WEIGHTS.WALLET_CONTEXT,
    weightedContribution: 0,
    dataSource: "live",
    reason:
      heliusHistory.source === "solana_rpc_fallback"
        ? heliusHistory.error
        : undefined,
  };

  if (heliusHistory.source === "solana_rpc_fallback") {
    // Parsed transfers unavailable because Helius failed; mark Behavioral Anomaly (B) unavailable.
    const id = createFindingId("helius-fallback", findings.length);
    findings.push({
      id,
      type: "behavioral_anomaly",
      severity: "low",
      description:
        "Parsed Helius transfer history is unavailable; behavioral anomaly scoring is marked unavailable while RPC signature context was retrieved.",
      confidence: 0,
      source: "helius:unavailable",
    });
    metadataById[id] = {
      factor: "B",
      factorStatus: "unavailable",
      dataSource: "unavailable",
      details: {
        observedSignatureCount: sigCount,
        reason: heliusHistory.error,
      },
    };

    return {
      factorB: {
        factor: "B",
        label: "Behavioral Anomaly",
        weight: RISK_WEIGHTS.BEHAVIORAL_ANOMALY,
        status: "unavailable",
        rawScore: null,
        effectiveWeight: 0,
        weightedContribution: 0,
        dataSource: "unavailable",
        reason: heliusHistory.error,
      },
      factorW,
    };
  }

  // Evaluate Behavioral Anomaly (B) using integer lamports for SOL transfers
  const transfers: Transfer[] = heliusHistory.transfers;
  let totalIncomingLamports = BigInt(0);
  let totalOutgoingLamports = BigInt(0);
  let outboundCount = 0;
  let lastOutboundSignature: string | undefined;
  const uniqueCounterparties = new Set<string>();

  for (const transfer of transfers) {
    if (transfer.fromAddress === walletAddress) {
      outboundCount += 1;
      lastOutboundSignature = transfer.signature;
      uniqueCounterparties.add(transfer.toAddress);
      if (transfer.mint === null) {
        totalOutgoingLamports += BigInt(Math.max(0, Math.trunc(transfer.amount)));
      }
    } else if (transfer.toAddress === walletAddress) {
      uniqueCounterparties.add(transfer.fromAddress);
      if (transfer.mint === null) {
        totalIncomingLamports += BigInt(Math.max(0, Math.trunc(transfer.amount)));
      }
    }
  }

  let behavioralScore = 0;
  const heavyOutflowRatio =
    totalIncomingLamports > BigInt(0) &&
    totalOutgoingLamports * BigInt(100) >= totalIncomingLamports * BigInt(95) &&
    outboundCount >= 5;

  if (heavyOutflowRatio) {
    behavioralScore += 45;
    const id = createFindingId("behavior-outflow", findings.length);
    findings.push({
      id,
      type: "behavioral_anomaly",
      severity: "medium",
      description: `High SOL outflow ratio observed across ${outboundCount} recent outbound transfers (${totalOutgoingLamports.toString()} lamports sent vs ${totalIncomingLamports.toString()} lamports received).`,
      confidence: 70,
      source: "helius:live",
      signature: lastOutboundSignature,
    });
    metadataById[id] = {
      factor: "B",
      factorStatus: "available",
      dataSource: "live",
      unit: "lamports",
      details: {
        totalOutgoingLamports: totalOutgoingLamports.toString(),
        totalIncomingLamports: totalIncomingLamports.toString(),
        outboundCount,
      },
    };
  }

  if (outboundCount >= 15 && uniqueCounterparties.size >= 12) {
    behavioralScore += 30;
    const id = createFindingId("behavior-burst", findings.length);
    findings.push({
      id,
      type: "behavioral_anomaly",
      severity: "medium",
      description: `Rapid multi-counterparty outbound activity (${outboundCount} outbound transfers across ${uniqueCounterparties.size} addresses in recent history).`,
      confidence: 65,
      source: "helius:live",
      signature: lastOutboundSignature,
    });
    metadataById[id] = {
      factor: "B",
      factorStatus: "available",
      dataSource: "live",
      details: {
        outboundCount,
        uniqueCounterpartyCount: uniqueCounterparties.size,
      },
    };
  }

  return {
    factorB: {
      factor: "B",
      label: "Behavioral Anomaly",
      weight: RISK_WEIGHTS.BEHAVIORAL_ANOMALY,
      status: "available",
      rawScore: clampScore(behavioralScore),
      effectiveWeight: RISK_WEIGHTS.BEHAVIORAL_ANOMALY,
      weightedContribution: 0,
      dataSource: "live",
    },
    factorW,
  };
}

function scoreApprovalAndSimulationRisk(params: {
  simulation?: TransactionSimulationResult;
  tokenDelegations?: TokenDelegationCheckResult;
  findings: RiskFinding[];
  metadataById: Record<string, RiskFindingMetadata>;
}): { factorA: FactorScoreDetail; criticalInstructionDetected: boolean } {
  const { simulation, tokenDelegations, findings, metadataById } = params;

  if (simulation) {
    let maxSignalScore = 0;
    let criticalDetected = simulation.hasCriticalMaliciousInstruction;

    for (const signal of simulation.instructionSignals) {
      let signalScore = 15;
      if (signal.severity === "critical") {
        signalScore =
          signal.kind === "spl_set_authority" || signal.kind === "system_assign"
            ? 100
            : 95;
        criticalDetected = true;
      } else if (signal.severity === "high") {
        signalScore = 75;
      } else if (signal.severity === "medium") {
        signalScore = 45;
      }

      if (signalScore > maxSignalScore) {
        maxSignalScore = signalScore;
      }

      const isMaliciousInstruction =
        signal.kind === "spl_approve" ||
        signal.kind === "spl_approve_checked" ||
        signal.kind === "spl_set_authority" ||
        signal.kind === "spl_close_account" ||
        signal.kind === "system_assign" ||
        signal.severity === "critical" ||
        signal.severity === "high";

      if (isMaliciousInstruction) {
        const id = createFindingId("sim-signal", findings.length);
        findings.push({
          id,
          type:
            signal.kind === "system_transfer" || signal.kind === "spl_transfer"
              ? "behavioral_anomaly"
              : "malicious_approval",
          severity: signal.severity,
          description: signal.summary,
          confidence: signal.severity === "critical" ? 95 : 85,
          source:
            simulation.dataSource === "live"
              ? "solana_rpc_simulation:live"
              : "solana_tx_static_dissection:live",
        });
        metadataById[id] = {
          factor: "A",
          factorStatus: "available",
          dataSource:
            simulation.dataSource === "unavailable"
              ? "unavailable"
              : simulation.dataSource,
          unit:
            signal.kind === "system_transfer"
              ? "lamports"
              : signal.rawAmount
                ? "token_base_units"
                : undefined,
          details: {
            kind: signal.kind,
            programId: signal.programId,
            instructionIndex: signal.instructionIndex,
            delegateAddress: signal.delegateAddress ?? null,
            destinationAddress: signal.destinationAddress ?? null,
            mintAddress: signal.mintAddress ?? null,
            rawAmount: signal.rawAmount ?? null,
            isUnlimitedAllowance: signal.isUnlimitedAllowance ?? false,
          },
        };
      }
    }

    if (simulation.simulationError) {
      const id = createFindingId("sim-err", findings.length);
      findings.push({
        id,
        type: "behavioral_anomaly",
        severity: "medium",
        description: `RPC simulateTransaction returned an execution error: ${simulation.simulationError}. Simulation provides pre-sign visibility only and does not block signing.`,
        confidence: 80,
        source: "solana_rpc_simulation:live",
      });
      metadataById[id] = {
        factor: "A",
        factorStatus: simulation.status,
        dataSource: simulation.dataSource,
        details: {
          simulationError: simulation.simulationError,
        },
      };
      maxSignalScore = Math.max(maxSignalScore, 40);
    }

    if (simulation.status === "unavailable" && simulation.instructionSignals.length === 0) {
      const id = createFindingId("sim-unavailable", findings.length);
      findings.push({
        id,
        type: "malicious_approval",
        severity: "medium",
        description:
          "RPC simulateTransaction state inspection is unavailable; transaction state deltas could not be verified.",
        confidence: 0,
        source: "solana_rpc_simulation:unavailable",
      });
      metadataById[id] = {
        factor: "A",
        factorStatus: "unavailable",
        dataSource: "unavailable",
        details: { reason: simulation.error ?? "Simulation RPC unavailable." },
      };

      return {
        factorA: {
          factor: "A",
          label: "Token Approval & Simulation Risk",
          weight: RISK_WEIGHTS.TOKEN_APPROVAL,
          status: "unavailable",
          rawScore: null,
          effectiveWeight: 0,
          weightedContribution: 0,
          dataSource: "unavailable",
          reason: simulation.error,
        },
        criticalInstructionDetected: criticalDetected,
      };
    }

    return {
      factorA: {
        factor: "A",
        label: "Token Approval & Simulation Risk",
        weight: RISK_WEIGHTS.TOKEN_APPROVAL,
        status: "available",
        rawScore: clampScore(maxSignalScore),
        effectiveWeight: RISK_WEIGHTS.TOKEN_APPROVAL,
        weightedContribution: 0,
        dataSource:
          simulation.dataSource === "unavailable" ? "live" : simulation.dataSource,
      },
      criticalInstructionDetected: criticalDetected,
    };
  }

  // Wallet scan mode: evaluate active on-chain token delegations
  if (!tokenDelegations || tokenDelegations.status === "unavailable") {
    const id = createFindingId("delegation-unavailable", findings.length);
    findings.push({
      id,
      type: "malicious_approval",
      severity: "low",
      description:
        "Active SPL token delegation inspection via Solana RPC is unavailable.",
      confidence: 0,
      source: "solana_rpc_token_delegations:unavailable",
    });
    metadataById[id] = {
      factor: "A",
      factorStatus: "unavailable",
      dataSource: "unavailable",
      details: {
        reason: tokenDelegations?.error ?? "Token delegation RPC lookup failed.",
      },
    };

    return {
      factorA: {
        factor: "A",
        label: "Token Approval & Simulation Risk",
        weight: RISK_WEIGHTS.TOKEN_APPROVAL,
        status: "unavailable",
        rawScore: null,
        effectiveWeight: 0,
        weightedContribution: 0,
        dataSource: "unavailable",
        reason: tokenDelegations?.error,
      },
      criticalInstructionDetected: false,
    };
  }

  if (tokenDelegations.delegations.length === 0) {
    return {
      factorA: {
        factor: "A",
        label: "Token Approval & Simulation Risk",
        weight: RISK_WEIGHTS.TOKEN_APPROVAL,
        status: "available",
        rawScore: 0,
        effectiveWeight: RISK_WEIGHTS.TOKEN_APPROVAL,
        weightedContribution: 0,
        dataSource: "live",
      },
      criticalInstructionDetected: false,
    };
  }

  let approvalScore = 0;
  tokenDelegations.delegations.forEach((del, idx) => {
    const delegatedRaw = BigInt(del.delegatedAmountRaw);
    const balanceRaw = BigInt(del.balanceRaw);
    const exceedsBalance = balanceRaw > BigInt(0) && delegatedRaw >= balanceRaw;
    const itemScore = exceedsBalance ? 75 : 50;
    if (itemScore > approvalScore) {
      approvalScore = itemScore;
    }

    const id = createFindingId("active-delegate", idx);
    findings.push({
      id,
      type: "malicious_approval",
      severity: exceedsBalance ? "high" : "medium",
      description: `Active token delegate ${del.delegate} authorized for ${del.delegatedAmountRaw} raw base units on token account ${del.tokenAccount} (mint ${del.mint}).`,
      confidence: 85,
      source: "solana_rpc_token_delegations:live",
    });
    metadataById[id] = {
      factor: "A",
      factorStatus: "available",
      dataSource: "live",
      unit: "token_base_units",
      details: {
        tokenAccount: del.tokenAccount,
        mint: del.mint,
        delegate: del.delegate,
        delegatedAmountRaw: del.delegatedAmountRaw,
        balanceRaw: del.balanceRaw,
        decimals: del.decimals,
      },
    };
  });

  return {
    factorA: {
      factor: "A",
      label: "Token Approval & Simulation Risk",
      weight: RISK_WEIGHTS.TOKEN_APPROVAL,
      status: "available",
      rawScore: clampScore(approvalScore),
      effectiveWeight: RISK_WEIGHTS.TOKEN_APPROVAL,
      weightedContribution: 0,
      dataSource: "live",
    },
    criticalInstructionDetected: false,
  };
}

function deduplicateFindings(findings: RiskFinding[]): RiskFinding[] {
  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();
  const deduped: RiskFinding[] = [];

  for (const finding of findings) {
    if (seenIds.has(finding.id)) {
      continue;
    }
    const normalizedSig = finding.signature?.trim();
    if (normalizedSig && seenSignatures.has(normalizedSig)) {
      continue;
    }

    seenIds.add(finding.id);
    if (normalizedSig) {
      seenSignatures.add(normalizedSig);
    }
    deduped.push(finding);
  }

  return deduped;
}

/**
 * Evaluates risk using the official AegisSig formula:
 * R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W
 * Applies Opsi B (weight renormalization across available factors) when any factor
 * is unavailable, and applies Critical Escalation (>= 85) when simulation detects
 * a critical malicious instruction (e.g., SetAuthority, Assign, or unlimited Approve).
 */
export function evaluateWalletRisk(input: RiskEngineInput): RiskEvaluationOutput {
  const analyzedAt = input.analyzedAt ?? new Date().toISOString();
  const findings: RiskFinding[] = [];
  const findingMetadataById: Record<string, RiskFindingMetadata> = {};

  const factorT = scoreThreatIntelligence({
    threatIntel: input.threatIntel,
    findings,
    metadataById: findingMetadataById,
  });

  if (
    typeof input.externalThreatIntelligenceScore === "number" &&
    Number.isFinite(input.externalThreatIntelligenceScore)
  ) {
    const externalT = clampScore(input.externalThreatIntelligenceScore);
    const localT = factorT.rawScore ?? 0;
    factorT.rawScore = Math.max(localT, externalT);
    factorT.status = "available";
    factorT.effectiveWeight = RISK_WEIGHTS.THREAT_INTELLIGENCE;
    if (factorT.dataSource === "unavailable") {
      factorT.dataSource = "live";
    }
  }

  const factorG = scoreFundingGraph({
    fundingGraph: input.fundingGraph,
    findings,
    metadataById: findingMetadataById,
  });

  if (input.graphMetadata && factorG.status === "available") {
    for (const graphFinding of input.fundingGraph?.findings ?? []) {
      const existingMeta = findingMetadataById[graphFinding.id];
      if (existingMeta) {
        existingMeta.details = {
          ...existingMeta.details,
          relationDepth: input.graphMetadata.relationDepth ?? null,
          primaryClusterId: input.graphMetadata.primaryClusterId ?? null,
        };
      }
    }
  }

  const { factorB, factorW } = scoreBehavioralAndContext({
    walletAddress: input.walletAddress,
    heliusHistory: input.heliusHistory,
    findings,
    metadataById: findingMetadataById,
  });

  const { factorA, criticalInstructionDetected } = scoreApprovalAndSimulationRisk({
    simulation: input.simulation,
    tokenDelegations: input.tokenDelegations,
    findings,
    metadataById: findingMetadataById,
  });

  const factors: FactorScoreDetail[] = [factorT, factorG, factorB, factorA, factorW];

  const availableFactors = factors.filter(
    (f) => f.status === "available" && f.rawScore !== null,
  );
  const availableWeightSum = availableFactors.reduce(
    (acc, factor) => acc + factor.weight,
    0,
  );

  let compositeScore = 0;
  if (availableWeightSum > 0) {
    let weightedTotal = 0;
    for (const factor of factors) {
      if (factor.status === "available" && factor.rawScore !== null) {
        const renormalizedWeight = factor.weight / availableWeightSum;
        const contribution = factor.rawScore * renormalizedWeight;
        factor.effectiveWeight = Number(renormalizedWeight.toFixed(4));
        factor.weightedContribution = Number(contribution.toFixed(2));
        weightedTotal += contribution;
      } else {
        factor.effectiveWeight = 0;
        factor.weightedContribution = 0;
      }
    }
    compositeScore = clampScore(weightedTotal);
  } else {
    // Never silently return 0 if every single live intelligence source failed.
    compositeScore = 50;
  }

  let criticalEscalationApplied = false;
  if (criticalInstructionDetected) {
    const hasAuthorityOrDrain = input.simulation?.instructionSignals.some(
      (sig) =>
        sig.severity === "critical" &&
        (sig.kind === "spl_set_authority" ||
          sig.kind === "system_assign" ||
          sig.instructionIndex === -1),
    );
    const escalationFloor = hasAuthorityOrDrain
      ? SEVERE_ESCALATION_MIN_SCORE
      : CRITICAL_ESCALATION_MIN_SCORE;

    if (compositeScore < escalationFloor) {
      compositeScore = escalationFloor;
      criticalEscalationApplied = true;
      const escalationId = createFindingId("sim-escalation", findings.length);
      findings.push({
        id: escalationId,
        type: "malicious_approval",
        severity: "critical",
        description: `Critical Escalation triggered: simulation detected high-severity instruction(s); composite risk score raised to ${escalationFloor}/100 to prevent false low-risk classification.`,
        confidence: 95,
        source: "aegis_risk_engine:critical_escalation",
      });
      findingMetadataById[escalationId] = {
        factor: "SIMULATION_ESCALATION",
        factorStatus: "available",
        dataSource: "live",
        unit: "score_0_100",
        details: {
          escalationFloor,
          renormalizedPreEscalationScore: clampScore(
            availableWeightSum > 0
              ? factors.reduce(
                  (sum, f) => sum + f.weightedContribution,
                  0,
                )
              : 50,
          ),
        },
      };
    }
  }

  const level = mapScoreToRiskLevel(compositeScore);
  const deduplicatedFindings = deduplicateFindings(findings);

  const assessment: WalletRiskAssessment = {
    id: input.scanId,
    walletAddress: input.walletAddress,
    network: input.network,
    score: compositeScore,
    level,
    findings: deduplicatedFindings,
    analyzedAt,
  };

  const factorBreakdown: Record<RiskFactorKey, FactorScoreDetail> = {
    T: factorT,
    G: factorG,
    B: factorB,
    A: factorA,
    W: factorW,
  };

  const hasAnyLiveSource = factors.some((f) => f.dataSource === "live");
  const dataSourceSummary: DataSource = hasAnyLiveSource ? "live" : "cached";

  return {
    assessment,
    findingMetadataById,
    factorBreakdown,
    criticalEscalationApplied,
    dataSourceSummary,
  };
}

export interface CompositeRiskResult {
  score: number;
  level: RiskLevel;
  breakdown: RiskFactorInputs;
}

/**
 * Shared risk formula: R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W
 * Used by both Orang 2 (Simulator & Oracle) and Orang 3 (Wallet Graph & Cluster Analyst).
 */
export interface RiskFactorInputs {
  /** Threat intelligence score (T, 0-100) */
  threatIntelligence: number;
  /** Funding graph exposure score (G, 0-100) */
  fundingGraph: number;
  /** Behavioral anomaly score (B, 0-100) */
  behavioralAnomaly: number;
  /** Token approval risk score (A, 0-100) */
  tokenApproval: number;
  /** Wallet context score (W, 0-100) */
  walletContext: number;
}

export function calculateCompositeRiskScore(
  inputs: RiskFactorInputs
): CompositeRiskResult {
  const T = clampScore(inputs.threatIntelligence);
  const G = clampScore(inputs.fundingGraph);
  const B = clampScore(inputs.behavioralAnomaly);
  const A = clampScore(inputs.tokenApproval);
  const W = clampScore(inputs.walletContext);

  const score = clampScore(
    RISK_WEIGHTS.THREAT_INTELLIGENCE * T +
      RISK_WEIGHTS.FUNDING_GRAPH * G +
      RISK_WEIGHTS.BEHAVIORAL_ANOMALY * B +
      RISK_WEIGHTS.TOKEN_APPROVAL * A +
      RISK_WEIGHTS.WALLET_CONTEXT * W
  );

  return {
    score,
    level: getRiskLevelFromScore(score),
    breakdown: {
      threatIntelligence: T,
      fundingGraph: G,
      behavioralAnomaly: B,
      tokenApproval: A,
      walletContext: W,
    },
  };
}