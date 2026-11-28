import type { RiskLevel } from "@/types/common.types";

export const RISK_THRESHOLDS = {
  LOW: 29,
  MEDIUM: 69,
  HIGH: 89,
  CRITICAL: 100,
} as const;

export const RISK_WEIGHTS = {
  THREAT_INTELLIGENCE: 0.4,
  FUNDING_GRAPH: 0.3,
  BEHAVIORAL_ANOMALY: 0.15,
  TOKEN_APPROVAL: 0.1,
  WALLET_CONTEXT: 0.05,
} as const;

export const MAX_RISK_SCORE = 100;

export function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(MAX_RISK_SCORE, Math.round(score * 100) / 100));
}

export function getRiskLevelFromScore(score: number): RiskLevel {
  const clamped = clampScore(score);
  if (clamped <= RISK_THRESHOLDS.LOW) return "low";
  if (clamped <= RISK_THRESHOLDS.MEDIUM) return "medium";
  if (clamped <= RISK_THRESHOLDS.HIGH) return "high";
  return "critical";
}