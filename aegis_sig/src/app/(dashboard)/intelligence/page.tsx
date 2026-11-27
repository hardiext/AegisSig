
"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  GitBranch,
  Network,
  Search,
  ShieldAlert,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";

type NodeType = "target" | "suspicious" | "intermediary" | "normal";
type RiskFilter = "all" | "high" | "medium" | "low";
type NetworkDepth = "direct" | "2hop";

type WalletNode = {
  id: string;
  label: string;
  address: string;
  x: number;
  y: number;
  hop: number;
  type: NodeType;
  balance: string;
  transactions: number;
  risk: number;
  description: string;
};

type WalletEdge = {
  from: string;
  to: string;
  amount: string;
  timestamp: string;
  signature: string;
};

const nodes: WalletNode[] = [
  {
    id: "target",
    label: "Target wallet",
    address: "7xKp9mQ2vR4nW8aL3sT6yH5jF1bD9eC2",
    x: 380,
    y: 210,
    hop: 0,
    type: "target",
    balance: "12.45 SOL",
    transactions: 148,
    risk: 87,
    description: "Wallet currently being investigated.",
  },
  {
    id: "source-1",
    label: "Funding source A",
    address: "9wF3kL8mN2pQ5vR7xT1aB4cD6eH9jK2",
    x: 165,
    y: 105,
    hop: 1,
    type: "suspicious",
    balance: "245.80 SOL",
    transactions: 392,
    risk: 96,
    description:
      "Direct funding source associated with a flagged wallet cluster.",
  },
  {
    id: "source-2",
    label: "Funding source B",
    address: "4mR8vK2xP6nT9wL3aB5cD7eH1jF4qS",
    x: 165,
    y: 315,
    hop: 1,
    type: "intermediary",
    balance: "82.30 SOL",
    transactions: 87,
    risk: 64,
    description:
      "Intermediate wallet with repeated transfers to the target.",
  },
  {
    id: "source-3",
    label: "Funding source C",
    address: "2nB6vX9mQ4pR7wK1aT5cD8eH3jF6sL",
    x: 595,
    y: 105,
    hop: 1,
    type: "suspicious",
    balance: "183.20 SOL",
    transactions: 276,
    risk: 91,
    description:
      "Wallet linked to multiple suspicious funding activities.",
  },
  {
    id: "source-4",
    label: "Funding source D",
    address: "8qT4mN7vK2xP5wR9aB1cD6eH3jF8sL",
    x: 595,
    y: 315,
    hop: 1,
    type: "normal",
    balance: "18.60 SOL",
    transactions: 42,
    risk: 18,
    description:
      "No significant suspicious indicators in this demo dataset.",
  },
  {
    id: "hop-1",
    label: "Linked wallet 01",
    address: "5aC8dE2fG6hJ9kL3mN7pQ1rT4vW8xB",
    x: 65,
    y: 40,
    hop: 2,
    type: "suspicious",
    balance: "510.40 SOL",
    transactions: 524,
    risk: 98,
    description: "Second-hop wallet connected to Funding source A.",
  },
  {
    id: "hop-2",
    label: "Linked wallet 02",
    address: "3pL7mN1vQ5xR9wK2aB6cD4eH8jF",
    x: 65,
    y: 180,
    hop: 2,
    type: "intermediary",
    balance: "43.10 SOL",
    transactions: 63,
    risk: 59,
    description: "Connected through a secondary funding relationship.",
  },
  {
    id: "hop-3",
    label: "Linked wallet 03",
    address: "6vR2xT8mK4pN9wL1aB5cD7eH3jF",
    x: 65,
    y: 390,
    hop: 2,
    type: "normal",
    balance: "8.20 SOL",
    transactions: 19,
    risk: 12,
    description: "Low-risk wallet in the extended transaction network.",
  },
  {
    id: "hop-4",
    label: "Linked wallet 04",
    address: "1jF5sL9wK3mN7vQ2xR6pT4aB8cD",
    x: 695,
    y: 40,
    hop: 2,
    type: "suspicious",
    balance: "320.90 SOL",
    transactions: 301,
    risk: 93,
    description: "Second-hop wallet linked to Funding source C.",
  },
  {
    id: "hop-5",
    label: "Linked wallet 05",
    address: "7eH3jF6sL9wK2xR5mN1vQ4pT8aB",
    x: 695,
    y: 180,
    hop: 2,
    type: "intermediary",
    balance: "27.50 SOL",
    transactions: 34,
    risk: 52,
    description: "Wallet with indirect exposure to the target network.",
  },
  {
    id: "hop-6",
    label: "Linked wallet 06",
    address: "4cD8eH2jF6sL9wK3mN7vQ1xR5pT",
    x: 695,
    y: 390,
    hop: 2,
    type: "normal",
    balance: "5.70 SOL",
    transactions: 12,
    risk: 8,
    description: "No major risk indicators in this demo dataset.",
  },
];

const edges: WalletEdge[] = [
  {
    from: "hop-1",
    to: "source-1",
    amount: "125 SOL",
    timestamp: "2026-11-25 10:42",
    signature: "5xKp...9aLm",
  },
  {
    from: "hop-2",
    to: "source-1",
    amount: "42 SOL",
    timestamp: "2026-11-25 11:18",
    signature: "3nRq...7bTk",
  },
  {
    from: "hop-3",
    to: "source-2",
    amount: "8 SOL",
    timestamp: "2026-11-25 12:04",
    signature: "8mWp...2cFj",
  },
  {
    from: "source-1",
    to: "target",
    amount: "24.5 SOL",
    timestamp: "2026-11-25 13:25",
    signature: "2kLs...8dQp",
  },
  {
    from: "source-2",
    to: "target",
    amount: "6.2 SOL",
    timestamp: "2026-11-25 14:10",
    signature: "7vBt...4nHx",
  },
  {
    from: "source-3",
    to: "target",
    amount: "18.8 SOL",
    timestamp: "2026-11-25 15:32",
    signature: "9jFr...5mNz",
  },
  {
    from: "source-4",
    to: "target",
    amount: "1.5 SOL",
    timestamp: "2026-11-25 16:45",
    signature: "4cDw...1pLk",
  },
  {
    from: "hop-4",
    to: "source-3",
    amount: "86 SOL",
    timestamp: "2026-11-25 09:20",
    signature: "6rVx...3qMn",
  },
  {
    from: "hop-5",
    to: "source-3",
    amount: "12 SOL",
    timestamp: "2026-11-25 09:55",
    signature: "1bNc...8wTp",
  },
  {
    from: "hop-6",
    to: "source-4",
    amount: "2 SOL",
    timestamp: "2026-11-25 10:15",
    signature: "5hJm...6xQr",
  },
];

const typeStyles: Record<
  NodeType,
  { fill: string; stroke: string; text: string }
> = {
  target: {
    fill: "#D2F36B",
    stroke: "#A7C94D",
    text: "#20251B",
  },
  suspicious: {
    fill: "#C45E57",
    stroke: "#A74640",
    text: "#FFFFFF",
  },
  intermediary: {
    fill: "#D5A34E",
    stroke: "#B77B31",
    text: "#20251B",
  },
  normal: {
    fill: "#92998D",
    stroke: "#747D70",
    text: "#FFFFFF",
  },
};

function shortenAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-5)}`;
}

function RiskLabel({ score }: { score: number }) {
  const color =
    score >= 70
      ? "text-danger"
      : score >= 30
        ? "text-warning"
        : "text-success";

  return (
    <span className={`font-data text-sm font-semibold ${color}`}>
      {score}
    </span>
  );
}

export default function IntelligencePage() {
  const [selectedId, setSelectedId] = useState("target");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<WalletEdge | null>(null);

  const [depth, setDepth] = useState<NetworkDepth>("2hop");
  const [suspiciousOnly, setSuspiciousOnly] = useState(false);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);

  const selectedNode =
    nodes.find((node) => node.id === selectedId) ?? nodes[0];

  const visibleNodes = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return nodes.filter((node) => {
      const matchesDepth = depth === "2hop" || node.hop <= 1;

      const matchesRisk =
        riskFilter === "all" ||
        (riskFilter === "high" && node.risk >= 70) ||
        (riskFilter === "medium" && node.risk >= 30 && node.risk < 70) ||
        (riskFilter === "low" && node.risk < 30);

      const matchesSuspicious =
        !suspiciousOnly ||
        node.type === "target" ||
        node.type === "suspicious";

      const matchesSearch =
        !keyword ||
        node.label.toLowerCase().includes(keyword) ||
        node.address.toLowerCase().includes(keyword);

      return (
        matchesDepth &&
        matchesRisk &&
        matchesSuspicious &&
        matchesSearch
      );
    });
  }, [depth, suspiciousOnly, riskFilter, search]);

  const visibleIds = useMemo(
    () => new Set(visibleNodes.map((node) => node.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (edge) => visibleIds.has(edge.from) && visibleIds.has(edge.to)
      ),
    [visibleIds]
  );

  const suspiciousCount = nodes.filter(
    (node) => node.type === "suspicious"
  ).length;

  const resetInvestigation = () => {
    setSelectedId("target");
    setHoveredId(null);
    setSelectedEdge(null);
    setDepth("2hop");
    setSuspiciousOnly(false);
    setRiskFilter("all");
    setSearch("");
    setZoom(1);
  };

  const selectNode = (id: string) => {
    setSelectedId(id);
    setSelectedEdge(null);
  };

  return (
    <div className="w-full min-w-0 space-y-8 overflow-x-clip">
      {/* Heading */}
      <section className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <div className="eyebrow mb-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-danger" />
            NETWORK ANALYSIS
          </div>

          <h1 className="editorial-title text-3xl sm:text-4xl">
            Threat intelligence
            <span className="text-foreground-faint">.</span>
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground-muted">
            Investigate wallet relationships, trace suspicious funding sources,
            and identify potential exposure across transaction networks.
          </p>
        </div>

        <span className="flex w-fit shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          Demo dataset
        </span>
      </section>

      {/* Metrics */}
      <section className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-border py-5 md:grid-cols-4">
        <div>
          <p className="text-xs text-foreground-muted">Wallets analyzed</p>
          <p className="mt-2 font-data text-2xl font-semibold text-foreground">
            11
          </p>
          <p className="mt-1 text-xs text-foreground-faint">
            Across 2 network hops
          </p>
        </div>

        <div>
          <p className="text-xs text-foreground-muted">Suspicious wallets</p>
          <p className="mt-2 font-data text-2xl font-semibold text-danger">
            {suspiciousCount}
          </p>
          <p className="mt-1 text-xs text-foreground-faint">
            Flagged in demo data
          </p>
        </div>

        <div>
          <p className="text-xs text-foreground-muted">Direct connections</p>
          <p className="mt-2 font-data text-2xl font-semibold text-foreground">
            4
          </p>
          <p className="mt-1 text-xs text-foreground-faint">
            1-hop relationships
          </p>
        </div>

        <div>
          <p className="text-xs text-foreground-muted">Network risk</p>
          <p className="mt-2 font-data text-2xl font-semibold text-danger">
            High
          </p>
          <p className="mt-1 text-xs text-foreground-faint">
            Based on simulated indicators
          </p>
        </div>
      </section>

      {/* Graph heading and filters */}
      <section className="min-w-0">
        <div className="mb-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2">
              <Network size={16} className="text-foreground-muted" />
              <h2 className="text-base font-semibold text-foreground">
                Wallet relationship graph
              </h2>
            </div>
            <p className="mt-1 text-xs text-foreground-muted">
              Select a node or connection to inspect transaction relationships.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-border bg-surface p-1">
              <button
                onClick={() => setDepth("direct")}
                className={`rounded px-3 py-1.5 text-xs transition-colors ${
                  depth === "direct"
                    ? "bg-foreground text-background"
                    : "text-foreground-muted hover:text-foreground"
                }`}
              >
                Direct
              </button>

              <button
                onClick={() => setDepth("2hop")}
                className={`rounded px-3 py-1.5 text-xs transition-colors ${
                  depth === "2hop"
                    ? "bg-foreground text-background"
                    : "text-foreground-muted hover:text-foreground"
                }`}
              >
                2-hop network
              </button>
            </div>

            <select
              value={riskFilter}
              onChange={(event) =>
                setRiskFilter(event.target.value as RiskFilter)
              }
              className="h-9 rounded-md border border-border bg-surface px-3 text-xs text-foreground outline-none focus:border-primary"
            >
              <option value="all">All risk levels</option>
              <option value="high">High risk</option>
              <option value="medium">Medium risk</option>
              <option value="low">Low risk</option>
            </select>

            <button
              onClick={() => setSuspiciousOnly((value) => !value)}
              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                suspiciousOnly
                  ? "border-danger/40 bg-danger-muted text-danger"
                  : "border-border bg-surface text-foreground-secondary hover:bg-surface-hover"
              }`}
            >
              <ShieldAlert size={14} />
              Suspicious only
            </button>
          </div>
        </div>

        {/* Graph panel */}
        <div className="overflow-hidden rounded-lg border border-border bg-[#191D19]">
          {/* Toolbar */}
          <div className="flex flex-col justify-between gap-3 border-b border-white/10 px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs text-white/60">
              <GitBranch size={14} />
              <span>Funding relationship map</span>
              <span className="text-white/30">/</span>
              <span className="font-data text-[#D2F36B]">
                {visibleNodes.length} nodes
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search wallet..."
                  className="h-9 w-full rounded border border-white/10 bg-white/5 pl-9 pr-8 text-xs text-white outline-none placeholder:text-white/35 focus:border-[#D2F36B]/60"
                />

                {search && (
                  <button
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    setZoom((value) => Math.max(0.7, value - 0.1))
                  }
                  aria-label="Zoom out"
                  className="flex h-9 w-9 items-center justify-center rounded border border-white/10 text-white/70 transition-colors hover:bg-white/10"
                >
                  <ZoomOut size={15} />
                </button>

                <span className="w-12 text-center font-data text-xs text-white/60">
                  {Math.round(zoom * 100)}%
                </span>

                <button
                  onClick={() =>
                    setZoom((value) => Math.min(1.5, value + 0.1))
                  }
                  aria-label="Zoom in"
                  className="flex h-9 w-9 items-center justify-center rounded border border-white/10 text-white/70 transition-colors hover:bg-white/10"
                >
                  <ZoomIn size={15} />
                </button>

                <button
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom"
                  className="flex h-9 w-9 items-center justify-center rounded border border-white/10 text-white/70 transition-colors hover:bg-white/10"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>
          </div>

          {/* Graph */}
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`${380 - 380 / zoom} ${220 - 220 / zoom} ${760 / zoom} ${440 / zoom}`}
              className="block h-auto w-full"
              role="img"
              aria-label="Wallet relationship graph"
            >
              <defs>
                <pattern
                  id="graph-grid"
                  width="28"
                  height="28"
                  patternUnits="userSpaceOnUse"
                >
                  <circle
                    cx="1"
                    cy="1"
                    r="1"
                    fill="#FFFFFF"
                    opacity="0.09"
                  />
                </pattern>
              </defs>

              <rect width="760" height="440" fill="url(#graph-grid)" />

              {/* Hop labels */}
              <text
                x="20"
                y="420"
                fill="#FFFFFF"
                opacity="0.35"
                fontSize="10"
                letterSpacing="1.5"
              >
                HOP 2
              </text>

              <text
                x="275"
                y="420"
                fill="#FFFFFF"
                opacity="0.35"
                fontSize="10"
                letterSpacing="1.5"
              >
                HOP 1
              </text>

              <text
                x="370"
                y="420"
                fill="#D2F36B"
                opacity="0.75"
                fontSize="10"
                letterSpacing="1.5"
              >
                TARGET
              </text>

              <text
                x="660"
                y="420"
                fill="#FFFFFF"
                opacity="0.35"
                fontSize="10"
                letterSpacing="1.5"
              >
                HOP 2
              </text>

              {/* Edges */}
              {visibleEdges.map((edge) => {
                const from = nodes.find((node) => node.id === edge.from)!;
                const to = nodes.find((node) => node.id === edge.to)!;

                const isSelected =
                  selectedId === from.id || selectedId === to.id;

                const isActive = selectedEdge === edge;

                return (
                  <g
                    key={`${edge.from}-${edge.to}`}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedEdge(edge);
                      setSelectedId(edge.to);
                    }}
                  >
                    <line
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke={
                        from.type === "suspicious" ||
                        to.type === "suspicious"
                          ? "#C45E57"
                          : "#FFFFFF"
                      }
                      strokeWidth={isActive ? 3 : isSelected ? 2 : 1.3}
                      strokeOpacity={
                        isActive ? 1 : isSelected ? 0.85 : 0.28
                      }
                      strokeDasharray={
                        from.type === "normal" || to.type === "normal"
                          ? "4 5"
                          : "none"
                      }
                    />

                    {/* Invisible click target */}
                    <line
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke="transparent"
                      strokeWidth="14"
                    />

                    {isActive && (
                      <circle
                        cx={(from.x + to.x) / 2}
                        cy={(from.y + to.y) / 2}
                        r="4"
                        fill="#D2F36B"
                      />
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {visibleNodes.map((node) => {
                const style = typeStyles[node.type];
                const isSelected = selectedId === node.id;
                const isHovered = hoveredId === node.id;
                const radius = node.type === "target" ? 17 : 12;

                const tooltipX = Math.min(
                  Math.max(node.x - 75, 5),
                  605
                );
                const tooltipY = Math.max(node.y - 78, 5);

                return (
                  <g
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${node.label}, risk score ${node.risk}`}
                    onClick={() => selectNode(node.id)}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        selectNode(node.id);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={radius + 9}
                        fill="none"
                        stroke="#D2F36B"
                        strokeWidth="1"
                        strokeOpacity="0.7"
                        strokeDasharray="3 4"
                      />
                    )}

                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius + 4}
                      fill={style.fill}
                      opacity="0.13"
                    />

                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={style.fill}
                      stroke={isSelected ? "#FFFFFF" : style.stroke}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />

                    {node.type === "target" && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r="5"
                        fill={style.text}
                      />
                    )}

                    <text
                      x={node.x}
                      y={node.y + radius + 17}
                      fill={isSelected ? "#D2F36B" : "#FFFFFF"}
                      fontSize="10"
                      textAnchor="middle"
                      opacity={isSelected ? 1 : 0.75}
                      fontWeight={isSelected ? 600 : 400}
                    >
                      {node.label}
                    </text>

                    {/* Hover tooltip */}
                    {isHovered && (
                      <g pointerEvents="none">
                        <rect
                          x={tooltipX}
                          y={tooltipY}
                          width="150"
                          height="48"
                          rx="5"
                          fill="#30382F"
                          stroke="#D2F36B"
                          strokeOpacity="0.5"
                        />

                        <text
                          x={tooltipX + 75}
                          y={tooltipY + 18}
                          fill="#FFFFFF"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                        >
                          {node.label}
                        </text>

                        <text
                          x={tooltipX + 75}
                          y={tooltipY + 35}
                          fill="#D2F36B"
                          textAnchor="middle"
                          fontSize="9"
                        >
                          Risk score: {node.risk}/100
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {visibleNodes.length === 0 && (
                <text
                  x="380"
                  y="220"
                  fill="#FFFFFF"
                  opacity="0.7"
                  fontSize="13"
                  textAnchor="middle"
                >
                  No matching wallets found
                </text>
              )}
            </svg>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/10 px-4 py-3">
            {[
              { color: "#D2F36B", label: "Target wallet" },
              { color: "#C45E57", label: "Suspicious" },
              { color: "#D5A34E", label: "Intermediary" },
              { color: "#92998D", label: "Normal" },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-2 text-[11px] text-white/60"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Selected transaction */}
      {selectedEdge && (
        <section className="rounded-lg border border-primary/40 bg-primary-muted/30 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow mb-2">SELECTED TRANSACTION</div>
              <p className="text-sm font-semibold text-foreground">
                Wallet relationship detected
              </p>
              <p className="mt-1 text-xs text-foreground-muted">
                {nodes.find((node) => node.id === selectedEdge.from)?.label}
                {" → "}
                {nodes.find((node) => node.id === selectedEdge.to)?.label}
              </p>
            </div>

            <button
              onClick={() => setSelectedEdge(null)}
              aria-label="Close transaction details"
              className="text-foreground-muted hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-3 sm:grid-cols-3">
            <div>
              <p className="text-xs text-foreground-muted">Transfer amount</p>
              <p className="mt-1 font-data text-lg font-semibold text-foreground">
                {selectedEdge.amount}
              </p>
            </div>

            <div>
              <p className="text-xs text-foreground-muted">Timestamp</p>
              <p className="mt-1 font-data text-sm text-foreground">
                {selectedEdge.timestamp}
              </p>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs text-foreground-muted">Signature</p>
              <p className="mt-1 font-data text-sm text-foreground">
                {selectedEdge.signature}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Wallet details and relationships */}
      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <div className="min-w-0 rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <div className="eyebrow mb-1">SELECTED ENTITY</div>
              <h2 className="text-base font-semibold text-foreground">
                Wallet details
              </h2>
            </div>
            <Wallet size={17} className="text-foreground-muted" />
          </div>

          <div className="space-y-5 p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {selectedNode.label}
                </p>
                <p className="mt-1 break-all font-data text-xs text-foreground-muted">
                  {selectedNode.address}
                </p>
              </div>

              <span
                className={`w-fit rounded px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                  selectedNode.type === "suspicious"
                    ? "bg-danger-muted text-danger"
                    : selectedNode.type === "intermediary"
                      ? "bg-warning-muted text-warning"
                      : selectedNode.type === "target"
                        ? "bg-primary-muted text-foreground"
                        : "bg-surface-active text-foreground-secondary"
                }`}
              >
                {selectedNode.type}
              </span>
            </div>

            <p className="text-sm leading-6 text-foreground-secondary">
              {selectedNode.description}
            </p>

            <div className="grid grid-cols-2 gap-4 border-y border-border py-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-foreground-muted">
                  Risk score
                </p>
                <p className="mt-1">
                  <RiskLabel score={selectedNode.risk} />
                  <span className="ml-1 text-xs text-foreground-faint">
                    / 100
                  </span>
                </p>
              </div>

              <div>
                <p className="text-[11px] text-foreground-muted">Balance</p>
                <p className="mt-1 font-data text-sm font-medium text-foreground">
                  {selectedNode.balance}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-foreground-muted">
                  Transactions
                </p>
                <p className="mt-1 font-data text-sm font-medium text-foreground">
                  {selectedNode.transactions}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-foreground-muted">
                  Network hop
                </p>
                <p className="mt-1 font-data text-sm font-medium text-foreground">
                  {selectedNode.hop === 0 ? "Target" : selectedNode.hop}
                </p>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs text-foreground-muted">
                  Risk assessment
                </span>
                <span className="font-data text-xs text-foreground">
                  {selectedNode.risk}%
                </span>
              </div>

              <div className="h-1.5 overflow-hidden rounded-full bg-surface-active">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    selectedNode.risk >= 70
                      ? "bg-danger"
                      : selectedNode.risk >= 30
                        ? "bg-warning"
                        : "bg-success"
                  }`}
                  style={{ width: `${selectedNode.risk}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Relationship summary */}
        <div className="min-w-0 rounded-lg border border-border bg-surface">
          <div className="border-b border-border px-5 py-4">
            <div className="eyebrow mb-1">NETWORK EXPOSURE</div>
            <h2 className="text-base font-semibold text-foreground">
              Relationship summary
            </h2>
          </div>

          <div className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-danger-muted p-2 text-danger">
                <ArrowDownLeft size={16} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">
                  Incoming funding
                </p>
                <p className="mt-1 text-xs leading-5 text-foreground-muted">
                  {selectedNode.hop === 0
                    ? "4 direct funding relationships identified in this demo."
                    : "Funding relationship observed within the simulated network."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="rounded-md bg-info-muted p-2 text-info">
                <ArrowUpRight size={16} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">
                  Network connections
                </p>
                <p className="mt-1 text-xs leading-5 text-foreground-muted">
                  {selectedNode.hop === 0
                    ? "6 second-hop wallets are included in the extended network."
                    : `This wallet is positioned at hop ${selectedNode.hop} from the target.`}
                </p>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-foreground-muted">
                  Selected wallet
                </span>
                <span className="font-data text-xs text-foreground">
                  {shortenAddress(selectedNode.address)}
                </span>
              </div>

              <button
                onClick={resetInvestigation}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-md border border-border px-3 py-2.5 text-xs font-medium text-foreground-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                Reset investigation
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Notice */}
      <section className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-muted/40 p-4">
        <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warning" />
        <div>
          <p className="text-xs font-semibold text-foreground">
            Simulated intelligence data
          </p>
          <p className="mt-1 text-xs leading-5 text-foreground-secondary">
            Wallet relationships, balances, risk scores, and transaction
            indicators on this page are demonstration data. They do not
            represent verified on-chain activity or a live threat assessment.
          </p>
        </div>
      </section>
    </div>
  );
}
