
import {
  ArrowDownRight,
  ArrowUpRight,
  Activity,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Clock3,
  Info,
  ArrowRight,
} from "lucide-react";

const metrics = [
  {
    label: "TRANSACTIONS SCANNED",
    value: "12,842",
    change: "+18.6%",
    positive: true,
    description: "Compared to previous 7 days",
    explanation:
      "Total transaksi yang dianalisis oleh sistem selama periode pemantauan.",
    measurement: "Total analyzed transactions",
  },
  {
    label: "THREATS DETECTED",
    value: "284",
    change: "+12.4%",
    positive: false,
    description: "Suspicious activity identified",
    explanation:
      "Jumlah transaksi yang teridentifikasi memiliki pola atau karakteristik mencurigakan.",
    measurement: "Identified suspicious transactions",
  },
  {
    label: "TRANSACTIONS BLOCKED",
    value: "196",
    change: "+8.2%",
    positive: true,
    description: "Potentially harmful transactions",
    explanation:
      "Jumlah transaksi berisiko yang disimulasikan berhasil dihentikan.",
    measurement: "Simulated blocked transactions",
  },
  {
    label: "PROTECTION RATE",
    value: "98.4%",
    change: "+2.1%",
    positive: true,
    description: "Detection performance · Demo data",
    explanation:
      "Persentase performa identifikasi transaksi berisiko berdasarkan data demonstrasi.",
    measurement: "Illustrative detection performance",
  },
];

const activities = [
  {
    id: "TX-82941",
    type: "Suspicious funding cluster",
    wallet: "7xKp...9mQ2",
    time: "2 minutes ago",
    risk: "Critical",
    status: "Blocked",
  },
  {
    id: "TX-82940",
    type: "Malicious token approval",
    wallet: "3aLm...2xP8",
    time: "8 minutes ago",
    risk: "High",
    status: "Blocked",
  },
  {
    id: "TX-82939",
    type: "Unknown wallet interaction",
    wallet: "9bQr...5nW1",
    time: "14 minutes ago",
    risk: "Medium",
    status: "Reviewed",
  },
  {
    id: "TX-82938",
    type: "Normal token transfer",
    wallet: "5mRt...8kL3",
    time: "21 minutes ago",
    risk: "Low",
    status: "Approved",
  },
];

const chartData = [
  32, 48, 38, 65, 44, 75, 52, 60,
  40, 88, 57, 72, 48, 95, 63, 79,
  54, 68, 42, 83, 58, 72, 46, 91,
];

const chartDays = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

function MetricItem({
  label,
  value,
  change,
  positive,
  description,
  explanation,
  measurement,
}: (typeof metrics)[number]) {
  return (
    <div className="group/metric relative min-w-0 border-t border-border pt-4 transition-colors duration-200 hover:border-foreground">
      <div className="flex items-center gap-2">
        <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-foreground-muted">
          {label}
        </p>

        <div className="group/info relative shrink-0">
          <button
            type="button"
            aria-label={`Information about ${label}`}
            className="flex items-center justify-center text-foreground-faint transition-colors hover:text-foreground focus:text-foreground"
          >
            <Info size={13} />
          </button>

          <div className="pointer-events-none invisible absolute left-0 top-6 z-30 w-64 max-w-[calc(100vw-40px)] translate-y-1 rounded-md border border-border bg-surface p-4 opacity-0 shadow-lg transition-all duration-200 group-hover/info:visible group-hover/info:translate-y-0 group-hover/info:opacity-100 group-focus-within/info:visible group-focus-within/info:translate-y-0 group-focus-within/info:opacity-100">
            <p className="font-mono text-[9px] tracking-wider text-foreground-muted">
              METRIC INFORMATION
            </p>

            <p className="mt-2 text-xs leading-5 text-foreground-secondary">
              {explanation}
            </p>

            <div className="mt-3 border-t border-border pt-3">
              <p className="text-[10px] text-foreground-muted">
                Measurement
              </p>
              <p className="mt-1 text-[10px] text-foreground">
                {measurement}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <p className="font-mono text-3xl font-medium tracking-tight text-foreground">
          {value}
        </p>

        <div className="group/trend relative mb-1 shrink-0">
          <span
            className={`flex items-center gap-1 font-mono text-xs ${
              positive ? "text-success" : "text-danger"
            }`}
          >
            {positive ? (
              <ArrowUpRight size={13} />
            ) : (
              <ArrowDownRight size={13} />
            )}
            {change}
          </span>

          <div className="pointer-events-none invisible absolute bottom-full right-0 z-30 mb-2 w-52 max-w-[calc(100vw-40px)] rounded-md border border-border bg-surface p-3 text-[10px] leading-5 text-foreground-secondary opacity-0 shadow-lg transition-all group-hover/trend:visible group-hover/trend:opacity-100">
            Compared with the previous 7-day period. An increase in detected
            threats does not necessarily mean better security.
          </div>
        </div>
      </div>

      <p className="mt-2 text-xs text-foreground-muted">
        {description}
      </p>
    </div>
  );
}

function RiskBadge({ risk }: { risk: string }) {
  const styles: Record<string, string> = {
    Critical: "bg-danger-muted text-danger",
    High: "bg-warning-muted text-warning",
    Medium: "bg-info-muted text-info",
    Low: "bg-success-muted text-success",
  };

  return (
    <span
      className={`inline-flex rounded px-2 py-1 font-mono text-[10px] ${styles[risk]}`}
    >
      {risk}
    </span>
  );
}

function ActivityStatus({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Blocked: "text-danger",
    Reviewed: "text-warning",
    Approved: "text-success",
  };

  return (
    <span className={`text-xs font-medium ${styles[status]}`}>
      {status}
    </span>
  );
}

function ProtectionItem({
  icon,
  title,
  subtitle,
  status,
  statusColor,
  explanation,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  status: string;
  statusColor: string;
  explanation: string;
}) {
  return (
    <div className="group/protection relative flex min-w-0 items-center justify-between gap-3 py-5">
      <div className="flex min-w-0 items-center gap-3">
        {icon}

        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">
            {title}
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="group/status relative shrink-0">
        <button
          type="button"
          className={`cursor-help text-xs font-medium ${statusColor}`}
        >
          {status}
        </button>

        <div className="pointer-events-none invisible absolute bottom-full right-0 z-30 mb-2 w-56 max-w-[calc(100vw-40px)] rounded-md border border-border bg-surface p-3 text-[10px] leading-5 text-foreground-secondary opacity-0 shadow-lg transition-all group-hover/status:visible group-hover/status:opacity-100 group-focus-within/status:visible group-focus-within/status:opacity-100">
          {explanation}
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="w-full min-w-0 space-y-10 overflow-x-clip">
      {/* Page introduction */}
      <section className="flex min-w-0 flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="eyebrow">
            SECURITY OVERVIEW / 01
          </p>

          <h1 className="editorial-title mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Your security,{" "}
            <span className="text-foreground-muted">
              at a glance.
            </span>
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-6 text-foreground-secondary">
            Monitor transaction activity, identify suspicious wallet behavior,
            and review threats across your Solana environment.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-xs text-foreground-muted">
          <span className="h-2 w-2 rounded-full bg-success" />
          DEMO ENVIRONMENT
        </div>
      </section>

      {/* Metrics */}
      <section className="min-w-0">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Security performance
          </h2>

          <span className="shrink-0 font-mono text-[10px] tracking-wider text-foreground-muted">
            LAST 7 DAYS
          </span>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-7 sm:grid-cols-2 xl:grid-cols-4 xl:gap-6">
          {metrics.map((metric) => (
            <MetricItem key={metric.label} {...metric} />
          ))}
        </div>
      </section>

      {/* Main content */}
      <section className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Threat activity */}
        <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Threat activity
              </p>

              <p className="mt-1 text-xs text-foreground-muted">
                Suspicious activity detected over time
              </p>
            </div>

            <Activity size={17} className="shrink-0 text-foreground-muted" />
          </div>

          <div className="min-w-0 p-5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-3xl font-medium text-foreground">
                  284
                </p>

                <p className="mt-1 text-xs text-foreground-muted">
                  Threats identified
                </p>
              </div>

              <span className="shrink-0 rounded bg-danger-muted px-2 py-1 font-mono text-[10px] text-danger">
                +12.4%
              </span>
            </div>

            {/* Interactive chart */}
            <div className="mt-8 flex h-36 min-w-0 items-end gap-2 border-b border-border pb-2">
              {chartData.map((height, index) => {
                const day = chartDays[Math.floor(index / 4)];
                const threats = Math.round(height * 1.8);

                const tooltipPosition =
                  index < 2
                    ? "left-0"
                    : index >= chartData.length - 2
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";

                return (
                  <div
                    key={index}
                    className="group/bar relative min-w-0 flex-1"
                    style={{ height: `${height}%` }}
                  >
                    <div
                      className={`h-full w-full cursor-crosshair rounded-t-[2px] transition-all duration-200 group-hover/bar:opacity-70 ${
                        height >= 80
                          ? "bg-primary-strong"
                          : "bg-border hover:bg-foreground-muted"
                      }`}
                    />

                    <div
                      className={`pointer-events-none invisible absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-md border border-border bg-surface px-3 py-2 opacity-0 shadow-lg transition-all duration-150 group-hover/bar:visible group-hover/bar:opacity-100 ${tooltipPosition}`}
                    >
                      <p className="font-mono text-[9px] text-foreground-muted">
                        {day}
                      </p>

                      <p className="mt-1 font-mono text-sm font-medium text-foreground">
                        {threats} threats
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex justify-between font-mono text-[10px] text-foreground-muted">
              {chartDays.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <p className="mt-5 text-[11px] text-foreground-faint">
              Illustrative visualization · Mock data
            </p>
          </div>
        </div>

        {/* Protection status */}
        <div className="flex min-w-0 flex-col rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Protection status
              </p>

              <p className="mt-1 text-xs text-foreground-muted">
                Security components overview
              </p>
            </div>

            <ShieldCheck size={18} className="shrink-0 text-success" />
          </div>

          <div className="flex flex-1 flex-col divide-y divide-border px-5">
            <ProtectionItem
              icon={
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-success-muted text-success">
                  <Activity size={17} />
                </div>
              }
              title="Transaction scanner"
              subtitle="Analysis module"
              status="Ready"
              statusColor="text-success"
              explanation="Transaction scanner is displayed as ready in this demo. Live transaction analysis has not been connected yet."
            />

            <ProtectionItem
              icon={
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-warning-muted text-warning">
                  <ShieldAlert size={17} />
                </div>
              }
              title="Threat intelligence"
              subtitle="Risk monitoring"
              status="Ready"
              statusColor="text-success"
              explanation="Threat intelligence interface is available in this demo. Live threat feeds and wallet intelligence are not connected yet."
            />

            <ProtectionItem
              icon={
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-muted text-foreground">
                  <Wallet size={17} />
                </div>
              }
              title="Anchor Guardrail"
              subtitle="Vault enforcement"
              status="Preview"
              statusColor="text-foreground-muted"
              explanation="Anchor Guardrail is currently a preview interface. On-chain enforcement through the smart contract is not active yet."
            />
          </div>

          <div className="border-t border-border px-5 py-4">
            <p className="text-[11px] leading-5 text-foreground-muted">
              Component statuses are illustrative and do not represent live
              on-chain protection.
            </p>
          </div>
        </div>
      </section>

      {/* Recent activity */}
      <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Recent transactions
            </p>

            <p className="mt-1 text-xs text-foreground-muted">
              Latest transaction security events
            </p>
          </div>

          <button
            type="button"
            className="group flex shrink-0 items-center gap-1 text-xs font-medium text-foreground-secondary transition-colors hover:text-foreground"
          >
            View all
            <ArrowRight
              size={13}
              className="transition-transform group-hover:translate-x-0.5"
            />
          </button>
        </div>

        <div className="w-full min-w-0 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-b border-border bg-background-elevated">
                {[
                  "EVENT ID",
                  "ACTIVITY",
                  "WALLET",
                  "RISK",
                  "STATUS",
                  "TIME",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="px-5 py-3 font-mono text-[10px] font-medium tracking-wider text-foreground-muted"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {activities.map((activity) => (
                <tr
                  key={activity.id}
                  tabIndex={0}
                  className="cursor-pointer transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
                  title={`View transaction ${activity.id}`}
                >
                  <td className="px-5 py-4 font-mono text-xs text-foreground-secondary">
                    {activity.id}
                  </td>

                  <td className="px-5 py-4 text-xs font-medium text-foreground">
                    {activity.type}
                  </td>

                  <td className="px-5 py-4 font-mono text-xs text-foreground-muted">
                    {activity.wallet}
                  </td>

                  <td className="px-5 py-4">
                    <RiskBadge risk={activity.risk} />
                  </td>

                  <td className="px-5 py-4">
                    <ActivityStatus status={activity.status} />
                  </td>

                  <td className="px-5 py-4 text-xs text-foreground-muted">
                    {activity.time}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center gap-2 border-t border-border px-5 py-3">
          <Clock3 size={13} className="shrink-0 text-foreground-faint" />

          <p className="text-[11px] text-foreground-faint">
            All events shown are simulated demonstration data.
          </p>
        </div>
      </section>
    </div>
  );
}
