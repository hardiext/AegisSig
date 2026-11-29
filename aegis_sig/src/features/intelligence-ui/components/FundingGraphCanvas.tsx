"use client";

import { useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Network, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import type { GraphEdge, GraphNode, RiskLevel } from "@/types/common.types";
import type { RelatedWalletSummary } from "@/types/api.types";
import { formatLamportsToSol } from "@/features/scanner/services/vault-execution.service";

interface FundingGraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  relatedByAddress: Map<string, RelatedWalletSummary>;
  selectedAddress: string | null;
  availabilityReason?: string;
  onSelectAddress: (address: string) => void;
}

interface PositionedNode extends GraphNode {
  x: number;
  y: number;
  angle: number;
  radius: number;
}

const VIEW_WIDTH = 860;
const VIEW_HEIGHT = 500;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = VIEW_HEIGHT / 2;

const riskColorMap: Record<RiskLevel, string> = {
  critical: "#dc2626",
  high: "#d97706",
  medium: "#2563eb",
  low: "#16a34a",
};

function shorten(value: string, head = 4, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

/**
 * Compact formatting for graph edge pills (e.g. "5.92 SOL", "0.0025 SOL").
 */
export function formatCompactSol(lamports: number | string): string {
  const num = typeof lamports === "number" ? lamports : Number(lamports);
  if (!Number.isFinite(num) || num <= 0) return "0";
  const sol = num / 1_000_000_000;
  if (sol >= 100) return sol.toFixed(1).replace(/\.0+$/, "");
  if (sol >= 0.01) return sol.toFixed(2).replace(/\.?0+$/, "");
  if (sol >= 0.0001) return sol.toFixed(4).replace(/\.?0+$/, "");
  return "<0.0001";
}

/**
 * Full-precision SOL formatter for hover cards & detail views.
 */
export function formatExactSol(lamports: number | string): string {
  const num = typeof lamports === "number" ? lamports : Number(lamports);
  if (!Number.isFinite(num) || num < 0) return "0";
  const intLamports = Math.round(num);
  return formatLamportsToSol(String(intLamports));
}

function layoutGraphNodes(
  nodes: GraphNode[],
  edges: GraphEdge[],
): PositionedNode[] {
  const hop0 = nodes.filter((n) => n.hop === 0);
  const hop1 = nodes.filter((n) => n.hop === 1);
  const hop2 = nodes.filter((n) => n.hop === 2);

  const positioned: PositionedNode[] = [];
  const hop1AngleByAddr = new Map<string, number>();

  hop0.forEach((node) => {
    positioned.push({
      ...node,
      x: CENTER_X,
      y: CENTER_Y,
      angle: Math.PI / 2,
      radius: 23,
    });
  });

  const rx1 = hop1.length > 5 ? 148 : 132;
  const ry1 = hop1.length > 5 ? 118 : 106;

  hop1.forEach((node, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(1, hop1.length) - Math.PI / 2;
    hop1AngleByAddr.set(node.address, angle);
    positioned.push({
      ...node,
      x: CENTER_X + Math.cos(angle) * rx1,
      y: CENTER_Y + Math.sin(angle) * ry1,
      angle,
      radius: 16,
    });
  });

  // Sort Hop-2 nodes by their connected Hop-1 parent angle to reduce line crossings
  const hop2ParentAngle = new Map<string, number>();
  for (const edge of edges) {
    if (hop1AngleByAddr.has(edge.source) && !hop2ParentAngle.has(edge.target)) {
      hop2ParentAngle.set(edge.target, hop1AngleByAddr.get(edge.source)!);
    } else if (
      hop1AngleByAddr.has(edge.target) &&
      !hop2ParentAngle.has(edge.source)
    ) {
      hop2ParentAngle.set(edge.source, hop1AngleByAddr.get(edge.target)!);
    }
  }

  const sortedHop2 = [...hop2].sort((a, b) => {
    const angA = hop2ParentAngle.get(a.address) ?? 99;
    const angB = hop2ParentAngle.get(b.address) ?? 99;
    if (angA !== angB) return angA - angB;
    return a.address.localeCompare(b.address);
  });

  const rx2 = Math.min(355, 255 + Math.max(0, sortedHop2.length - 6) * 7);
  const ry2 = Math.min(205, 168 + Math.max(0, sortedHop2.length - 6) * 3);

  sortedHop2.forEach((node, idx) => {
    const angle =
      (2 * Math.PI * idx) / Math.max(1, sortedHop2.length) -
      Math.PI / 2 +
      0.16;
    positioned.push({
      ...node,
      x: CENTER_X + Math.cos(angle) * rx2,
      y: CENTER_Y + Math.sin(angle) * ry2,
      angle,
      radius: 12.5,
    });
  });

  return positioned;
}

export function FundingGraphCanvas({
  nodes,
  edges,
  relatedByAddress,
  selectedAddress,
  availabilityReason,
  onSelectAddress,
}: FundingGraphCanvasProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [showAllAmounts, setShowAllAmounts] = useState(false);

  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const positionedNodes = useMemo(
    () => layoutGraphNodes(nodes, edges),
    [edges, nodes],
  );

  const nodeByAddress = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const node of positionedNodes) {
      map.set(node.address, node);
    }
    return map;
  }, [positionedNodes]);

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (edge) =>
          nodeByAddress.has(edge.source) && nodeByAddress.has(edge.target),
      ),
    [edges, nodeByAddress],
  );

  const edgeStatsByAddress = useMemo(() => {
    const stats = new Map<
      string,
      { incoming: number; outgoing: number; totalLamports: number }
    >();
    for (const edge of visibleEdges) {
      const amt = Number(edge.amount) || 0;
      const srcStat = stats.get(edge.source) ?? {
        incoming: 0,
        outgoing: 0,
        totalLamports: 0,
      };
      srcStat.outgoing += 1;
      srcStat.totalLamports += amt;
      stats.set(edge.source, srcStat);

      const dstStat = stats.get(edge.target) ?? {
        incoming: 0,
        outgoing: 0,
        totalLamports: 0,
      };
      dstStat.incoming += 1;
      dstStat.totalLamports += amt;
      stats.set(edge.target, dstStat);
    }
    return stats;
  }, [visibleEdges]);

  // Parallel edge indexing so overlapping paths curve smoothly apart
  const edgeGeometry = useMemo(() => {
    const pairCounts = new Map<string, number>();
    const pairSeen = new Map<string, number>();

    for (const edge of visibleEdges) {
      const key =
        edge.source < edge.target
          ? `${edge.source}::${edge.target}`
          : `${edge.target}::${edge.source}`;
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }

    return visibleEdges.map((edge) => {
      const src = nodeByAddress.get(edge.source)!;
      const dst = nodeByAddress.get(edge.target)!;
      const key =
        edge.source < edge.target
          ? `${edge.source}::${edge.target}`
          : `${edge.target}::${edge.source}`;
      const totalForPair = pairCounts.get(key) ?? 1;
      const indexInPair = pairSeen.get(key) ?? 0;
      pairSeen.set(key, indexInPair + 1);

      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;

      // Trim start/end to stop crisply outside node circles for clean arrowheads
      const startX = src.x + ux * (src.radius + 2);
      const startY = src.y + uy * (src.radius + 2);
      const endX = dst.x - ux * (dst.radius + 5);
      const endY = dst.y - uy * (dst.radius + 5);

      const isSybilEdge = edge.id.startsWith("sybil:");
      let curveOffset = 0;
      if (totalForPair > 1) {
        const centeredIdx = indexInPair - (totalForPair - 1) / 2;
        curveOffset = centeredIdx * 24;
      } else if (isSybilEdge) {
        curveOffset = 10;
      }

      const nx = -uy;
      const ny = ux;
      const ctrlX = (startX + endX) / 2 + nx * curveOffset;
      const ctrlY = (startY + endY) / 2 + ny * curveOffset;

      const labelX = 0.25 * startX + 0.5 * ctrlX + 0.25 * endX;
      const labelY = 0.25 * startY + 0.5 * ctrlY + 0.25 * endY;

      const pathD =
        curveOffset === 0
          ? `M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${endX.toFixed(1)} ${endY.toFixed(1)}`
          : `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`;

      return {
        edge,
        src,
        dst,
        isSybilEdge,
        isHop2Edge: src.hop === 2 || dst.hop === 2,
        pathD,
        labelX,
        labelY,
      };
    });
  }, [nodeByAddress, visibleEdges]);

  const activeNodeConnections = useMemo(() => {
    const connectedNodes = new Set<string>();
    const connectedEdges = new Set<string>();

    if (hoveredNodeId) {
      connectedNodes.add(hoveredNodeId);
      for (const edge of visibleEdges) {
        if (edge.source === hoveredNodeId || edge.target === hoveredNodeId) {
          connectedEdges.add(edge.id);
          connectedNodes.add(edge.source);
          connectedNodes.add(edge.target);
        }
      }
    } else if (hoveredEdgeId) {
      connectedEdges.add(hoveredEdgeId);
      const targetEdge = visibleEdges.find((e) => e.id === hoveredEdgeId);
      if (targetEdge) {
        connectedNodes.add(targetEdge.source);
        connectedNodes.add(targetEdge.target);
      }
    }

    return {
      hasHover: Boolean(hoveredNodeId || hoveredEdgeId),
      connectedNodes,
      connectedEdges,
    };
  }, [hoveredEdgeId, hoveredNodeId, visibleEdges]);

  const hoveredNode = useMemo(
    () =>
      hoveredNodeId ? nodeByAddress.get(hoveredNodeId) ?? null : null,
    [hoveredNodeId, nodeByAddress],
  );

  const hoveredEdge = useMemo(
    () =>
      hoveredEdgeId
        ? visibleEdges.find((e) => e.id === hoveredEdgeId) ?? null
        : null,
    [hoveredEdgeId, visibleEdges],
  );

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel: React.WheelEventHandler<SVGSVGElement> = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setZoom((prev) =>
      Math.min(2, Math.max(0.6, Number((prev + delta).toFixed(2)))),
    );
  };

  const handlePointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const start = panStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    if (Math.hypot(dx, dy) > 3) {
      start.moved = true;
    }
    setPan({
      x: start.originX + dx / zoom,
      y: start.originY + dy / zoom,
    });
  };

  const handlePointerUp = () => {
    setIsPanning(false);
    window.setTimeout(() => {
      panStartRef.current = null;
    }, 0);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface p-4">
      {/* Header & Legend */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs font-semibold text-foreground">
            2-Hop Funding Relationship Graph
          </p>
          <button
            type="button"
            onClick={() => setShowAllAmounts((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] font-medium transition-colors ${
              showAllAmounts
                ? "border-[#191D19] bg-[#D2F36B] text-[#191D19]"
                : "border-[#D8D6CE] bg-[#FFFFFF] text-[#191D19] hover:border-[#191D19]"
            }`}
          >
            {showAllAmounts ? <Eye size={11} /> : <EyeOff size={11} />}
            {showAllAmounts ? "Showing All Amounts" : "Show All Amounts"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] text-foreground-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#191D19]" />
            Hop-1 Direct
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t border-dashed border-[#64748b]" />
            Hop-2 Indirect
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#d97706]" />
            Sybil Dispersion
          </span>
        </div>
      </div>

      {positionedNodes.length <= 1 && visibleEdges.length === 0 ? (
        <div className="py-16 text-center">
          <Network size={24} className="mx-auto text-foreground-muted" />
          <p className="mt-3 text-xs font-medium text-foreground">
            No matching funding edges for current filters
          </p>
          <p className="mt-1 text-[11px] text-foreground-muted">
            {availabilityReason ||
              "Adjust Hop, Risk, or Cluster filters to view connected wallets."}
          </p>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-md border border-border bg-[#F4F3ED]">
          {/* Floating Forensic Hover Card */}
          {(hoveredNode || hoveredEdge) && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[270px] rounded border border-[#191D19] bg-[#FFFFFF] p-3 text-[#191D19]">
              {hoveredNode ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-[#191D19] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#F4F3ED]">
                      {hoveredNode.hop === 0
                        ? "0-HOP TARGET"
                        : hoveredNode.hop === 1
                          ? "HOP-1 FUNDER"
                          : "HOP-2 PEER"}
                    </span>
                    <span className="font-mono text-[10px] font-semibold">
                      Risk {hoveredNode.riskScore}/100
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[11px] font-semibold">
                    {shorten(hoveredNode.address, 8, 8)}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 border-t border-[#E5E3DA] pt-1.5 font-mono text-[10px] text-[#4A4E4A]">
                    <span>
                      Transfers:{" "}
                      {relatedByAddress.get(hoveredNode.address)?.transferCount ??
                        (edgeStatsByAddress.get(hoveredNode.address)?.incoming ??
                          0) +
                          (edgeStatsByAddress.get(hoveredNode.address)
                            ?.outgoing ?? 0)}
                    </span>
                    <span className="text-right font-semibold text-[#191D19]">
                      {formatExactSol(
                        relatedByAddress.get(hoveredNode.address)
                          ?.totalAmountLamports ??
                          edgeStatsByAddress.get(hoveredNode.address)
                            ?.totalLamports ??
                          0,
                      )}{" "}
                      SOL
                    </span>
                  </div>
                </>
              ) : hoveredEdge ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded border border-[#191D19] bg-[#F4F3ED] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#191D19]">
                      {hoveredEdge.id.startsWith("sybil:")
                        ? "SYBIL DISPERSION"
                        : nodeByAddress.get(hoveredEdge.source)?.hop === 2 ||
                            nodeByAddress.get(hoveredEdge.target)?.hop === 2
                          ? "HOP-2 INDIRECT"
                          : "HOP-1 DIRECT"}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[#191D19]">
                      {formatExactSol(hoveredEdge.amount)} SOL
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[10px] text-[#4A4E4A]">
                    {shorten(hoveredEdge.source, 6, 5)} &rarr;{" "}
                    {shorten(hoveredEdge.target, 6, 5)}
                  </p>
                </>
              ) : null}
            </div>
          )}

          {/* SVG Graph */}
          <svg
            viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              handlePointerUp();
              setHoveredNodeId(null);
              setHoveredEdgeId(null);
            }}
            className={`h-[440px] w-full select-none ${
              isPanning ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            <defs>
              <marker
                id="arrow-hop1"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#475569" />
              </marker>
              <marker
                id="arrow-hop2"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#94a3b8" />
              </marker>
              <marker
                id="arrow-sybil"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#d97706" />
              </marker>
              <marker
                id="arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#191D19" />
              </marker>
            </defs>

            <g
              transform={`translate(${CENTER_X}, ${CENTER_Y}) scale(${zoom}) translate(${-CENTER_X + pan.x}, ${-CENTER_Y + pan.y})`}
            >
              {/* Concentric Hop Rings */}
              <circle
                cx={CENTER_X}
                cy={CENTER_Y}
                r={120}
                fill="none"
                stroke="#191D19"
                strokeOpacity={0.09}
                strokeDasharray="4 4"
              />
              <circle
                cx={CENTER_X}
                cy={CENTER_Y}
                r={225}
                fill="none"
                stroke="#191D19"
                strokeOpacity={0.07}
                strokeDasharray="4 4"
              />

              {/* Edges */}
              {edgeGeometry.map(
                ({
                  edge,
                  isSybilEdge,
                  isHop2Edge,
                  pathD,
                  labelX,
                  labelY,
                }) => {
                  const isEdgeHighlighted =
                    activeNodeConnections.connectedEdges.has(edge.id);
                  const isSelectedIncident =
                    Boolean(selectedAddress) &&
                    (edge.source === selectedAddress ||
                      edge.target === selectedAddress);

                  const dimmed =
                    activeNodeConnections.hasHover && !isEdgeHighlighted;

                  const strokeColor = isEdgeHighlighted
                    ? isSybilEdge
                      ? "#b45309"
                      : "#191D19"
                    : isSybilEdge
                      ? "#d97706"
                      : isHop2Edge
                        ? "#94a3b8"
                        : "#475569";

                  const markerId = isEdgeHighlighted
                    ? isSybilEdge
                      ? "url(#arrow-sybil)"
                      : "url(#arrow-active)"
                    : isSybilEdge
                      ? "url(#arrow-sybil)"
                      : isHop2Edge
                        ? "url(#arrow-hop2)"
                        : "url(#arrow-hop1)";

                  const showPill = isSybilEdge
                    ? showAllAmounts || isEdgeHighlighted || isSelectedIncident
                    : !dimmed;

                  const pillText = `${formatCompactSol(edge.amount)} SOL`;
                  const pillWidth = Math.max(46, pillText.length * 5.8 + 12);

                  return (
                    <g
                      key={edge.id}
                      style={{
                        opacity: dimmed ? 0.18 : 1,
                        transition: "opacity 160ms ease",
                      }}
                      onMouseEnter={() => setHoveredEdgeId(edge.id)}
                      onMouseLeave={() =>
                        setHoveredEdgeId((prev) =>
                          prev === edge.id ? null : prev,
                        )
                      }
                      className="cursor-pointer"
                    >
                      {/* Invisible wider hit path for smooth edge hovering */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={12}
                      />

                      <path
                        d={pathD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={
                          isEdgeHighlighted
                            ? 2.4
                            : isSybilEdge
                              ? 1.6
                              : isHop2Edge
                                ? 1.4
                                : 1.9
                        }
                        strokeDasharray={
                          isSybilEdge || isHop2Edge ? "5 4" : undefined
                        }
                        markerEnd={markerId}
                      />

                      {showPill && (
                        <g
                          transform={`translate(${labelX.toFixed(1)}, ${labelY.toFixed(1)})`}
                        >
                          <rect
                            x={-pillWidth / 2}
                            y={-9}
                            width={pillWidth}
                            height={18}
                            rx={4}
                            fill="#FFFFFF"
                            stroke={
                              isEdgeHighlighted ? "#191D19" : "#D8D6CE"
                            }
                            strokeWidth={1}
                          />
                          <text
                            x={0}
                            y={3}
                            textAnchor="middle"
                            fill="#191D19"
                            className="font-mono text-[9px] font-medium"
                          >
                            {pillText}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                },
              )}

              {/* Nodes */}
              {positionedNodes.map((node) => {
                const isSelected = selectedAddress === node.address;
                const isHovered = hoveredNodeId === node.address;
                const isConnected =
                  activeNodeConnections.connectedNodes.has(node.address);
                const dimmed =
                  activeNodeConnections.hasHover && !isConnected;

                const color =
                  node.hop === 0 ? "#85A530" : riskColorMap[node.riskLevel];
                const fillBg =
                  node.hop === 0 ? "#D2F36B" : "#FFFFFF";

                const cos = Math.cos(node.angle);
                const sin = Math.sin(node.angle);
                const labelX =
                  node.hop === 0
                    ? node.x
                    : node.x + cos * (node.radius + 10);
                const labelY =
                  node.hop === 0
                    ? node.y + node.radius + 16
                    : node.y + sin * (node.radius + 14) + (sin >= 0 ? 4 : -1);
                const textAnchor =
                  node.hop === 0
                    ? "middle"
                    : cos > 0.32
                      ? "start"
                      : cos < -0.32
                        ? "end"
                        : "middle";

                return (
                  <g
                    key={node.id}
                    style={{
                      opacity: dimmed ? 0.18 : 1,
                      transition: "opacity 160ms ease",
                    }}
                    onMouseEnter={() => setHoveredNodeId(node.address)}
                    onMouseLeave={() =>
                      setHoveredNodeId((prev) =>
                        prev === node.address ? null : prev,
                      )
                    }
                    onClick={() => {
                      if (panStartRef.current?.moved) return;
                      onSelectAddress(node.address);
                    }}
                    className="cursor-pointer"
                  >
                    {(isSelected || isHovered) && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 5}
                        fill="none"
                        stroke="#191D19"
                        strokeWidth={1.5}
                        strokeDasharray={isSelected ? undefined : "3 2"}
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius}
                      fill={fillBg}
                      stroke={color}
                      strokeWidth={node.hop === 0 ? 2.5 : 2}
                    />
                    <text
                      x={node.x}
                      y={node.y + 3}
                      textAnchor="middle"
                      fill="#191D19"
                      className="font-mono text-[9px] font-bold"
                    >
                      {node.hop === 0 ? "TARGET" : `H${node.hop}`}
                    </text>
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor={textAnchor}
                      fill="#191D19"
                      stroke="#F4F3ED"
                      strokeWidth={3.5}
                      paintOrder="stroke"
                      className="font-mono text-[9px] font-medium"
                    >
                      {shorten(node.address, 4, 4)}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Compact Zoom / Pan Controls (bottom-right) */}
          <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded border border-[#D8D6CE] bg-[#FFFFFF] p-1">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() =>
                setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))
              }
              className="flex h-7 w-7 items-center justify-center rounded text-[#191D19] transition-colors hover:bg-[#F4F3ED]"
            >
              <ZoomOut size={13} />
            </button>
            <span className="min-w-[40px] text-center font-mono text-[10px] font-semibold text-[#191D19]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() =>
                setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))
              }
              className="flex h-7 w-7 items-center justify-center rounded text-[#191D19] transition-colors hover:bg-[#F4F3ED]"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              aria-label="Reset graph view"
              onClick={handleResetView}
              className="flex h-7 items-center gap-1 rounded border-l border-[#E5E3DA] px-2 font-mono text-[10px] font-medium text-[#191D19] transition-colors hover:bg-[#F4F3ED]"
            >
              <RotateCcw size={11} />
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
