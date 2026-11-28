"use client";

import { AlertTriangle, Cpu, Database } from "lucide-react";
import type { DataSource } from "@/types/common.types";
import type {
  ProviderName,
  ScannerDiagnostics,
} from "@/features/scanner/types/scanner-ui.types";

const dataSourceBadgeStyles: Record<DataSource, string> = {
  live: "bg-success-muted text-success",
  cached: "bg-info-muted text-info",
  mock: "bg-warning-muted text-warning",
};

const providerLabels: Record<ProviderName, string> = {
  helius: "Helius",
  alchemy: "Alchemy",
  "solana-rpc": "Solana RPC",
};

export function DiagnosticsBar({
  diagnostics,
}: {
  diagnostics: ScannerDiagnostics;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background-elevated px-4 py-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <Database size={14} className="text-foreground-muted" />
          <span className="font-mono text-[10px] uppercase tracking-wider text-foreground-muted">
            Data Source:
          </span>
          <span
            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${dataSourceBadgeStyles[diagnostics.dataSourceSummary]}`}
          >
            {diagnostics.dataSourceSummary}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Cpu size={14} className="text-foreground-muted" />
          <span className="font-mono text-[10px] uppercase tracking-wider text-foreground-muted">
            Providers:
          </span>
          {diagnostics.providersUsed.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {diagnostics.providersUsed.map((provider) => (
                <span
                  key={provider}
                  className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-foreground-secondary"
                >
                  {providerLabels[provider] ?? provider}
                </span>
              ))}
            </div>
          ) : (
            <span className="font-mono text-[10px] text-foreground-muted">
              None reported
            </span>
          )}
        </div>
      </div>

      {diagnostics.criticalEscalationApplied && (
        <span className="inline-flex items-center gap-1.5 rounded bg-danger-muted px-2.5 py-1 font-mono text-[10px] font-semibold text-danger">
          <AlertTriangle size={12} />
          CRITICAL ESCALATION APPLIED
        </span>
      )}
    </div>
  );
}
