
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/atoms/StatusDot";

interface NetworkStatusProps {
  network: string;
  status: "online" | "offline" | "warning";
  latency?: number;
  className?: string;
}

const statusLabels = {
  online: "Connected",
  offline: "Disconnected",
  warning: "Degraded",
};

export function NetworkStatus({
  network,
  status,
  latency,
  className,
}: NetworkStatusProps) {
  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-x-3 gap-y-1",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <StatusDot status={status} />

        <span className="text-xs font-medium text-foreground">
          {network}
        </span>
      </div>

      <span className="h-3 w-px bg-border" />

      <span
        className={cn(
          "text-[10px] font-medium",
          status === "online" && "text-success",
          status === "offline" && "text-foreground-muted",
          status === "warning" && "text-warning"
        )}
      >
        {statusLabels[status]}
      </span>

      {latency !== undefined && (
        <>
          <span className="h-3 w-px bg-border" />
          <span className="font-data text-[10px] text-foreground-muted">
            {latency} ms
          </span>
        </>
      )}
    </div>
  );
}
