import {
  RISK_WEIGHTS,
  clampScore,
  getRiskLevelFromScore,
} from "@/constants/risk.constants";
import type { RiskLevel } from "@/types/common.types";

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

export interface CompositeRiskResult {
  score: number;
  level: RiskLevel;
  breakdown: RiskFactorInputs;
}

/**
 * Shared risk formula: R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W
 * Used by both Orang 2 (Simulator & Oracle) and Orang 3 (Wallet Graph & Cluster Analyst).
 */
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
