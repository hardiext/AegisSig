
import { cn } from "@/lib/utils";

interface RiskMeterProps {
  score: number;
  showLabel?: boolean;
  showValue?: boolean;
  size?: "sm" | "md" | "lg";
}

function getRisk(score: number) {
  if (score >= 70) {
    return {
      label: "High risk",
      color: "bg-danger",
      text: "text-danger",
    };
  }

  if (score >= 30) {
    return {
      label: "Moderate risk",
      color: "bg-warning",
      text: "text-warning",
    };
  }

  return {
    label: "Low risk",
    color: "bg-success",
    text: "text-success",
  };
}

const heights = {
  sm: "h-1",
  md: "h-1.5",
  lg: "h-2",
};

export function RiskMeter({
  score,
  showLabel = true,
  showValue = true,
  size = "md",
}: RiskMeterProps) {
  const safeScore = Math.min(100, Math.max(0, score));
  const risk = getRisk(safeScore);

  return (
    <div className="w-full space-y-2">
      {(showLabel || showValue) && (
        <div className="flex items-center justify-between gap-3">
          {showLabel && (
            <span className={cn("text-xs font-medium", risk.text)}>
              {risk.label}
            </span>
          )}

          {showValue && (
            <span className="font-data text-xs font-medium text-foreground">
              {safeScore}
              <span className="ml-0.5 text-foreground-faint">/100</span>
            </span>
          )}
        </div>
      )}

      <div
        className={cn(
          "w-full overflow-hidden rounded-full bg-border",
          heights[size]
        )}
        role="progressbar"
        aria-label="Transaction risk score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safeScore}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500",
            risk.color
          )}
          style={{ width: `${safeScore}%` }}
        />
      </div>
    </div>
  );
}
