"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import Link from "next/link";
import {
  IndianRupee,
  ShoppingBag,
  CreditCard,
  Clock,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Flame,
} from "lucide-react";
import { WorkspaceDropdown } from "@/components/workspace-dropdown";
import {
  RevenueChart,
  RevenueChartPoint,
} from "@/features/analytics/components/revenue-chart";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { formatPaise } from "@/lib/currency";

interface AnalyticsSummary {
  netSalesPaise: number;
  completedPaymentCount: number;
  totalOrders: number;
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  cancellationRatePct: number;
  averageOrderValuePaise: number;
  totalIngredientCostPaise: number;
  estimatedGrossProfitPaise: number;
  estimatedGrossMarginPct: number;
  averagePrepTimeMinutes: number;
}

interface SalesOverviewData {
  period: { from: string; to: string };
  summary: AnalyticsSummary;
  salesByDay: Array<{
    date: string;
    salesPaise?: number;
    netSalesPaise?: number;
    paymentCount?: number;
    orderCount?: number;
  }>;
  bestsellingProducts: Array<{
    productId?: string;
    productName: string;
    quantitySold?: number;
    totalQuantitySold?: number;
    revenuePaise?: number;
    totalRevenuePaise?: number;
    estimatedProfitPaise?: number;
  }>;
}

interface HourlyItem {
  hour: number;
  displayTime: string;
  orderCount: number;
  revenuePaise: number;
  avgOrderValuePaise: number;
}

interface PeakHour {
  hour: number;
  displayTime: string;
  revenuePaise: number;
  orderCount: number;
}

interface TimeAnalyticsData {
  hourlyDistribution: HourlyItem[];
  peakHours: PeakHour[];
  weekdayPerformance: Array<{
    dayOfWeek: string;
    dayIndex: number;
    orderCount: number;
    revenuePaise: number;
    avgOrderValuePaise: number;
  }>;
}

type DateRangeKey = "today" | "7d" | "30d" | "60d";

const DATE_RANGE_OPTIONS: Array<{
  key: DateRangeKey;
  label: string;
  days: string;
}> = [
  { key: "today", label: "Today", days: "1" },
  { key: "7d", label: "7 Days", days: "7" },
  { key: "30d", label: "30 Days", days: "30" },
  { key: "60d", label: "60 Days", days: "60" },
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatHourShort(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  if (normalized === 0) return "12 AM";
  if (normalized === 12) return "12 PM";
  return normalized < 12 ? `${normalized} AM` : `${normalized - 12} PM`;
}

function formatHourWindow(hour: number): string {
  return `${formatHourShort(hour)} – ${formatHourShort(hour + 1)}`;
}

function formatYmdShort(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  if (!m || !d) return ymd;
  return `${SHORT_MONTHS[m - 1]} ${d}`;
}

function formatYmdFull(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = SHORT_WEEKDAYS[date.getUTCDay()];
  return `${weekday}, ${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

function enumerateDateRange(fromYmd: string, toYmd: string): string[] {
  const [fy, fm, fd] = fromYmd.split("-").map(Number);
  const [ty, tm, td] = toYmd.split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return [];

  const startMs = Date.UTC(fy, fm - 1, fd);
  const endMs = Date.UTC(ty, tm - 1, td);
  if (endMs < startMs) return [];

  const dates: string[] = [];
  const cursor = new Date(startMs);
  // Safety cap at 90 days for overview line charts
  while (cursor.getTime() <= endMs && dates.length < 90) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
    const d = String(cursor.getUTCDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${d}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

interface CachedAnalyticsEntry {
  overview: SalesOverviewData;
  timeAnalytics: TimeAnalyticsData;
}

const analyticsCache = new Map<string, CachedAnalyticsEntry>();

export default function DashboardPage() {
  const { ingredients, fetchInventory, currentUser } = useKovaStore();
  const [dateRange, setDateRange] = useState<DateRangeKey>("30d");

  const cacheKeyFor = useCallback(
    (range: DateRangeKey) => `${currentUser?.id || "default"}:${range}`,
    [currentUser?.id]
  );

  const initialCached = currentUser
    ? analyticsCache.get(`${currentUser.id || "default"}:30d`)
    : undefined;

  const [overview, setOverview] = useState<SalesOverviewData | null>(
    () => initialCached?.overview ?? null
  );
  const [timeAnalytics, setTimeAnalytics] = useState<TimeAnalyticsData | null>(
    () => initialCached?.timeAnalytics ?? null
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialCached);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inventoryRequestedRef = useRef(false);

  const fetchLiveAnalytics = useCallback(
    async (range: DateRangeKey) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setErrorMsg(null);

      try {
        const option = DATE_RANGE_OPTIONS.find((o) => o.key === range);
        const days = option?.days ?? "30";

        const [overviewRes, timeRes] = await Promise.all([
          fetch(`/api/analytics/overview?days=${days}`, {
            credentials: "include",
            signal: controller.signal,
          }),
          fetch(`/api/analytics/time?days=${days}`, {
            credentials: "include",
            signal: controller.signal,
          }),
        ]);

        if (controller.signal.aborted) return;

        if (overviewRes.ok && timeRes.ok) {
          const [overviewJson, timeJson] = await Promise.all([
            overviewRes.json(),
            timeRes.json(),
          ]);

          if (controller.signal.aborted) return;

          if (overviewJson.success && overviewJson.data && timeJson.success && timeJson.data) {
            analyticsCache.set(cacheKeyFor(range), {
              overview: overviewJson.data,
              timeAnalytics: timeJson.data,
            });
            setOverview(overviewJson.data);
            setTimeAnalytics(timeJson.data);
          } else {
            if (overviewJson.success && overviewJson.data) {
              setOverview(overviewJson.data);
            }
            if (timeJson.success && timeJson.data) {
              setTimeAnalytics(timeJson.data);
            }
          }
          setIsLoading(false);
          return;
        }

        const err = await overviewRes.json().catch(() => null);
        setErrorMsg(err?.error?.message || "Unable to load analytics data");
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setErrorMsg("Unable to reach the analytics service");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [cacheKeyFor]
  );

  useEffect(() => {
    if (!currentUser) return;
    const timer = setTimeout(() => {
      const cached = analyticsCache.get(cacheKeyFor(dateRange));
      if (cached) {
        setOverview(cached.overview);
        setTimeAnalytics(cached.timeAnalytics);
      }
      void fetchLiveAnalytics(dateRange);
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [currentUser, dateRange, cacheKeyFor, fetchLiveAnalytics]);

  useEffect(() => {
    if (!currentUser || inventoryRequestedRef.current) return;
    inventoryRequestedRef.current = true;
    void fetchInventory();
  }, [currentUser, fetchInventory]);

  const handleRangeChange = (next: DateRangeKey) => {
    if (next === dateRange) return;
    const cached = analyticsCache.get(cacheKeyFor(next));
    if (cached) {
      setOverview(cached.overview);
      setTimeAnalytics(cached.timeAnalytics);
    }
    setDateRange(next);
  };

  // Low stock ingredients sorted by urgency ratio
  const lowStockIngredients = useMemo(
    () =>
      ingredients
        .filter((ing) => ing.currentStock <= ing.reorderThreshold)
        .sort((a, b) => {
          const ratioA = a.reorderThreshold > 0 ? a.currentStock / a.reorderThreshold : 0;
          const ratioB = b.reorderThreshold > 0 ? b.currentStock / b.reorderThreshold : 0;
          return ratioA - ratioB;
        }),
    [ingredients]
  );

  // Chart series: Hourly bars for Today, continuous chronological line for 7/30/60 Days
  const chartMode: "hourly" | "daily" = dateRange === "today" ? "hourly" : "daily";

  const chartPoints: RevenueChartPoint[] = useMemo(() => {
    if (chartMode === "hourly") {
      const hourlyRows = timeAnalytics?.hourlyDistribution || [];
      if (hourlyRows.length === 0) return [];

      const byHour = new Map(hourlyRows.map((h) => [h.hour, h]));
      const activeHours = hourlyRows.map((h) => h.hour);
      const minHour = Math.min(8, ...activeHours);
      const maxHour = Math.max(20, ...activeHours);

      const points: RevenueChartPoint[] = [];
      for (let h = minHour; h <= maxHour; h++) {
        const entry = byHour.get(h);
        const count = entry?.orderCount ?? 0;
        points.push({
          key: `hr-${h}`,
          label: formatHourShort(h),
          fullLabel: formatHourWindow(h),
          revenuePaise: entry?.revenuePaise ?? 0,
          count,
          countUnitLabel: count === 1 ? "order" : "orders",
        });
      }
      return points;
    }

    if (!overview?.period?.from || !overview?.period?.to) return [];

    const byDate = new Map(
      (overview.salesByDay || []).map((d) => [
        d.date,
        {
          revenuePaise: d.salesPaise ?? d.netSalesPaise ?? 0,
          count: d.paymentCount ?? d.orderCount ?? 0,
        },
      ])
    );

    const allDates = enumerateDateRange(overview.period.from, overview.period.to);
    return allDates.map((ymd) => {
      const entry = byDate.get(ymd);
      const count = entry?.count ?? 0;
      return {
        key: ymd,
        label: formatYmdShort(ymd),
        fullLabel: formatYmdFull(ymd),
        revenuePaise: entry?.revenuePaise ?? 0,
        count,
        countUnitLabel: count === 1 ? "payment" : "payments",
      };
    });
  }, [chartMode, overview, timeAnalytics]);

  // Top Products ranked strictly by revenue
  const topProducts = useMemo(() => {
    const items = [...(overview?.bestsellingProducts || [])];
    items.sort(
      (a, b) =>
        (b.totalRevenuePaise ?? b.revenuePaise ?? 0) -
        (a.totalRevenuePaise ?? a.revenuePaise ?? 0)
    );
    return items.slice(0, 5);
  }, [overview]);

  const maxProductRevenue = useMemo(
    () =>
      Math.max(
        ...topProducts.map((p) => p.totalRevenuePaise ?? p.revenuePaise ?? 0),
        1
      ),
    [topProducts]
  );

  const periodSubtitle = useMemo(() => {
    if (dateRange === "today") {
      return overview?.period?.to
        ? `Hourly sales · ${formatYmdFull(overview.period.to)}`
        : "Hourly sales · Today";
    }
    if (overview?.period?.from && overview?.period?.to) {
      return `Daily sales · ${formatYmdShort(overview.period.from)} – ${formatYmdShort(overview.period.to)}`;
    }
    return "Daily sales trend";
  }, [dateRange, overview]);

  const summary = overview?.summary;
  const peakHours = timeAnalytics?.peakHours || [];
  const totalSalesForShare = summary?.netSalesPaise ?? 0;

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0]">
      {/* Refined Overview Header */}
      <header className="px-6 py-4 bg-white border-b border-[#E8E2D9] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
            Overview
          </h1>
          <span
            title="Includes 60 days of simulated café history alongside live orders"
            className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F7F5F0] text-[#716B63] border border-[#E8E2D9]"
          >
            Demo data
          </span>
        </div>

        {/* Date-Range Control, Refresh & Shared Account Dropdown */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="flex items-center gap-1 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]"
            role="tablist"
            aria-label="Date range"
          >
            {DATE_RANGE_OPTIONS.map((opt) => {
              const active = dateRange === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleRangeChange(opt.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${
                    active
                      ? "bg-white text-[#29241F] shadow-xs"
                      : "text-[#716B63] hover:text-[#29241F]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void fetchLiveAnalytics(dateRange)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white border border-[#E8E2D9] text-[#716B63] hover:text-[#29241F] hover:bg-[#FAF9F6] transition-colors disabled:opacity-50 cursor-pointer"
            title="Refresh overview"
            aria-label="Refresh overview"
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoading ? "animate-spin text-[#76513B]" : ""}`}
            />
          </button>

          <WorkspaceDropdown activeWorkspace="dashboard" />
        </div>
      </header>

      {/* Main Content */}
      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#FDF3F2] border border-[#EBCBC9] text-xs text-[#A83834] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Four Primary KPI Cards */}
        <section
          aria-label="Key metrics"
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 transition-opacity duration-200 motion-reduce:transition-none ${
            isLoading && overview ? "opacity-75" : "opacity-100"
          }`}
        >
          {/* 1. Sales */}
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Sales
              </span>
              <IndianRupee className="w-4 h-4 text-[#76513B]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F] tabular-nums">
              {summary ? (
                formatPaise(summary.netSalesPaise)
              ) : (
                <span className="inline-block h-7 w-28 rounded-lg bg-[#F2EEE9] animate-pulse motion-reduce:animate-none align-middle" />
              )}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2 tabular-nums">
              {summary
                ? `${summary.completedPaymentCount.toLocaleString()} settled ${
                    summary.completedPaymentCount === 1 ? "payment" : "payments"
                  }`
                : "Settled payments"}
            </p>
          </div>

          {/* 2. Orders */}
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Orders
              </span>
              <ShoppingBag className="w-4 h-4 text-[#A15D16]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F] tabular-nums">
              {summary ? (
                summary.paidOrdersCount.toLocaleString()
              ) : (
                <span className="inline-block h-7 w-16 rounded-lg bg-[#F2EEE9] animate-pulse motion-reduce:animate-none align-middle" />
              )}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2 tabular-nums">
              {summary
                ? `${summary.totalOrders.toLocaleString()} total placed`
                : "Paid orders"}
            </p>
          </div>

          {/* 3. Average Order Value */}
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Average Order Value
              </span>
              <CreditCard className="w-4 h-4 text-[#76513B]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F] tabular-nums">
              {summary ? (
                formatPaise(summary.averageOrderValuePaise)
              ) : (
                <span className="inline-block h-7 w-20 rounded-lg bg-[#F2EEE9] animate-pulse motion-reduce:animate-none align-middle" />
              )}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2">Per paid order</p>
          </div>

          {/* 4. Avg. Preparation Time */}
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Avg. Preparation Time
              </span>
              <Clock className="w-4 h-4 text-[#326B53]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F] tabular-nums">
              {summary ? (
                summary.averagePrepTimeMinutes > 0 ? (
                  `${summary.averagePrepTimeMinutes} min`
                ) : (
                  "—"
                )
              ) : (
                <span className="inline-block h-7 w-20 rounded-lg bg-[#F2EEE9] animate-pulse motion-reduce:animate-none align-middle" />
              )}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2">
              Prep start to completion
            </p>
          </div>
        </section>

        {/* Primary Analytics Row: Sales Chart + Top Products */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Sales Chart */}
          <section className="lg:col-span-2 bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <div>
                <h2 className="font-serif text-lg text-[#29241F]">
                  {chartMode === "hourly" ? "Hourly Sales" : "Sales Trend"}
                </h2>
                <p className="text-xs text-[#716B63] mt-0.5">{periodSubtitle}</p>
              </div>
            </div>

            <div className="pt-2 border-t border-[#F2EEE9]">
              <RevenueChart
                mode={chartMode}
                points={chartPoints}
                isLoading={isLoading}
              />
            </div>
          </section>

          {/* Top Products */}
          <section className="bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-serif text-lg text-[#29241F]">
                  Top Products
                </h2>
                <span className="text-[11px] font-medium text-[#716B63]">
                  By revenue
                </span>
              </div>

              {isLoading && topProducts.length === 0 ? (
                <div className="space-y-4 py-1 animate-pulse motion-reduce:animate-none">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="space-y-1.5">
                      <div className="flex justify-between">
                        <div className="h-3.5 w-32 rounded bg-[#F2EEE9]" />
                        <div className="h-3.5 w-14 rounded bg-[#F2EEE9]" />
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F2EEE9]" />
                      <div className="h-3 w-20 rounded bg-[#F7F5F0]" />
                    </div>
                  ))}
                </div>
              ) : topProducts.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#716B63]">
                  No products sold in this period.
                </div>
              ) : (
                <div
                  className={`space-y-4 transition-opacity duration-200 motion-reduce:transition-none ${
                    isLoading ? "opacity-60" : "opacity-100"
                  }`}
                >
                  {topProducts.map((p, idx) => {
                    const revenue = p.totalRevenuePaise ?? p.revenuePaise ?? 0;
                    const qty = p.totalQuantitySold ?? p.quantitySold ?? 0;
                    const widthPct = Math.round(
                      (revenue / maxProductRevenue) * 100
                    );
                    const sharePct =
                      totalSalesForShare > 0
                        ? Math.round((revenue / totalSalesForShare) * 100)
                        : null;

                    return (
                      <div
                        key={p.productId || p.productName || idx}
                        className="space-y-1.5"
                      >
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[#29241F] truncate">
                            {idx + 1}. {p.productName}
                          </span>
                          <span className="font-medium tabular-nums text-[#29241F] shrink-0">
                            {formatPaise(revenue)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#F2EEE9] overflow-hidden">
                          <div
                            style={{ width: `${Math.max(6, widthPct)}%` }}
                            className="h-full rounded-full bg-[#76513B] transition-all duration-300 motion-reduce:transition-none"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#716B63] tabular-nums">
                          <span>
                            {qty.toLocaleString()}{" "}
                            {qty === 1 ? "unit sold" : "units sold"}
                          </span>
                          {sharePct !== null && sharePct > 0 && (
                            <span>{sharePct}% of sales</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Secondary Analytics & Inventory Status Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Peak Hours & Margin Summary */}
          <section className="bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-serif text-lg text-[#29241F]">
                    Peak Hours & Margins
                  </h2>
                  <p className="text-xs text-[#716B63] mt-0.5">
                    Busiest service windows and estimated recipe profitability
                  </p>
                </div>
                <Flame className="w-4 h-4 text-[#A15D16] shrink-0" />
              </div>

              {peakHours.length === 0 ? (
                <p className="text-xs text-[#716B63] py-3">
                  No peak windows recorded for the selected period.
                </p>
              ) : (
                <div className="space-y-2">
                  {peakHours.map((peak, idx) => (
                    <div
                      key={peak.hour}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAF9F6] border border-[#F2EEE9] text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-5 h-5 rounded-md bg-white border border-[#E8E2D9] text-[11px] font-semibold text-[#76513B] flex items-center justify-center tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="font-medium text-[#29241F] tabular-nums">
                          {formatHourWindow(peak.hour)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-[#716B63]">
                          {peak.orderCount.toLocaleString()}{" "}
                          {peak.orderCount === 1 ? "order" : "orders"}
                        </span>
                        <span className="font-medium text-[#29241F]">
                          {formatPaise(peak.revenuePaise)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {summary && (
              <div className="mt-4 pt-4 border-t border-[#F2EEE9] grid grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[11px] text-[#716B63] block">
                    Est. Gross Profit
                  </span>
                  <span className="font-medium text-[#29241F] tabular-nums mt-0.5 block">
                    {formatPaise(summary.estimatedGrossProfitPaise)}
                  </span>
                  <span className="text-[11px] text-[#326B53] tabular-nums">
                    {summary.estimatedGrossMarginPct}% margin
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[#716B63] block">
                    Recipe Cost
                  </span>
                  <span className="font-medium text-[#29241F] tabular-nums mt-0.5 block">
                    {formatPaise(summary.totalIngredientCostPaise)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[#716B63] block">
                    Cancelled Orders
                  </span>
                  <span className="font-medium text-[#29241F] tabular-nums mt-0.5 block">
                    {summary.cancelledOrdersCount.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-[#716B63] tabular-nums">
                    {summary.cancellationRatePct}% of placed
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Inventory Status */}
          <section className="bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-serif text-lg text-[#29241F]">
                  Inventory Status
                </h2>
                <Link
                  href="/inventory"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#76513B] hover:text-[#5E3F2D] transition-colors"
                >
                  <span>View inventory</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {ingredients.length === 0 ? (
                <p className="text-xs text-[#716B63] py-4">
                  Checking ingredient stock levels…
                </p>
              ) : lowStockIngredients.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E8E2D9] flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#EEF5F1] text-[#2B614B] border border-[#C9E0D4] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#29241F]">
                      Inventory is looking good
                    </p>
                    <p className="text-xs text-[#716B63] mt-0.5">
                      No ingredients currently below their reorder thresholds.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {lowStockIngredients.map((ing) => {
                    const isOutOfStock = ing.currentStock <= 0;
                    return (
                      <div
                        key={ing.id}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                          isOutOfStock
                            ? "bg-[#FDF3F2] border-[#EBCBC9]"
                            : "bg-[#FEF6EC]/70 border-[#F0D9B5]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 ${
                              isOutOfStock ? "text-[#A83834]" : "text-[#9A5B13]"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#29241F] truncate">
                              {ing.name}
                            </p>
                            <p className="text-[11px] text-[#716B63] tabular-nums">
                              Threshold: {ing.reorderThreshold.toLocaleString()}{" "}
                              {ing.unit}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`text-xs font-semibold tabular-nums block ${
                              isOutOfStock ? "text-[#A83834]" : "text-[#29241F]"
                            }`}
                          >
                            {ing.currentStock.toLocaleString()} {ing.unit}
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              isOutOfStock ? "text-[#A83834]" : "text-[#9A5B13]"
                            }`}
                          >
                            {isOutOfStock ? "Out of stock" : "Low stock"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {ingredients.length > 0 && lowStockIngredients.length > 0 && (
              <div className="mt-4 pt-3 border-t border-[#F2EEE9] flex items-center justify-between text-xs text-[#716B63]">
                <span>
                  {lowStockIngredients.length}{" "}
                  {lowStockIngredients.length === 1
                    ? "ingredient needs restocking"
                    : "ingredients need restocking"}
                </span>
                <Link
                  href="/inventory"
                  className="font-semibold text-[#76513B] hover:underline"
                >
                  Restock now
                </Link>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
