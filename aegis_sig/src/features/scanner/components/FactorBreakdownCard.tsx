"use client";

import { Activity, CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import type {
  FactorScoreDetail,
  RiskFactorKey,
} from "@/features/scanner/types/scanner.types";

const FACTOR_ORDER: RiskFactorKey[] = ["T", "G", "B", "A", "W"];

function getStatusBadge(status: FactorScoreDetail["status"]) {
  switch (status) {
    case "available":
      return (
        <span className="inline-flex items-center gap-1 rounded bg-success-muted px-2 py-0.5 font-mono text-[10px] text-success">
          <CheckCircle2 size={11} />
          AVAILABLE
        </span>
      );
    case "unavailable":
      return (
        <span className="inline-flex items-center gap-1 rounded bg-danger-muted px-2 py-0.5 font-mono text-[10px] text-danger">
          <XCircle size={11} />
          UNAVAILABLE
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded bg-warning-muted px-2 py-0.5 font-mono text-[10px] text-warning">
          <HelpCircle size={11} />
          UNKNOWN
        </span>
      );
  }
}

export function FactorBreakdownCard({
  factorBreakdown,
}: {
  factorBreakdown: Record<RiskFactorKey, FactorScoreDetail>;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-sm font-semibold text-foreground">
            Risk factor breakdown (T, G, B, A, W)
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Backend weighted risk model: R = 0.40T + 0.30G + 0.15B + 0.10A + 0.05W
          </p>
        </div>

        <Activity size={17} className="text-foreground-muted" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {FACTOR_ORDER.map((key) => {
          const detail = factorBreakdown[key];
          if (!detail) return null;

          const scoreDisplay =
            detail.rawScore !== null ? `${detail.rawScore}/100` : "N/A";

          return (
            <div
              key={key}
              className="flex flex-col justify-between rounded-md border border-border bg-background p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded bg-primary-muted font-mono text-xs font-bold text-foreground">
                    {detail.factor}
                  </span>
                  {getStatusBadge(detail.status)}
                </div>

                <p className="mt-3 text-xs font-semibold text-foreground">
                  {detail.label}
                </p>

                <div className="mt-3 flex items-baseline justify-between">
                  <span className="font-mono text-lg font-semibold text-foreground">
                    {scoreDisplay}
                  </span>
                  <span className="font-mono text-[10px] text-foreground-muted">
                    w={(detail.weight * 100).toFixed(0)}% (+
                    {detail.weightedContribution.toFixed(1)})
                  </span>
                </div>

                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{
                      width: `${detail.rawScore !== null ? Math.min(100, Math.max(0, detail.rawScore)) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div className="mt-3 border-t border-border-subtle pt-2.5">
                <p className="font-mono text-[10px] uppercase text-foreground-muted">
                  Source: {detail.dataSource}
                </p>
                {detail.reason && (
                  <p className="mt-1 text-[11px] leading-4 text-foreground-secondary">
                    {detail.reason}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
