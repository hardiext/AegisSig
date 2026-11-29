"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Database,
  ExternalLink,
  GitBranch,
  Layers,
  LoaderCircle,
  Network,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type {
  GraphEdge,
  GraphNode,
  RiskLevel,
  SolanaNetwork,
} from "@/types/common.types";
import type {
  CommonFunderCluster,
  RelatedWalletSummary,
} from "@/types/api.types";
import {
  useIntelligenceGraph,
  type HopFilter,
  type RiskFilter,
} from "@/features/intelligence-ui/hooks/useIntelligenceGraph";
import { FundingGraphCanvas } from "@/features/intelligence-ui/components/FundingGraphCanvas";
import { formatLamportsToSol } from "@/features/scanner/services/vault-execution.service";

const SAMPLE_WALLET = "4ctAq8ee8qXHd8wx2K7gwZw43Jnm3eFbptcotWb4WiA3";

const riskBadgeClass: Record<RiskLevel, string> = {
  critical: "bg-danger-muted text-danger",
  high: "bg-warning-muted text-warning",
  medium: "bg-info-muted text-info",
  low: "bg-success-muted text-success",
};

function shorten(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function formatWindow(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h`;
  return `${(seconds / 86400).toFixed(1)}d`;
}

export default function IntelligencePage() {
  const intel = useIntelligenceGraph("devnet");
  const [copiedAddr, setCopiedAddr] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const idParam = params.get("id") || params.get("address");
    const netParam = params.get("network");
    const targetNet: SolanaNetwork | undefined =
      netParam === "mainnet-beta" || netParam === "devnet"
        ? netParam
        : undefined;

    if (idParam) {
      void intel.loadByIdOrAddress(idParam, targetNet);
    }
    // Load initial deep-linked intelligence target once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const augmentedGraph = useMemo(() => {
    const empty = {
      nodes: [] as GraphNode[],
      edges: [] as GraphEdge[],
      relatedMap: new Map<string, RelatedWalletSummary>(),
    };
    if (!intel.result) return empty;

    const nodesMap = new Map<string, GraphNode>();
    for (const n of intel.result.nodes) {
      nodesMap.set(n.address, n);
    }

    const edgesList: GraphEdge[] = [...intel.result.edges];
    const edgePairKeys = new Set<string>(
      edgesList.map((e) => `${e.source}->${e.target}`),
    );

    const relatedMap = new Map<string, RelatedWalletSummary>();
    for (const rw of intel.result.relatedWallets) {
      relatedMap.set(rw.address, rw);
    }

    for (const cluster of intel.result.clusterSummary.commonFunders) {
      const avgAmount =
        cluster.fundedWallets.length > 0
          ? Math.round(
              cluster.totalAmountLamports / cluster.fundedWallets.length,
            )
          : cluster.totalAmountLamports;

      for (const recipient of cluster.fundedWallets) {
        if (!nodesMap.has(recipient)) {
          nodesMap.set(recipient, {
            id: recipient,
            address: recipient,
            riskScore: 45,
            riskLevel: "medium",
            hop: 2,
          });
        }

        if (!relatedMap.has(recipient)) {
          relatedMap.set(recipient, {
            address: recipient,
            hop: 2,
            relationDepthLabel: "2-hop",
            role: "indirect_funder",
            totalAmountLamports: avgAmount,
            transferCount: 1,
            riskScore: 45,
            riskLevel: "medium",
            clusterId: cluster.clusterId,
          });
        }

        const pairKey = `${cluster.funderAddress}->${recipient}`;
        if (!edgePairKeys.has(pairKey)) {
          edgePairKeys.add(pairKey);
          edgesList.push({
            id: `sybil:${cluster.clusterId}:${cluster.funderAddress}:${recipient}`,
            source: cluster.funderAddress,
            target: recipient,
            amount: avgAmount,
            signature: cluster.signatures[0] ?? "",
            timestamp: intel.result.analyzedAt,
          });
        }
      }
    }

    return {
      nodes: Array.from(nodesMap.values()),
      edges: edgesList,
      relatedMap,
    };
  }, [intel.result]);

  const relatedByAddress = augmentedGraph.relatedMap;

  const filteredNodes = useMemo(() => {
    if (!intel.result) return [];
    return augmentedGraph.nodes.filter((node) => {
      if (node.hop === 0) return true;
      if (intel.hopFilter === "1-hop" && node.hop !== 1) return false;
      if (intel.hopFilter === "2-hop" && node.hop !== 2) return false;
      if (intel.riskFilter !== "all" && node.riskLevel !== intel.riskFilter) {
        return false;
      }
      if (intel.clusterFilter !== "all") {
        const meta = relatedByAddress.get(node.address);
        if (!meta || meta.clusterId !== intel.clusterFilter) {
          return false;
        }
      }
      return true;
    });
  }, [
    augmentedGraph.nodes,
    intel.clusterFilter,
    intel.hopFilter,
    intel.result,
    intel.riskFilter,
    relatedByAddress,
  ]);

  const nodeByAddress = useMemo(() => {
    const map = new Map<string, GraphNode>();
    for (const node of filteredNodes) {
      map.set(node.address, node);
    }
    return map;
  }, [filteredNodes]);

  const visibleEdges = useMemo(() => {
    if (!intel.result) return [];
    return augmentedGraph.edges.filter(
      (edge) =>
        nodeByAddress.has(edge.source) && nodeByAddress.has(edge.target),
    );
  }, [augmentedGraph.edges, intel.result, nodeByAddress]);

  const selectedNode = useMemo(() => {
    if (!intel.selectedAddress) return filteredNodes[0] ?? null;
    return (
      nodeByAddress.get(intel.selectedAddress) ?? filteredNodes[0] ?? null
    );
  }, [filteredNodes, intel.selectedAddress, nodeByAddress]);

  const selectedRelatedMeta = selectedNode
    ? relatedByAddress.get(selectedNode.address) ?? null
    : null;

  const selectedEdges = useMemo(() => {
    if (!selectedNode || !intel.result) return [];
    return augmentedGraph.edges.filter(
      (e) =>
        e.source === selectedNode.address || e.target === selectedNode.address,
    );
  }, [augmentedGraph.edges, intel.result, selectedNode]);

  const filteredClusters: CommonFunderCluster[] = useMemo(() => {
    const clusters = intel.result?.clusterSummary.commonFunders ?? [];
    if (intel.clusterFilter === "all") return clusters;
    return clusters.filter((c) => c.clusterId === intel.clusterFilter);
  }, [intel.clusterFilter, intel.result]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="w-full min-w-0 space-y-8 overflow-x-clip">
      {/* Header */}
      <section className="border-b border-border pb-7">
        <p className="eyebrow">INTELLIGENCE / 2-HOP FUNDING GRAPH</p>

        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h1 className="editorial-title text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Threat{" "}
              <span className="text-foreground-muted">intelligence.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground-secondary">
              Explore live 1-hop (direct) and 2-hop (indirect) funding
              relationships, common-funder clusters, sybil bursts, and threat
              intelligence exposure.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs text-foreground-muted">
            <span className="h-2 w-2 rounded-full bg-success" />
            LIVE TELEMETRY
          </div>
        </div>
      </section>

      {/* Search & Controls */}
      <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground-muted"
            />
            <input
              value={intel.queryInput}
              onChange={(e) => {
                intel.setQueryInput(e.target.value);
                intel.setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !intel.isLoading) {
                  void intel.analyzeAddress();
                }
              }}
              placeholder="Enter Solana wallet address or persisted scan UUID..."
              disabled={intel.isLoading}
              className="h-11 w-full rounded-md border border-border bg-background pl-10 pr-4 font-mono text-xs text-foreground outline-none placeholder:text-foreground-faint focus:border-foreground disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Solana network"
              value={intel.network}
              onChange={(e) =>
                intel.setNetwork(e.target.value as SolanaNetwork)
              }
              className="h-11 rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="devnet">devnet</option>
              <option value="mainnet-beta">mainnet-beta</option>
            </select>

            <button
              type="button"
              disabled={intel.isLoading}
              onClick={() => void intel.analyzeAddress()}
              className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-strong disabled:opacity-60"
            >
              {intel.isLoading ? (
                <>
                  <LoaderCircle size={14} className="animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Network size={14} />
                  Trace 2-Hop Graph
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={intel.isLoading}
            onClick={() => {
              intel.setQueryInput(SAMPLE_WALLET);
              void intel.analyzeAddress(SAMPLE_WALLET);
            }}
            className="inline-flex items-center gap-1.5 text-xs text-foreground-secondary transition-colors hover:text-foreground"
          >
            <Activity size={13} />
            Try sample address ({shorten(SAMPLE_WALLET)})
          </button>

          <button
            type="button"
            onClick={intel.reset}
            className="inline-flex items-center gap-1.5 text-xs text-foreground-muted transition-colors hover:text-foreground"
          >
            <RotateCcw size={13} />
            Reset graph
          </button>
        </div>

        {intel.error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-muted/30 p-3 text-xs text-danger">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{intel.error}</span>
          </div>
        )}
      </section>

      {/* Loading State */}
      {intel.isLoading && (
        <section className="rounded-lg border border-border bg-surface p-10 text-center">
          <LoaderCircle
            size={28}
            className="mx-auto animate-spin text-foreground"
          />
          <p className="mt-4 text-sm font-medium text-foreground">
            Building 2-hop funding graph
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Tracing Hop-1 direct funders, Hop-2 indirect sources, and common
            funder clusters...
          </p>
        </section>
      )}

      {/* Empty State */}
      {!intel.isLoading && !intel.result && !intel.error && (
        <section className="rounded-lg border border-dashed border-border px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background-elevated text-foreground-muted">
            <GitBranch size={20} />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">
            No funding graph loaded
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-foreground-muted">
            Enter a Solana wallet address or persisted scan UUID above to
            inspect 1-hop direct funding, 2-hop indirect relationships, and
            cluster patterns.
          </p>
        </section>
      )}

      {/* Loaded Result */}
      {!intel.isLoading && intel.result && (
        <div className="space-y-6">
          {/* Top Metrics & Data Source */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="font-mono text-[10px] uppercase text-foreground-muted">
                GRAPH RISK SCORE
              </p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-semibold text-foreground">
                  {intel.result.graphRiskScore}
                  <span className="text-sm font-normal text-foreground-muted">
                    /100
                  </span>
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeClass[intel.result.graphRiskLevel]}`}
                >
                  {intel.result.graphRiskLevel}
                </span>
              </div>
              <p className="mt-2 font-mono text-[10px] text-foreground-muted">
                T={intel.result.subScores.threatIntelligence} · G=
                {intel.result.subScores.fundingGraph}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="font-mono text-[10px] uppercase text-foreground-muted">
                RELATION DEPTH
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">
                {intel.result.relationDepthLabel}
              </p>
              <p className="mt-2 text-xs text-foreground-muted">
                {intel.result.nodes.length} nodes · {intel.result.edges.length}{" "}
                transfers
              </p>
            </div>

            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="font-mono text-[10px] uppercase text-foreground-muted">
                CLUSTERS DETECTED
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">
                {intel.result.clusterIds.length}
              </p>
              <p className="mt-2 text-xs text-foreground-muted">
                {intel.result.clusterSummary.hasSybilPattern
                  ? "Sybil pattern flagged"
                  : intel.result.clusterSummary.hasBurnerPassThrough
                    ? "Burner pass-through flagged"
                    : "No sybil burst flagged"}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-surface p-4">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase text-foreground-muted">
                  DATA SOURCE
                </p>
                <Database size={14} className="text-foreground-muted" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                    intel.result.dataSource === "live"
                      ? "bg-success-muted text-success"
                      : "bg-info-muted text-info"
                  }`}
                >
                  {intel.result.dataSource}
                </span>
                <span className="font-mono text-xs text-foreground-secondary">
                  ({intel.result.availability})
                </span>
              </div>
              <p className="mt-2 truncate font-mono text-[10px] text-foreground-muted">
                Providers:{" "}
                {intel.result.providersUsed?.join(", ") || "solana-rpc"}
              </p>
            </div>
          </section>

          {/* Filters */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background-elevated px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] uppercase text-foreground-muted">
                  Hop:
                </span>
                {(["all", "1-hop", "2-hop"] as HopFilter[]).map((hop) => (
                  <button
                    key={hop}
                    type="button"
                    onClick={() => intel.setHopFilter(hop)}
                    className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      intel.hopFilter === hop
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "bg-surface text-foreground-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {hop === "all"
                      ? "All Hops"
                      : hop === "1-hop"
                        ? "Hop-1 (Direct)"
                        : "Hop-2 (Indirect)"}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] uppercase text-foreground-muted">
                  Risk:
                </span>
                <select
                  aria-label="Filter by risk level"
                  value={intel.riskFilter}
                  onChange={(e) =>
                    intel.setRiskFilter(e.target.value as RiskFilter)
                  }
                  className="h-7 rounded border border-border bg-surface px-2 font-mono text-[11px] text-foreground outline-none"
                >
                  <option value="all">All Levels</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              {intel.result.clusterIds.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase text-foreground-muted">
                    Cluster:
                  </span>
                  <select
                    aria-label="Filter by cluster"
                    value={intel.clusterFilter}
                    onChange={(e) => intel.setClusterFilter(e.target.value)}
                    className="h-7 rounded border border-border bg-surface px-2 font-mono text-[11px] text-foreground outline-none"
                  >
                    <option value="all">All Clusters</option>
                    {intel.result.clusterIds.map((cid) => (
                      <option key={cid} value={cid}>
                        {cid}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <span className="font-mono text-[10px] text-foreground-muted">
              Scroll or drag graph to pan &amp; inspect · Click node for details
            </span>
          </section>

          {/* Graph + Selected Wallet Detail */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(290px,0.95fr)]">
            <FundingGraphCanvas
              nodes={filteredNodes}
              edges={visibleEdges}
              relatedByAddress={relatedByAddress}
              selectedAddress={selectedNode?.address ?? null}
              availabilityReason={intel.result.availabilityReason}
              onSelectAddress={intel.setSelectedAddress}
            />

            {/* Selected Wallet Detail */}
            <aside className="rounded-lg border border-border bg-surface p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Wallet size={16} className="text-foreground-muted" />
                  <p className="text-sm font-semibold text-foreground">
                    Wallet Details
                  </p>
                </div>
                {selectedNode && (
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeClass[selectedNode.riskLevel]}`}
                  >
                    {selectedNode.hop === 0
                      ? "0-Hop Target"
                      : selectedNode.hop === 1
                        ? "1-Hop Direct"
                        : "2-Hop Indirect"}
                  </span>
                )}
              </div>

              {selectedNode ? (
                <div className="mt-4 space-y-4">
                  <div>
                    <p className="font-mono text-[10px] text-foreground-muted">
                      ADDRESS
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="break-all font-mono text-xs text-foreground">
                        {selectedNode.address}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopy(selectedNode.address)}
                        className="shrink-0 text-foreground-muted hover:text-foreground"
                        aria-label="Copy wallet address"
                      >
                        {copiedAddr ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded border border-border bg-background p-3">
                      <p className="font-mono text-[10px] text-foreground-muted">
                        RISK SCORE
                      </p>
                      <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                        {selectedNode.riskScore}/100
                      </p>
                    </div>

                    <div className="rounded border border-border bg-background p-3">
                      <p className="font-mono text-[10px] text-foreground-muted">
                        ROLE
                      </p>
                      <p className="mt-1 font-mono text-xs font-medium text-foreground">
                        {selectedRelatedMeta?.role.replace(/_/g, " ") ??
                          (selectedNode.hop === 0 ? "target" : "related")}
                      </p>
                    </div>
                  </div>

                  {selectedRelatedMeta && (
                    <div className="rounded border border-border bg-background-elevated p-3 space-y-1.5 font-mono text-[11px]">
                      <p className="text-foreground-secondary">
                        <span className="text-foreground-muted">Total Funded:</span>{" "}
                        {formatLamportsToSol(
                          String(selectedRelatedMeta.totalAmountLamports),
                        )}{" "}
                        SOL
                      </p>
                      <p className="text-foreground-secondary">
                        <span className="text-foreground-muted">Transfers:</span>{" "}
                        {selectedRelatedMeta.transferCount}
                      </p>
                      <p className="text-foreground-secondary">
                        <span className="text-foreground-muted">Cluster ID:</span>{" "}
                        {selectedRelatedMeta.clusterId ?? "None"}
                      </p>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 font-mono text-[10px] uppercase text-foreground-muted">
                      CONNECTED TRANSFERS ({selectedEdges.length})
                    </p>
                    <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                      {selectedEdges.map((edge) => (
                        <div
                          key={edge.id}
                          className="rounded border border-border bg-background p-2.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-mono">
                            <span className="font-semibold text-foreground">
                              {formatLamportsToSol(String(edge.amount))} SOL
                            </span>
                            <a
                              href={`https://explorer.solana.com/tx/${encodeURIComponent(edge.signature)}?cluster=${intel.network}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-foreground-muted hover:text-foreground"
                            >
                              {shorten(edge.signature, 4, 4)}
                              <ExternalLink size={10} />
                            </a>
                          </div>
                          <p className="mt-1 font-mono text-[10px] text-foreground-muted">
                            {shorten(edge.source)} &rarr; {shorten(edge.target)}
                          </p>
                        </div>
                      ))}
                      {selectedEdges.length === 0 && (
                        <p className="text-xs text-foreground-muted">
                          No transfer edges recorded for this node.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-foreground-muted">
                  Click any node in the graph to inspect details.
                </p>
              )}
            </aside>
          </section>

          {/* Cluster Details */}
          <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <Layers size={17} className="text-foreground-muted" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Common-Funder Clusters ({filteredClusters.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-foreground-muted">
                    Shared funding sources, recipient counts, and distribution
                    time windows.
                  </p>
                </div>
              </div>

              <span className="font-mono text-xs text-foreground-muted">
                Matched threat labels:{" "}
                {intel.result.clusterSummary.matchedThreatLabelsCount}
              </span>
            </div>

            {filteredClusters.length === 0 ? (
              <div className="py-8 text-center">
                <ShieldCheck size={22} className="mx-auto text-success" />
                <p className="mt-2 text-xs font-medium text-foreground">
                  No common-funder clusters detected
                </p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredClusters.map((cluster) => (
                  <div
                    key={cluster.clusterId}
                    className="rounded-md border border-border bg-background p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {cluster.clusterId}
                      </span>
                      <span className="rounded bg-warning-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-warning">
                        HOP-{cluster.funderHop}{" "}
                        {cluster.funderHop === 1 ? "DIRECT" : "INDIRECT"}
                      </span>
                    </div>

                    <p className="mt-2 break-all font-mono text-[11px] text-foreground-secondary">
                      Funder: {cluster.funderAddress}
                    </p>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded bg-background-elevated p-2.5 font-mono text-[11px]">
                      <div>
                        <p className="text-[9px] text-foreground-muted">
                          RECIPIENTS
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {cluster.fundedWallets.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-[9px] text-foreground-muted">
                          VOLUME
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {formatLamportsToSol(
                            String(cluster.totalAmountLamports),
                          )}{" "}
                          SOL
                        </p>
                      </div>
                      <div>
                        <p className="text-[9px] text-foreground-muted">
                          WINDOW
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {formatWindow(cluster.windowSeconds)}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-5 text-foreground-secondary">
                      {cluster.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Intelligence Findings */}
          <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <ShieldAlert size={17} className="text-foreground-muted" />
                <h2 className="text-sm font-semibold text-foreground">
                  Intelligence Findings ({intel.result.findings.length})
                </h2>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {intel.result.findings.length === 0 ? (
                <p className="py-4 text-center text-xs text-foreground-muted">
                  No intelligence findings returned for this target.
                </p>
              ) : (
                intel.result.findings.map((finding) => (
                  <div
                    key={finding.id}
                    className="rounded-md border border-border bg-background p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {finding.type.replace(/_/g, " ").toUpperCase()}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-foreground-muted">
                          {finding.confidence}% confidence
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${riskBadgeClass[finding.severity]}`}
                        >
                          {finding.severity}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-foreground-secondary">
                      {finding.description}
                    </p>
                    <p className="mt-2 font-mono text-[10px] text-foreground-muted">
                      Source: {finding.source}
                      {finding.signature
                        ? ` · Sig: ${shorten(finding.signature)}`
                        : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
