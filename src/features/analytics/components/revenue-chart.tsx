"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Loader2 } from "lucide-react";
import { formatPaise } from "@/lib/currency";

export interface RevenueChartPoint {
  key: string;
  label: string;
  fullLabel: string;
  revenuePaise: number;
  count: number;
  countUnitLabel?: string;
}

interface RevenueChartProps {
  mode: "hourly" | "daily";
  points: RevenueChartPoint[];
  isLoading: boolean;
}

const CHART_HEIGHT = 236;
const PAD_TOP = 16;
const PAD_RIGHT = 14;
const PAD_BOTTOM = 28;
const PAD_LEFT = 54;

function computeNiceScale(maxValuePaise: number): { yMax: number; ticks: number[] } {
  if (maxValuePaise <= 0) {
    return { yMax: 100000, ticks: [0, 50000, 100000] };
  }
  const targetMax = maxValuePaise * 1.12;
  const tickCount = 3;
  const roughStep = targetMax / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const residual = roughStep / magnitude;

  let niceStepFactor = 1;
  if (residual > 5) niceStepFactor = 10;
  else if (residual > 2.5) niceStepFactor = 5;
  else if (residual > 2) niceStepFactor = 2.5;
  else if (residual > 1) niceStepFactor = 2;

  const step = Math.max(100, Math.round(niceStepFactor * magnitude));
  const yMax = step * tickCount;
  const ticks = [0, step, step * 2, step * 3];
  return { yMax, ticks };
}

function formatYAxisLabel(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (rupees === 0) return "₹0";
  if (rupees >= 100000) {
    const lakhs = rupees / 100000;
    return `₹${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  if (rupees >= 1000) {
    const k = rupees / 1000;
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `₹${rupees}`;
}

/** Monotone cubic interpolation path so revenue lines curve smoothly without overshoot. */
function buildMonotonePath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  if (coords.length === 2) {
    return `M ${coords[0].x} ${coords[0].y} L ${coords[1].x} ${coords[1].y}`;
  }

  const n = coords.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const deltaX = coords[i + 1].x - coords[i].x || 1;
    const deltaY = coords[i + 1].y - coords[i].y;
    dx.push(deltaX);
    dy.push(deltaY);
    slopes.push(deltaY / deltaX);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  // Clamp tangents to prevent non-monotonic overshoot (Fritsch-Carlson)
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const sq = a * a + b * b;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        tangents[i] = tau * a * slopes[i];
        tangents[i + 1] = tau * b * slopes[i];
      }
    }
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const segment = dx[i] / 3;
    const cp1x = coords[i].x + segment;
    const cp1y = coords[i].y + tangents[i] * segment;
    const cp2x = coords[i + 1].x - segment;
    const cp2y = coords[i + 1].y - tangents[i + 1] * segment;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${coords[i + 1].x.toFixed(1)} ${coords[i + 1].y.toFixed(1)}`;
  }
  return d;
}

export function RevenueChart({ mode, points, isLoading }: RevenueChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(640);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setWidth(next);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const totalRevenuePaise = useMemo(
    () => points.reduce((sum, p) => sum + p.revenuePaise, 0),
    [points]
  );

  const plotWidth = Math.max(120, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const { yMax, ticks } = useMemo(() => {
    const maxVal = Math.max(...points.map((p) => p.revenuePaise), 0);
    return computeNiceScale(maxVal);
  }, [points]);

  const peakIndex = useMemo(() => {
    let bestIdx = -1;
    let bestVal = 0;
    for (let i = 0; i < points.length; i++) {
      if (points[i].revenuePaise > bestVal) {
        bestVal = points[i].revenuePaise;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [points]);

  const coords = useMemo(() => {
    const count = points.length;
    if (count === 0) return [];
    return points.map((p, idx) => {
      const x =
        mode === "hourly"
          ? PAD_LEFT + ((idx + 0.5) / count) * plotWidth
          : count === 1
          ? PAD_LEFT + plotWidth / 2
          : PAD_LEFT + (idx / (count - 1)) * plotWidth;
      const clampedRatio = Math.min(1, Math.max(0, p.revenuePaise / yMax));
      const y = PAD_TOP + plotHeight - clampedRatio * plotHeight;
      return { x, y };
    });
  }, [points, mode, plotWidth, plotHeight, yMax]);

  const linePath = useMemo(() => {
    if (mode !== "daily") return "";
    return buildMonotonePath(coords);
  }, [mode, coords]);

  const areaPath = useMemo(() => {
    if (mode !== "daily" || coords.length === 0 || !linePath) return "";
    const baselineY = PAD_TOP + plotHeight;
    return `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`;
  }, [mode, coords, linePath, plotHeight]);

  // Choose readable X-axis tick indices without crowding
  const xTickIndices = useMemo(() => {
    const count = points.length;
    if (count === 0) return [];
    if (mode === "hourly") {
      const step = count > 10 ? 2 : 1;
      const list: number[] = [];
      for (let i = 0; i < count; i += step) {
        list.push(i);
      }
      return list;
    }
    if (count <= 8) {
      return points.map((_, i) => i);
    }
    const desiredTicks = 6;
    const step = Math.ceil((count - 1) / (desiredTicks - 1));
    const indices = new Set<number>([0]);
    for (let i = step; i < count - 1; i += step) {
      if (count - 1 - i >= Math.ceil(step * 0.55)) {
        indices.add(i);
      }
    }
    indices.add(count - 1);
    return Array.from(indices).sort((a, b) => a - b);
  }, [points, mode]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = i;
      }
    }
    setHoverIndex(nearest);
  };

  if (isLoading && points.length === 0) {
    return (
      <div
        ref={containerRef}
        style={{ height: CHART_HEIGHT }}
        className="w-full flex items-center justify-center text-xs text-[#716B63] gap-2"
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#76513B]" />
        <span>Loading sales data…</span>
      </div>
    );
  }

  if (points.length === 0 || totalRevenuePaise === 0) {
    return (
      <div
        ref={containerRef}
        style={{ height: CHART_HEIGHT }}
        className="w-full flex flex-col items-center justify-center text-center px-4"
      >
        <p className="text-xs font-medium text-[#29241F]">
          No sales recorded in this period
        </p>
        <p className="text-[11px] text-[#716B63] mt-1">
          Completed payments for the selected window will appear here.
        </p>
      </div>
    );
  }

  const slotWidth = plotWidth / Math.max(1, points.length);
  const barWidth = Math.max(10, Math.min(34, slotWidth * 0.56));
  const baselineY = PAD_TOP + plotHeight;
  const activePoint = hoverIndex !== null ? points[hoverIndex] : null;
  const activeCoord = hoverIndex !== null ? coords[hoverIndex] : null;

  return (
    <div
      ref={containerRef}
      className={`relative w-full select-none transition-opacity duration-200 motion-reduce:transition-none ${
        isLoading ? "opacity-60" : "opacity-100"
      }`}
      style={{ height: CHART_HEIGHT }}
    >
      <svg
        width={width}
        height={CHART_HEIGHT}
        className="block overflow-visible"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIndex(null)}
        role="img"
        aria-label={mode === "hourly" ? "Hourly revenue bar chart" : "Daily revenue line chart"}
      >
        <defs>
          <linearGradient id="kova-revenue-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#76513B" stopOpacity="0.11" />
            <stop offset="100%" stopColor="#76513B" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines & Y-Axis Labels */}
        {ticks.map((tick) => {
          const y = PAD_TOP + plotHeight - (tick / yMax) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={width - PAD_RIGHT}
                y2={y}
                stroke={tick === 0 ? "#E8E2D9" : "#F2EEE9"}
                strokeWidth={1}
              />
              <text
                x={PAD_LEFT - 10}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#716B63] text-[10px] font-sans tabular-nums"
              >
                {formatYAxisLabel(tick)}
              </text>
            </g>
          );
        })}

        {/* Hourly Bar Chart */}
        {mode === "hourly" &&
          points.map((p, idx) => {
            const c = coords[idx];
            const barHeight = Math.max(p.revenuePaise > 0 ? 3 : 0, baselineY - c.y);
            const isHovered = hoverIndex === idx;
            const isPeak = idx === peakIndex && hoverIndex === null;
            return (
              <rect
                key={p.key}
                x={c.x - barWidth / 2}
                y={baselineY - barHeight}
                width={barWidth}
                height={barHeight}
                rx={4}
                fill={isHovered || isPeak ? "#76513B" : "#D6CCC0"}
                className="transition-colors duration-150"
              />
            );
          })}

        {/* Daily Smooth Line Chart */}
        {mode === "daily" && (
          <>
            {areaPath && <path d={areaPath} fill="url(#kova-revenue-area)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#76513B"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </>
        )}

        {/* Active Hover Guide & Marker */}
        {activeCoord && (
          <g className="pointer-events-none">
            {mode === "daily" && (
              <>
                <line
                  x1={activeCoord.x}
                  y1={PAD_TOP}
                  x2={activeCoord.x}
                  y2={baselineY}
                  stroke="#D8D1C7"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r={4.5}
                  fill="#76513B"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              </>
            )}
          </g>
        )}

        {/* X-Axis Tick Labels */}
        {xTickIndices.map((idx) => {
          const p = points[idx];
          const c = coords[idx];
          if (!p || !c) return null;
          const isEdgeLeft = idx === 0 && mode === "daily";
          const isEdgeRight = idx === points.length - 1 && mode === "daily";
          return (
            <text
              key={p.key}
              x={c.x}
              y={CHART_HEIGHT - 6}
              textAnchor={isEdgeLeft ? "start" : isEdgeRight ? "end" : "middle"}
              className="fill-[#716B63] text-[10px] font-sans tabular-nums"
            >
              {p.label}
            </text>
          );
        })}
      </svg>

      {/* Crisp Floating Hover Tooltip */}
      {activePoint && activeCoord && (
        <div
          style={{
            left: Math.min(Math.max(activeCoord.x, 76), Math.max(76, width - 76)),
            top: Math.max(4, activeCoord.y - 54),
          }}
          className="absolute -translate-x-1/2 pointer-events-none z-20 bg-[#29241F] text-white px-2.5 py-1.5 rounded-lg shadow-md border border-[#1B1815] whitespace-nowrap transition-transform duration-75"
        >
          <div className="text-[10px] text-[#D8D1C7] font-medium leading-tight">
            {activePoint.fullLabel}
          </div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-xs font-semibold tabular-nums">
              {formatPaise(activePoint.revenuePaise)}
            </span>
            <span className="text-[10px] text-[#C9B8A8] tabular-nums">
              {activePoint.count} {activePoint.countUnitLabel || (activePoint.count === 1 ? "order" : "orders")}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
