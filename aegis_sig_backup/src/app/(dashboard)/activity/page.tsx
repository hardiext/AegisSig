
"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldAlert,
  ShieldCheck,
  ScanSearch,
  Settings2,
  Clock3,
  ChevronDown,
  X,
  ExternalLink,
  CalendarDays,
  FileSearch,
  RotateCcw,
} from "lucide-react";

type EventCategory =
  | "Threat detected"
  | "Transaction scan"
  | "Enforcement"
  | "Configuration";

type ActivityEvent = {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  status: "Critical" | "High" | "Medium" | "Success" | "Info";
  wallet: string;
  time: string;
  timestamp: string;
  details: string[];
};

const initialEvents: ActivityEvent[] = [
  {
    id: "ACT-001",
    title: "Suspicious funding cluster detected",
    description:
      "Wallet connected to a known suspicious funding source through a two-hop relationship.",
    category: "Threat detected",
    status: "Critical",
    wallet: "7xKp...D9eC",
    time: "Today, 09:42:18",
    timestamp: "2026-11-26T09:42:18",
    details: [
      "Detection type: Funding cluster analysis",
      "Relationship depth: 2 hops",
      "Risk score: 96 / 100",
      "Source wallet: 9mQ2...L3sT",
      "Action: Marked as critical threat",
    ],
  },
  {
    id: "ACT-002",
    title: "Transaction blocked by Guardrail Vault",
    description:
      "Outgoing transaction was blocked due to a high-risk wallet interaction.",
    category: "Enforcement",
    status: "Critical",
    wallet: "8xQm...4pLz",
    time: "Today, 09:38:51",
    timestamp: "2026-11-26T09:38:51",
    details: [
      "Enforcement result: Blocked",
      "Transaction value: 12.50 SOL",
      "Triggered policy: Suspicious funding detection",
      "Risk level: Critical",
      "Environment: Simulation",
    ],
  },
  {
    id: "ACT-003",
    title: "Unlimited token approval identified",
    description:
      "Transaction scanner identified an unrestricted token approval request.",
    category: "Threat detected",
    status: "High",
    wallet: "9mQ2...L3sT",
    time: "Today, 09:21:04",
    timestamp: "2026-11-26T09:21:04",
    details: [
      "Detection type: Token approval analysis",
      "Approval amount: Unlimited",
      "Spender: Unverified address",
      "Risk score: 87 / 100",
      "Action: Flagged for review",
    ],
  },
  {
    id: "ACT-004",
    title: "Wallet security scan completed",
    description:
      "A wallet security scan completed with no critical issues in the simulated result.",
    category: "Transaction scan",
    status: "Success",
    wallet: "4nW8...H5jF",
    time: "Today, 08:54:32",
    timestamp: "2026-11-26T08:54:32",
    details: [
      "Scan type: Wallet analysis",
      "Risk score: 18 / 100",
      "Funding cluster: No critical match",
      "Token approvals: No critical issue",
      "Result: Low risk",
    ],
  },
  {
    id: "ACT-005",
    title: "Transaction threshold updated",
    description:
      "Maximum transaction value threshold was changed in the vault configuration.",
    category: "Configuration",
    status: "Info",
    wallet: "8xQm...4pLz",
    time: "Today, 08:30:11",
    timestamp: "2026-11-26T08:30:11",
    details: [
      "Configuration: Transaction value threshold",
      "Previous value: 5 SOL",
      "New value: 10 SOL",
      "Changed by: Workspace administrator",
      "Environment: Simulation",
    ],
  },
  {
    id: "ACT-006",
    title: "Unknown program interaction flagged",
    description:
      "An interaction with a program outside the trusted program list was flagged.",
    category: "Threat detected",
    status: "Medium",
    wallet: "2vR4...P8kM",
    time: "Yesterday, 22:16:09",
    timestamp: "2026-11-25T22:16:09",
    details: [
      "Detection type: Program interaction",
      "Program: Unverified program",
      "Transaction value: 3.20 SOL",
      "Risk level: Medium",
      "Action: Flagged for review",
    ],
  },
  {
    id: "ACT-007",
    title: "High-risk transaction blocked",
    description:
      "A simulated transaction was rejected after exceeding the configured risk threshold.",
    category: "Enforcement",
    status: "High",
    wallet: "5tL9...R2wN",
    time: "Yesterday, 18:42:30",
    timestamp: "2026-11-25T18:42:30",
    details: [
      "Enforcement result: Blocked",
      "Risk score: 82 / 100",
      "Triggered policy: High-value transaction limit",
      "Transaction value: 15 SOL",
      "Environment: Simulation",
    ],
  },
  {
    id: "ACT-008",
    title: "Suspicious wallet investigation opened",
    description:
      "A wallet was added to the intelligence graph for further investigation.",
    category: "Transaction scan",
    status: "Info",
    wallet: "3kM7...V8bN",
    time: "Yesterday, 15:10:44",
    timestamp: "2026-11-25T15:10:44",
    details: [
      "Investigation type: Wallet intelligence",
      "Graph depth: 2 hops",
      "Investigation status: Open",
      "Origin: Manual wallet lookup",
      "Environment: Demo",
    ],
  },
];

const categoryOptions: Array<"All" | EventCategory> = [
  "All",
  "Threat detected",
  "Transaction scan",
  "Enforcement",
  "Configuration",
];

const statusOptions = [
  "All",
  "Critical",
  "High",
  "Medium",
  "Success",
  "Info",
] as const;

function getCategoryIcon(category: EventCategory) {
  switch (category) {
    case "Threat detected":
      return ShieldAlert;
    case "Transaction scan":
      return ScanSearch;
    case "Enforcement":
      return ShieldCheck;
    case "Configuration":
      return Settings2;
  }
}

function getStatusStyle(status: ActivityEvent["status"]) {
  switch (status) {
    case "Critical":
      return "bg-danger-muted text-danger";
    case "High":
      return "bg-warning-muted text-warning";
    case "Medium":
      return "bg-info-muted text-info";
    case "Success":
      return "bg-success-muted text-success";
    case "Info":
      return "bg-surface-active text-foreground-secondary";
  }
}

function ActivityStatus({ status }: { status: ActivityEvent["status"] }) {
  return (
    <span
      className={`inline-flex items-center rounded px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${getStatusStyle(
        status
      )}`}
    >
      {status}
    </span>
  );
}

export default function ActivityPage() {
  const [events, setEvents] = useState(initialEvents);
  const [search, setSearch] = useState("");
  const [category, setCategory] =
    useState<(typeof categoryOptions)[number]>("All");
  const [status, setStatus] =
    useState<(typeof statusOptions)[number]>("All");
  const [selectedEvent, setSelectedEvent] =
    useState<ActivityEvent | null>(null);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [showFilters, setShowFilters] = useState(false);

  const filteredEvents = useMemo(() => {
    let result = events.filter((event) => {
      const query = search.toLowerCase();

      const matchesSearch =
        !query ||
        event.title.toLowerCase().includes(query) ||
        event.description.toLowerCase().includes(query) ||
        event.wallet.toLowerCase().includes(query) ||
        event.id.toLowerCase().includes(query);

      const matchesCategory =
        category === "All" || event.category === category;

      const matchesStatus = status === "All" || event.status === status;

      return matchesSearch && matchesCategory && matchesStatus;
    });

    result = [...result].sort((a, b) => {
      const comparison = a.timestamp.localeCompare(b.timestamp);
      return sortOrder === "newest" ? -comparison : comparison;
    });

    return result;
  }, [events, search, category, status, sortOrder]);

  const criticalCount = events.filter(
    (event) => event.status === "Critical"
  ).length;

  const threatCount = events.filter(
    (event) => event.category === "Threat detected"
  ).length;

  const enforcementCount = events.filter(
    (event) => event.category === "Enforcement"
  ).length;

  const resetFilters = () => {
    setSearch("");
    setCategory("All");
    setStatus("All");
    setSortOrder("newest");
  };

  const hasActiveFilters =
    search !== "" || category !== "All" || status !== "All";

  const exportEvents = () => {
    const headers = [
      "Event ID",
      "Title",
      "Category",
      "Status",
      "Wallet",
      "Time",
      "Description",
    ];

    const rows = filteredEvents.map((event) => [
      event.id,
      event.title,
      event.category,
      event.status,
      event.wallet,
      event.time,
      event.description,
    ]);

    const csvContent = [headers, ...rows]
      .map((row) =>
        row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aegissig-activity-log.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const addDemoEvent = () => {
    const now = new Date();

    const newEvent: ActivityEvent = {
      id: `ACT-${String(events.length + 1).padStart(3, "0")}`,
      title: "Manual security review initiated",
      description:
        "A manual security review was initiated from the activity console.",
      category: "Transaction scan",
      status: "Info",
      wallet: "6qR8...T3mK",
      time: "Just now",
      timestamp: now.toISOString(),
      details: [
        "Activity: Manual security review",
        "Origin: Activity console",
        "Status: Initiated",
        "Environment: Simulation",
      ],
    };

    setEvents((current) => [newEvent, ...current]);
    setSortOrder("newest");
    setCategory("All");
    setStatus("All");
    setSearch("");
  };

  return (
    <div className="w-full min-w-0 space-y-9 overflow-x-clip">
      {/* Header */}
      <section className="flex flex-col justify-between gap-5 border-b border-border pb-7 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="eyebrow mb-3 flex items-center gap-2">
            <Activity size={13} />
            SECURITY AUDIT
          </div>
          <h1 className="editorial-title text-3xl font-semibold tracking-tight sm:text-4xl">
            Activity history
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-foreground-muted">
            Monitor security events, transaction analysis, and enforcement
            decisions across your AegisSig workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={exportEvents}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded border border-border bg-surface px-4 py-2.5 text-xs font-semibold transition-colors hover:bg-surface-hover"
        >
          <ArrowDownLeft size={14} />
          Export CSV
        </button>
      </section>

      {/* Summary */}
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="border-t-2 border-foreground py-4">
          <p className="eyebrow">TOTAL EVENTS</p>
          <p className="mt-3 font-data text-3xl font-semibold">
            {events.length}
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Recorded activity
          </p>
        </div>

        <div className="border-t-2 border-danger py-4">
          <p className="eyebrow">CRITICAL EVENTS</p>
          <p className="mt-3 font-data text-3xl font-semibold text-danger">
            {criticalCount}
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Require immediate review
          </p>
        </div>

        <div className="border-t border-border py-4">
          <p className="eyebrow">THREATS DETECTED</p>
          <p className="mt-3 font-data text-3xl font-semibold">
            {threatCount}
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Intelligence findings
          </p>
        </div>

        <div className="border-t border-border py-4">
          <p className="eyebrow">ENFORCEMENT EVENTS</p>
          <p className="mt-3 font-data text-3xl font-semibold">
            {enforcementCount}
          </p>
          <p className="mt-2 text-xs text-foreground-muted">
            Vault decisions
          </p>
        </div>
      </section>

      {/* Activity timeline */}
      <section className="space-y-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="eyebrow mb-2">EVENT MONITOR</div>
            <h2 className="text-xl font-semibold tracking-tight">
              Security event log
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Search, filter, and inspect recorded security events.
            </p>
          </div>

          <button
            type="button"
            onClick={addDemoEvent}
            className="inline-flex items-center justify-center gap-2 rounded bg-foreground px-4 py-2.5 text-xs font-semibold text-background transition-opacity hover:opacity-85"
          >
            <Activity size={14} />
            Add demo event
          </button>
        </div>

        {/* Search and filter controls */}
        <div className="flex flex-col gap-3 border-y border-border py-4">
          <div className="flex flex-col gap-3 lg:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-muted"
              />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search event, wallet address, or ID..."
                className="h-11 w-full border border-border bg-surface pl-9 pr-9 text-xs outline-none transition-colors placeholder:text-foreground-faint focus:border-foreground"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((value) => !value)}
              className={`inline-flex h-11 items-center justify-center gap-2 border px-4 text-xs font-medium transition-colors ${
                showFilters || hasActiveFilters
                  ? "border-foreground bg-surface-active"
                  : "border-border bg-surface hover:bg-surface-hover"
              }`}
            >
              <Filter size={14} />
              Filters
              {hasActiveFilters && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[9px] text-background">
                  !
                </span>
              )}
              <ChevronDown
                size={13}
                className={`transition-transform ${showFilters ? "rotate-180" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() =>
                setSortOrder((current) =>
                  current === "newest" ? "oldest" : "newest"
                )
              }
              className="inline-flex h-11 items-center justify-center gap-2 border border-border bg-surface px-4 text-xs font-medium transition-colors hover:bg-surface-hover"
            >
              <Clock3 size={14} />
              {sortOrder === "newest" ? "Newest first" : "Oldest first"}
            </button>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="category-filter"
                  className="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-foreground-muted"
                >
                  Event category
                </label>
                <select
                  id="category-filter"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as typeof category)
                  }
                  className="h-10 w-full border border-border bg-surface px-3 text-xs outline-none focus:border-foreground"
                >
                  {categoryOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="status-filter"
                  className="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-foreground-muted"
                >
                  Severity / status
                </label>
                <select
                  id="status-filter"
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as typeof status)
                  }
                  className="h-10 w-full border border-border bg-surface px-3 text-xs outline-none focus:border-foreground"
                >
                  {statusOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-2 text-xs text-foreground-muted transition-colors hover:text-foreground sm:col-span-2"
                >
                  <RotateCcw size={12} />
                  Clear all filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-foreground-muted">
            Showing{" "}
            <span className="font-data font-semibold text-foreground">
              {filteredEvents.length}
            </span>{" "}
            of {events.length} events
          </p>
          {hasActiveFilters && (
            <span className="text-[10px] uppercase tracking-wider text-foreground-muted">
              Filtered results
            </span>
          )}
        </div>

        {/* Event list */}
        <div className="border-y border-border">
          {filteredEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-active">
                <FileSearch size={20} className="text-foreground-muted" />
              </div>
              <h3 className="mt-4 text-sm font-semibold">
                No events found
              </h3>
              <p className="mt-1 max-w-xs text-xs leading-5 text-foreground-muted">
                Try changing your search query or clearing the active filters.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 text-xs font-semibold underline underline-offset-4"
              >
                Clear filters
              </button>
            </div>
          ) : (
            filteredEvents.map((event, index) => {
              const Icon = getCategoryIcon(event.category);

              return (
                <button
                  type="button"
                  key={event.id}
                  onClick={() => setSelectedEvent(event)}
                  className="group grid w-full min-w-0 grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-3 border-b border-border-subtle px-1 py-5 text-left transition-colors last:border-0 hover:bg-surface-hover sm:grid-cols-[40px_minmax(0,1fr)_auto_auto] sm:gap-4 sm:px-2"
                >
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded ${
                      event.status === "Critical"
                        ? "bg-danger-muted text-danger"
                        : event.status === "High"
                          ? "bg-warning-muted text-warning"
                          : event.status === "Success"
                            ? "bg-success-muted text-success"
                            : "bg-surface-active text-foreground-secondary"
                    }`}
                  >
                    <Icon size={16} />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-semibold sm:text-sm">
                        {event.title}
                      </span>
                      <ActivityStatus status={event.status} />
                    </div>
                    <p className="mt-1 line-clamp-2 max-w-2xl text-[11px] leading-5 text-foreground-muted">
                      {event.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-foreground-faint">
                      <span className="font-data">{event.id}</span>
                      <span>{event.category}</span>
                      <span className="font-data">{event.wallet}</span>
                    </div>
                  </div>

                  <div className="hidden whitespace-nowrap pt-1 text-right sm:block">
                    <span className="text-[10px] text-foreground-muted">
                      {event.time}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 pt-1 text-foreground-faint transition-colors group-hover:text-foreground">
                    <span className="hidden text-[10px] sm:block">
                      Inspect
                    </span>
                    <ArrowUpRight size={14} />
                  </div>

                  <span className="col-start-2 text-[10px] text-foreground-faint sm:hidden">
                    {event.time}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Footer note */}
      <div className="flex items-start gap-3 border-t border-border pt-5">
        <CalendarDays
          size={15}
          className="mt-0.5 shrink-0 text-foreground-muted"
        />
        <p className="max-w-3xl text-[11px] leading-5 text-foreground-muted">
          Activity records shown here are generated demo data. The event
          timeline is currently stored in local page state and is not yet
          connected to a persistent database or on-chain event listener.
        </p>
      </div>

      {/* Event detail modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedEvent(null);
            }
          }}
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto border border-border bg-surface shadow-xl">
            <div className="flex items-start justify-between border-b border-border p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-active">
                  {(() => {
                    const Icon = getCategoryIcon(selectedEvent.category);
                    return <Icon size={18} />;
                  })()}
                </div>
                <div className="min-w-0">
                  <p className="eyebrow mb-1">EVENT DETAILS</p>
                  <h3 className="text-base font-semibold">
                    {selectedEvent.title}
                  </h3>
                  <p className="mt-1 font-data text-[10px] text-foreground-muted">
                    {selectedEvent.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event details"
                className="rounded p-1.5 text-foreground-muted transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <X size={17} />
              </button>
            </div>

            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ActivityStatus status={selectedEvent.status} />
                <span className="text-xs text-foreground-muted">
                  {selectedEvent.time}
                </span>
              </div>

              <p className="text-sm leading-6 text-foreground-secondary">
                {selectedEvent.description}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-background-elevated p-3">
                  <p className="text-[10px] uppercase tracking-wider text-foreground-muted">
                    Category
                  </p>
                  <p className="mt-2 text-xs font-semibold">
                    {selectedEvent.category}
                  </p>
                </div>
                <div className="bg-background-elevated p-3">
                  <p className="text-[10px] uppercase tracking-wider text-foreground-muted">
                    Wallet
                  </p>
                  <p className="mt-2 font-data text-xs font-semibold">
                    {selectedEvent.wallet}
                  </p>
                </div>
              </div>

              <div>
                <p className="eyebrow mb-3">EVENT BREAKDOWN</p>
                <div className="divide-y divide-border border-y border-border">
                  {selectedEvent.details.map((detail, index) => (
                    <div
                      key={index}
                      className="flex items-start gap-3 py-3"
                    >
                      <span className="font-data text-[10px] text-foreground-faint">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <p className="text-xs leading-5 text-foreground-secondary">
                        {detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-start gap-2 border-t border-border pt-4">
                <ExternalLink
                  size={13}
                  className="mt-0.5 shrink-0 text-foreground-muted"
                />
                <p className="text-[10px] leading-5 text-foreground-muted">
                  This event is part of the AegisSig demo environment. No
                  verified on-chain transaction signature is available.
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-border px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="bg-foreground px-5 py-2.5 text-xs font-semibold text-background transition-opacity hover:opacity-85"
              >
                Close details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
