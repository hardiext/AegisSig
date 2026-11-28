
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string | number;
  description?: string;
  change?: string;
  trend?: "up" | "down" | "neutral";
  icon: ReactNode;
  className?: string;
}

const trendStyles = {
  up: "text-success",
  down: "text-danger",
  neutral: "text-foreground-muted",
};

export function MetricCard({
  label,
  value,
  description,
  change,
  trend = "neutral",
  icon,
  className,
}: MetricCardProps) {
  const TrendIcon =
    trend === "up"
      ? ArrowUpRight
      : trend === "down"
        ? ArrowDownRight
        : Minus;

  return (
    <section
      className={cn(
        "group min-w-0 border-t border-border pt-4",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{label}</p>

        <span className="text-foreground-faint transition-colors group-hover:text-foreground">
          {icon}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="font-data text-[clamp(27px,3vw,36px)] font-medium leading-none tracking-[-0.075em] text-foreground">
          {value}
        </p>

        {change && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[10px] font-semibold",
              trendStyles[trend]
            )}
          >
            <TrendIcon size={12} />
            {change}
          </span>
        )}
      </div>

      {description && (
        <p className="mt-2 text-[11px] leading-relaxed text-foreground-muted">
          {description}
        </p>
      )}
    </section>
  );
}
