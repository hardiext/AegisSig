
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  title: string;
  description?: string;
  action?: ReactNode;
  eyebrow?: string;
  className?: string;
}

export function SectionHeading({
  title,
  description,
  action,
  eyebrow,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {eyebrow && (
          <p className="eyebrow">{eyebrow}</p>
        )}

        <h2 className="text-xl font-semibold tracking-[-0.045em] text-foreground">
          {title}
        </h2>

        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-foreground-muted">
            {description}
          </p>
        )}
      </div>

      {action && (
        <div className="shrink-0">{action}</div>
      )}
    </div>
  );
}
