"use client";

import { useMemo, useState } from "react";
import type { DashboardDailyBucket } from "@/features/dashboard-ui/services/dashboard-client.service";

export type ActivityChartMode = "all" | "threats" | "trend";

export interface EnrichedDailyBucket extends DashboardDailyBucket {
  index: number;
  dateKey: string;
  dateDisplay: string;
  cleanScans: number;
  sharePct: number;
}

interface ScanActivityChartProps {
  dailyTrend: DashboardDailyBucket[];
  pinnedDateKey: string | null;
  onTogglePinDay: (day: EnrichedDailyBucket | null) => void;
}

/**
 * Enriches the 7-day trend buckets (oldest -> newest) with UTC date keys and share %.
 */
export function enrichDailyTrend(
  dailyTrend: DashboardDailyBucket[],
): EnrichedDailyBucket[] {
  const total7Day = dailyTrend.reduce((sum, d) => sum + d.totalScans, 0);
  const count = dailyTrend.length;
  const now = new Date();

  return dailyTrend.map((bucket, idx) => {
    const offsetDays = count - 1 - idx;
    const d = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - offsetDays,
      ),
    );
    const dateKey = d.toISOString().slice(0, 10);
    const dateDisplay = d
      .toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
      .toUpperCase();

    return {
      ...bucket,
      index: idx,
      dateKey,
      dateDisplay,
      cleanScans: Math.max(0, bucket.totalScans - bucket.threats),
      sharePct:
        total7Day > 0 ? Math.round((bucket.totalScans / total7Day) * 100) : 0,
    };
  });
}

function getNiceScaleMax(rawMax: number): number {
  if (rawMax <= 0) return 4;
  if (rawMax <= 4) return 4;
  const roughStep = Math.ceil(rawMax / 4);
  const niceStep =
    roughStep <= 1
      ? 1
      : roughStep <= 2
        ? 2
        : roughStep <= 5
          ? 5
          : Math.ceil(roughStep / 5) * 5;
  return niceStep * 2;
}

export function ScanActivityChart({
  dailyTrend,
  pinnedDateKey,
  onTogglePinDay,
}: ScanActivityChartProps) {
  const [mode, setMode] = useState<ActivityChartMode>("all");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const enriched = useMemo(() => enrichDailyTrend(dailyTrend), [dailyTrend]);

  const rawScaleMax = useMemo(() => {
    if (enriched.length === 0) return 4;
    if (mode === "threats") {
      return Math.max(1, ...enriched.map((d) => d.threats));
    }
    return Math.max(1, ...enriched.map((d) => d.totalScans));
  }, [enriched, mode]);

  const scaleMax = useMemo(() => {
    const even = Math.max(2, Math.ceil(rawScaleMax / 2) * 2);
    return rawScaleMax <= 2 ? 2 : Math.max(even, getNiceScaleMax(rawScaleMax));
  }, [rawScaleMax]);

  const scaleMid = Math.round(scaleMax / 2);

  const pinnedDay = useMemo(
    () => enriched.find((d) => d.dateKey === pinnedDateKey) ?? null,
    [enriched, pinnedDateKey],
  );

  const activeTelemetryDay = useMemo(() => {
    if (hoveredIndex !== null && enriched[hoveredIndex]) {
      return enriched[hoveredIndex];
    }
    if (pinnedDay) return pinnedDay;
    return enriched[enriched.length - 1] ?? null;
  }, [enriched, hoveredIndex, pinnedDay]);

  const trendCoordinates = useMemo(() => {
    const n = enriched.length;
    if (n === 0) return { points: "", nodes: [] as Array<{ x: number; y: number; day: EnrichedDailyBucket }> };

    const nodes = enriched.map((day, idx) => {
      const x = ((idx + 0.5) / n) * 100;
      const value = mode === "threats" ? day.threats : day.totalScans;
      const ratio = scaleMax > 0 ? Math.min(1, value / scaleMax) : 0;
      const y = 100 - ratio * 100;
      return { x, y, day };
    });

    const points = nodes
      .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
      .join(" ");

    return { points, nodes };
  }, [enriched, mode, scaleMax]);

  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface">
      {/* Header with Live Monospace Telemetry & Compact Segmented Toggle */}
      <div className="flex flex-col justify-between gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            7-Day Scan Activity
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Daily assessments and High/Critical detections
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeTelemetryDay && (
            <span className="rounded border border-border bg-background-elevated px-2.5 py-1 font-mono text-[10px] font-medium tabular-nums tracking-wide text-foreground">
              {activeTelemetryDay.label} &middot; {activeTelemetryDay.totalScans}{" "}
              {activeTelemetryDay.totalScans === 1 ? "SCAN" : "SCANS"} &middot;{" "}
              <span
                className={
                  activeTelemetryDay.threats > 0
                    ? "font-semibold text-[#DC2626]"
                    : "text-foreground-muted"
                }
              >
                {activeTelemetryDay.threats} HIGH/CRIT
              </span>
            </span>
          )}

          {/* Compact 1px-bordered Segmented Toggle */}
          <div
            role="group"
            aria-label="Chart display mode"
            className="inline-flex rounded border border-[#191D19] bg-[#F4F3ED] p-0.5 font-mono text-[10px] font-semibold"
          >
            {(
              [
                { id: "all", label: "ALL" },
                { id: "threats", label: "HIGH/CRIT" },
                { id: "trend", label: "TREND" },
              ] as const
            ).map((option) => {
              const active = mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setMode(option.id)}
                  className={`rounded-[2px] px-2.5 py-1 transition-colors duration-150 ${
                    active
                      ? "bg-[#191D19] text-[#F4F3ED]"
                      : "text-[#191D19] hover:bg-[#FFFFFF]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Chart Plot Area */}
      <div className="p-5">
        {enriched.length === 0 ? (
          <p className="py-12 text-center text-xs text-foreground-muted">
            No trend data available yet.
          </p>
        ) : (
          <div>
            <div className="relative mt-2 flex">
              {/* Y-Axis Scale Labels */}
              <div className="flex h-44 w-8 shrink-0 flex-col justify-between pb-0 pr-2 text-right font-mono text-[10px] tabular-nums text-foreground-muted">
                <span>{scaleMax}</span>
                <span>{scaleMid}</span>
                <span>0</span>
              </div>

              {/* Plot Area + Gridlines + Columns */}
              <div className="relative h-44 flex-1 border-b border-[#191D19]">
                {/* Subtle 1px Dashed Horizontal Reference Lines */}
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                  <div className="border-t border-dashed border-[#E5E3DC]" />
                  <div className="border-t border-dashed border-[#E5E3DC]" />
                  <div className="h-0" />
                </div>

                {/* SVG Trend Polyline Overlay (visible in TREND mode) */}
                {mode === "trend" && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible transition-opacity duration-150"
                  >
                    <polyline
                      fill="none"
                      stroke="#191D19"
                      strokeWidth={1.6}
                      vectorEffect="non-scaling-stroke"
                      points={trendCoordinates.points}
                    />
                  </svg>
                )}

                {/* Trend Mode Circular Nodes */}
                {mode === "trend" && (
                  <div className="pointer-events-none absolute inset-0 z-10">
                    {trendCoordinates.nodes.map(({ x, y, day }) => {
                      const isActive =
                        hoveredIndex === day.index ||
                        pinnedDateKey === day.dateKey;
                      const hasThreats = day.threats > 0;
                      const nodeSize = isActive ? 10 : 8;

                      return (
                        <div
                          key={`node-${day.dateKey}`}
                          style={{
                            left: `${x}%`,
                            top: `${y}%`,
                            width: nodeSize,
                            height: nodeSize,
                            transform: "translate(-50%, -50%)",
                          }}
                          className={`absolute rounded-full border-[1.5px] border-[#191D19] transition-all duration-150 ${
                            hasThreats
                              ? "bg-[#DC2626]"
                              : day.totalScans > 0
                                ? "bg-[#D2F36B]"
                                : "bg-[#FFFFFF]"
                          }`}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Interactive Full-Column Scrubbers */}
                <div className="relative z-20 grid h-full grid-cols-7">
                  {enriched.map((day) => {
                    const isHovered = hoveredIndex === day.index;
                    const isPinned = pinnedDateKey === day.dateKey;
                    const metricValue =
                      mode === "threats" ? day.threats : day.totalScans;
                    const totalPct =
                      scaleMax > 0
                        ? Math.min(100, (metricValue / scaleMax) * 100)
                        : 0;
                    const threatPct =
                      day.totalScans > 0
                        ? (day.threats / day.totalScans) * 100
                        : 0;
                    const cleanPct = Math.max(0, 100 - threatPct);

                    // Anchor tooltip safely inside horizontal card bounds
                    const tooltipAlignClass =
                      day.index <= 1
                        ? "left-0"
                        : day.index >= 5
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2";

                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onMouseEnter={() => setHoveredIndex(day.index)}
                        onMouseLeave={() =>
                          setHoveredIndex((prev) =>
                            prev === day.index ? null : prev,
                          )
                        }
                        onFocus={() => setHoveredIndex(day.index)}
                        onBlur={() =>
                          setHoveredIndex((prev) =>
                            prev === day.index ? null : prev,
                          )
                        }
                        onClick={() =>
                          onTogglePinDay(isPinned ? null : day)
                        }
                        aria-pressed={isPinned}
                        aria-label={`${day.label} ${day.dateDisplay}: ${day.totalScans} assessments, ${day.threats} high or critical`}
                        className={`group relative flex h-full w-full cursor-pointer flex-col items-center justify-end px-1.5 transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-[#191D19] ${
                          isHovered || isPinned
                            ? "bg-[#F4F3ED]/80"
                            : "bg-transparent"
                        }`}
                      >
                        {/* 1px Dashed Vertical Guide on Hover */}
                        {isHovered && (
                          <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-dashed border-[#191D19]/60" />
                        )}

                        {/* Floating Forensic Inspection Popover */}
                        {isHovered && (
                          <div
                            className={`pointer-events-none absolute bottom-full z-30 mb-2 w-44 rounded border border-[#191D19] bg-[#FFFFFF] p-2.5 text-left text-[#191D19] ${tooltipAlignClass}`}
                          >
                            <div className="flex items-center justify-between border-b border-[#E5E3DC] pb-1.5 font-mono text-[10px] font-semibold">
                              <span>
                                {day.label} &middot; {day.dateDisplay}
                              </span>
                              {isPinned && (
                                <span className="rounded bg-[#191D19] px-1 py-0.5 text-[8px] text-[#F4F3ED]">
                                  PINNED
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 space-y-1 font-mono text-[10px] tabular-nums">
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E726E]">
                                  Total Assessments
                                </span>
                                <span className="font-semibold text-[#191D19]">
                                  {day.totalScans}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E726E]">
                                  High / Critical
                                </span>
                                <span
                                  className={`font-semibold ${
                                    day.threats > 0
                                      ? "text-[#DC2626]"
                                      : "text-[#191D19]"
                                  }`}
                                >
                                  {day.threats}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E726E]">
                                  7-Day Share
                                </span>
                                <span className="font-semibold text-[#191D19]">
                                  {day.sharePct}%
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Bar / Hairline Tick */}
                        {mode !== "trend" ? (
                          metricValue === 0 ? (
                            <div
                              className={`relative z-10 h-[2px] w-full max-w-[38px] transition-colors duration-150 ${
                                isHovered || isPinned
                                  ? "bg-[#191D19]"
                                  : "bg-[#D8D6CE]"
                              }`}
                            />
                          ) : mode === "threats" ? (
                            <div
                              style={{ height: `${Math.max(4, totalPct)}%` }}
                              className="relative z-10 w-full max-w-[38px] rounded-t-[3px] border border-b-0 border-[#191D19] bg-[#DC2626] transition-all duration-150"
                            />
                          ) : (
                            <div
                              style={{ height: `${Math.max(4, totalPct)}%` }}
                              className="relative z-10 flex w-full max-w-[38px] flex-col overflow-hidden rounded-t-[3px] border border-b-0 border-[#191D19] transition-all duration-150"
                            >
                              {day.threats > 0 && (
                                <div
                                  style={{ height: `${threatPct}%` }}
                                  className={`w-full bg-[#DC2626] ${
                                    day.cleanScans > 0
                                      ? "border-b border-[#191D19]"
                                      : ""
                                  }`}
                                />
                              )}
                              {day.cleanScans > 0 && (
                                <div
                                  style={{ height: `${cleanPct}%` }}
                                  className="w-full bg-[#D2F36B]"
                                />
                              )}
                            </div>
                          )
                        ) : (
                          // Subtle background reference bar in TREND mode
                          <div
                            style={{
                              height:
                                metricValue === 0
                                  ? "2px"
                                  : `${Math.max(4, totalPct)}%`,
                            }}
                            className={`relative z-10 w-full max-w-[26px] rounded-t-[2px] transition-all duration-150 ${
                              metricValue === 0
                                ? "bg-[#D8D6CE]"
                                : isHovered || isPinned
                                  ? "bg-[#E5E3DC]"
                                  : "bg-[#E5E3DC]/60"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* X-Axis Day Labels (with Pinned Badge) */}
            <div className="mt-2 flex">
              <div className="w-8 shrink-0" />
              <div className="grid flex-1 grid-cols-7">
                {enriched.map((day) => {
                  const isPinned = pinnedDateKey === day.dateKey;
                  const isHovered = hoveredIndex === day.index;

                  return (
                    <div
                      key={`axis-${day.dateKey}`}
                      className="flex flex-col items-center justify-center"
                    >
                      <button
                        type="button"
                        onClick={() => onTogglePinDay(isPinned ? null : day)}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-colors duration-150 ${
                          isPinned
                            ? "bg-[#191D19] font-semibold text-[#F4F3ED]"
                            : isHovered
                              ? "font-semibold text-[#191D19]"
                              : "text-foreground-muted hover:text-foreground"
                        }`}
                      >
                        {day.label}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer Legend & Pin Hint */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 font-mono text-[10px] text-foreground-muted">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#191D19] bg-[#D2F36B]" />
                  Clean / Low-Med
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#191D19] bg-[#DC2626]" />
                  High / Critical
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-[2px] w-3 bg-[#D8D6CE]" />
                  0 Scans
                </span>
              </div>

              <span>Click any day column to filter Recent Activity</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
