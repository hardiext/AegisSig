
import { cn } from "@/lib/utils";

type Status = "online" | "offline" | "warning" | "error";

interface StatusDotProps {
  status: Status;
  pulse?: boolean;
  label?: string;
  className?: string;
}

const statusStyles: Record<Status, string> = {
  online: "bg-success",
  offline: "bg-foreground-faint",
  warning: "bg-warning",
  error: "bg-danger",
};

export function StatusDot({
  status,
  pulse = false,
  label,
  className,
}: StatusDotProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span
        className={cn(
          "relative h-2 w-2 shrink-0 rounded-full",
          statusStyles[status]
        )}
        aria-label={status}
      >
        {pulse && (
          <span
            className={cn(
              "absolute inset-0 animate-ping rounded-full opacity-30",
              statusStyles[status]
            )}
          />
        )}
      </span>

      {label && (
        <span className="text-xs text-foreground-secondary">
          {label}
        </span>
      )}
    </span>
  );
}
