"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import type { RiskFinding, RiskLevel } from "@/types/common.types";

const severityStyles: Record<RiskLevel, string> = {
  critical: "bg-danger-muted text-danger",
  high: "bg-warning-muted text-warning",
  medium: "bg-info-muted text-info",
  low: "bg-success-muted text-success",
};

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getFindingTitle(type: RiskFinding["type"]): string {
  const titles: Record<RiskFinding["type"], string> = {
    direct_funding: "Direct funding exposure",
    indirect_funding: "Indirect funding exposure",
    malicious_approval: "Potentially malicious approval",
    threat_intelligence: "Threat intelligence match",
    behavioral_anomaly: "Behavioral anomaly detected",
  };

  return titles[type] ?? formatLabel(type);
}

export interface ExtendedRiskFinding extends RiskFinding {
  metadata?: Record<string, unknown>;
}

function FindingItem({ finding }: { finding: ExtendedRiskFinding }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:bg-surface-hover"
      >
        <div className="flex min-w-0 items-start gap-3 px-1">
          <div
            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
              finding.severity === "critical"
                ? "bg-danger"
                : finding.severity === "high"
                  ? "bg-warning"
                  : finding.severity === "medium"
                    ? "bg-info"
                    : "bg-success"
            }`}
          />

          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {getFindingTitle(finding.type)}
            </p>
            <p className="mt-1 text-xs text-foreground-muted">
              {formatLabel(finding.type)} · {finding.confidence}% confidence
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span
            className={`rounded px-2 py-1 font-mono text-[10px] ${severityStyles[finding.severity]}`}
          >
            {formatLabel(finding.severity)}
          </span>

          {expanded ? (
            <ChevronUp size={16} className="text-foreground-muted" />
          ) : (
            <ChevronDown size={16} className="text-foreground-muted" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="px-6 pb-5">
          <p className="text-xs leading-6 text-foreground-secondary">
            {finding.description}
          </p>

          <div className="mt-4 rounded-md bg-background-elevated p-4">
            <p className="mb-3 font-mono text-[9px] tracking-wider text-foreground-muted">
              EVIDENCE DETAILS
            </p>

            <ul className="space-y-3">
              <li>
                <p className="text-[10px] text-foreground-muted">CONFIDENCE</p>
                <p className="mt-1 text-xs text-foreground-secondary">
                  {finding.confidence}%
                </p>
              </li>

              <li>
                <p className="text-[10px] text-foreground-muted">DATA SOURCE</p>
                <p className="mt-1 break-all text-xs text-foreground-secondary">
                  {finding.source}
                </p>
              </li>

              {finding.signature && (
                <li>
                  <p className="text-[10px] text-foreground-muted">
                    TRANSACTION SIGNATURE
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-foreground-secondary">
                    {finding.signature}
                  </p>
                </li>
              )}

              {finding.metadata && Object.keys(finding.metadata).length > 0 && (
                <li>
                  <p className="text-[10px] text-foreground-muted">METADATA</p>
                  <pre className="mt-1 overflow-x-auto rounded bg-surface p-2 font-mono text-[11px] text-foreground-secondary">
                    {JSON.stringify(finding.metadata, null, 2)}
                  </pre>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function FindingsList({
  findings,
}: {
  findings: ExtendedRiskFinding[];
}) {
  const criticalCount = findings.filter(
    (finding) => finding.severity === "critical",
  ).length;

  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <p className="text-sm font-semibold text-foreground">
            Security findings
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {findings.length} findings identified
          </p>
        </div>

        <span className="rounded bg-danger-muted px-2 py-1 font-mono text-[10px] text-danger">
          {criticalCount} CRITICAL
        </span>
      </div>

      <div className="px-5">
        {findings.length > 0 ? (
          findings.map((finding) => (
            <FindingItem key={finding.id} finding={finding} />
          ))
        ) : (
          <div className="py-8 text-center">
            <ShieldCheck size={24} className="mx-auto text-success" />
            <p className="mt-3 text-sm font-medium text-foreground">
              No findings identified
            </p>
            <p className="mt-1 text-xs text-foreground-muted">
              No risk findings were returned for this assessment.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
