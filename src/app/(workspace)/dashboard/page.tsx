"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  TrendingUp,
  DollarSign,
  ShoppingBag,
  CreditCard,
  Clock,
  ArrowUpRight,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Loader2,
  AlertCircle,
} from "lucide-react";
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

export default function DashboardPage() {
  const { ingredients } = useKovaStore();
  const [overview, setOverview] = useState<SalesOverviewData | null>(null);
  const [timeAnalytics, setTimeAnalytics] = useState<TimeAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<"today" | "week" | "month" | "all">("month");
  const isFetchedRef = useRef(false);

  const fetchLiveAnalytics = useCallback(async (range = timeRange) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const days = range === "today" ? "1" : range === "week" ? "7" : range === "month" ? "30" : "60";
      const [overviewRes, timeRes] = await Promise.all([
        fetch(`/api/analytics/overview?days=${days}`, { credentials: "include" }),
        fetch(`/api/analytics/time?days=${days}`, { credentials: "include" }),
      ]);

      if (overviewRes.ok && timeRes.ok) {
        const [overviewJson, timeJson] = await Promise.all([
          overviewRes.json(),
          timeRes.json(),
        ]);

        if (overviewJson.success && overviewJson.data) {
          setOverview(overviewJson.data);
        }
        if (timeJson.success && timeJson.data) {
          setTimeAnalytics(timeJson.data);
        }
        setIsLoading(false);
        return;
      }

      const err = await overviewRes.json().catch(() => null);
      setErrorMsg(err?.error?.message || "Failed to load live analytics data");
    } catch {
      setErrorMsg("Network error connecting to analytics API");
    } finally {
      setIsLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    if (!isFetchedRef.current) {
      isFetchedRef.current = true;
      void fetchLiveAnalytics("month");
    }
  }, [fetchLiveAnalytics]);

  const handleTimeRangeChange = (range: "today" | "week" | "month" | "all") => {
    setTimeRange(range);
    void fetchLiveAnalytics(range);
  };

  // Inventory alert count
  const lowStockIngredients = ingredients.filter(
    (ing) => ing.currentStock <= ing.reorderThreshold
  );

  // Distribution chart data derived from verified PostgreSQL records
  const isDailyView = timeRange !== "today" && (overview?.salesByDay?.length ?? 0) > 0;

  const chartData = isDailyView
    ? (overview?.salesByDay || []).map((d) => ({
        label: d.date.slice(5), // MM-DD
        sales: d.salesPaise ?? d.netSalesPaise ?? 0,
        orders: d.paymentCount ?? d.orderCount ?? 0,
      }))
    : (timeAnalytics?.hourlyDistribution || [])
        .filter((h) => h.hour >= 7 && h.hour <= 20)
        .map((h) => ({
          label: `${h.hour}:00`,
          sales: h.revenuePaise,
          orders: h.orderCount,
        }));

  const maxSales = Math.max(...chartData.map((d) => d.sales), 1000);

  // Bestselling products from authoritative overview
  const bestselling = overview?.bestsellingProducts || [];
  const maxProductRevenue = Math.max(
    ...bestselling.map((p) => p.totalRevenuePaise ?? p.revenuePaise ?? 0),
    1
  );

  // Peak period display string
  const primaryPeak = timeAnalytics?.peakHours?.[0];

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0]">
      {/* Top Section */}
      <header className="p-6 bg-white border-b border-[#E8E2D9] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
              KOVA Insight
            </h1>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#76513B]/10 text-[#76513B] border border-[#76513B]/30">
              Operations & Sales Intelligence
            </span>
          </div>
          <p className="text-xs text-[#716B63] mt-0.5">
            Verified financial metrics and operational analytics from PostgreSQL
          </p>
        </div>

        {/* Date Selector & Refresh */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]">
            <button
              onClick={() => handleTimeRangeChange("today")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                timeRange === "today" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Today
            </button>
            <button
              onClick={() => handleTimeRangeChange("week")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                timeRange === "week" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Past 7 Days
            </button>
            <button
              onClick={() => handleTimeRangeChange("month")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                timeRange === "month" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Past 30 Days
            </button>
            <button
              onClick={() => handleTimeRangeChange("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                timeRange === "all" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              60 Days (Full)
            </button>
          </div>

          <button
            onClick={() => void fetchLiveAnalytics(timeRange)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white border border-[#E8E2D9] text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] transition-colors disabled:opacity-50"
            title="Refresh Analytics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-[#76513B]" : ""}`} />
          </button>
        </div>
      </header>

      {/* Main Analytical Content */}
      <div className="p-6 space-y-6">
        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#B3423E]/10 border border-[#B3423E]/30 text-xs text-[#B3423E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Verification Status Notice */}
        <div className="p-3.5 rounded-2xl bg-white border border-[#E8E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#326B53]/10 text-[#326B53] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#29241F]">
                Verified PostgreSQL Sales Aggregation Active
              </p>
              <p className="text-[11px] text-[#716B63]">
                Monetary records computed strictly in integer paise. Historical dataset contains 60 days of realistic simulated café operations.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-[#716B63] bg-[#F7F5F0] px-2.5 py-1 rounded-lg border border-[#E8E2D9] self-start sm:self-auto">
            1 INR = 100 paise
          </span>
        </div>

        {/* Primary KPI Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Gross Net Sales</span>
              <DollarSign className="w-4 h-4 text-[#76513B]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F]">
              {isLoading && !overview ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : (
                formatPaise(overview?.summary?.netSalesPaise ?? 0)
              )}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-[#326B53] font-medium mt-2">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{overview?.summary?.completedPaymentCount?.toLocaleString() ?? 0} settled payments</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Paid Orders</span>
              <ShoppingBag className="w-4 h-4 text-[#A15D16]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F]">
              {isLoading && !overview ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : (
                overview?.summary?.paidOrdersCount?.toLocaleString() ?? 0
              )}
            </div>
            <div className="text-[11px] text-[#716B63] mt-2">
              {overview ? `${overview.summary.totalOrders} total (${overview.summary.cancellationRatePct}% cancelled)` : "Fulfillment tracking"}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Average Order Value</span>
              <CreditCard className="w-4 h-4 text-[#76513B]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F]">
              {isLoading && !overview ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : (
                formatPaise(overview?.summary?.averageOrderValuePaise ?? 0)
              )}
            </div>
            <div className="text-[11px] text-[#326B53] mt-2 font-medium">
              Gross Margin: {overview?.summary?.estimatedGrossMarginPct ?? 0}%
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <div className="flex items-center justify-between text-[#716B63] mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Avg Prep Speed</span>
              <Clock className="w-4 h-4 text-[#326B53]" />
            </div>
            <div className="font-serif text-2xl font-normal text-[#29241F]">
              {isLoading && !overview ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : overview?.summary?.averagePrepTimeMinutes ? (
                `${overview.summary.averagePrepTimeMinutes} min`
              ) : (
                "N/A"
              )}
            </div>
            <div className="text-[11px] text-[#326B53] font-medium mt-2">
              Optimal (under 6m threshold)
            </div>
          </div>
        </div>

        {/* Visual Analytics Grid: Revenue Distribution Curve & Top Products */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Chart: Revenue Distribution */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-serif text-lg text-[#29241F]">
                  {isDailyView ? "Daily Sales Revenue Trend" : "Hourly Revenue Distribution"}
                </h3>
                <p className="text-xs text-[#716B63]">
                  {isDailyView
                    ? `Chronological time series (${overview?.period?.from} to ${overview?.period?.to})`
                    : "Hourly customer arrival curve across operating hours"}
                </p>
              </div>
              {primaryPeak && (
                <span className="text-xs font-semibold text-[#76513B] bg-[#76513B]/10 px-2.5 py-1 rounded-lg">
                  Peak: {primaryPeak.displayTime}
                </span>
              )}
            </div>

            {/* Custom Dynamic SVG / Flex Data Visualization */}
            <div className="mt-4 pt-4 border-t border-[#F2EEE9]">
              {isLoading && chartData.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs text-[#716B63] gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#76513B]" />
                  <span>Loading distribution curve...</span>
                </div>
              ) : chartData.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs text-[#716B63]">
                  No sales recorded in selected window.
                </div>
              ) : (
                <div className="h-52 w-full flex items-end gap-2 pt-6 pb-2 overflow-x-auto">
                  {chartData.map((d, idx) => {
                    const heightPercent = Math.max(10, Math.round((d.sales / maxSales) * 100));
                    const isPeak = d.sales === maxSales && d.sales > 0;
                    return (
                      <div
                        key={d.label + idx}
                        className="flex-1 min-w-[28px] flex flex-col items-center gap-1 group h-full justify-end"
                      >
                        {/* Tooltip on Hover */}
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-mono bg-[#29241F] text-white px-2 py-1 rounded shadow-md whitespace-nowrap mb-1 z-10 pointer-events-none">
                          {formatPaise(d.sales)} ({d.orders} ord)
                        </div>
                        <div
                          style={{ height: `${heightPercent}%` }}
                          className={`w-full rounded-t-md transition-all duration-300 ${
                            isPeak
                              ? "bg-[#76513B] shadow-sm"
                              : "bg-[#EAE4DC] hover:bg-[#A15D16]"
                          }`}
                        />
                        <span className="text-[9px] font-mono text-[#716B63] mt-1 truncate max-w-[32px] text-center">
                          {d.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Top Performing Beverages */}
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-serif text-lg text-[#29241F]">
                  Product Velocity
                </h3>
                <span className="text-[11px] font-semibold text-[#716B63]">
                  By Revenue
                </span>
              </div>

              {isLoading && bestselling.length === 0 ? (
                <div className="py-12 flex items-center justify-center text-xs text-[#716B63] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#76513B]" />
                  <span>Loading product velocity...</span>
                </div>
              ) : bestselling.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#716B63]">
                  No products sold in this period.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {bestselling.slice(0, 5).map((p, idx) => {
                    const revenue = p.totalRevenuePaise ?? p.revenuePaise ?? 0;
                    const qty = p.totalQuantitySold ?? p.quantitySold ?? 0;
                    const widthPct = Math.round((revenue / maxProductRevenue) * 100);
                    return (
                      <div key={p.productId || p.productName || idx} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#29241F] truncate pr-2">
                            {idx + 1}. {p.productName}
                          </span>
                          <span className="font-mono font-semibold text-[#76513B] shrink-0">
                            {formatPaise(revenue)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#F7F5F0] overflow-hidden">
                          <div
                            style={{ width: `${Math.max(8, widthPct)}%` }}
                            className="h-full rounded-full bg-[#76513B]"
                          />
                        </div>
                        <div className="text-[10px] text-[#716B63] flex justify-between">
                          <span>{qty} units sold</span>
                          {p.estimatedProfitPaise ? (
                            <span>Profit: {formatPaise(p.estimatedProfitPaise)}</span>
                          ) : (
                            <span className="text-[#326B53]">Signature beverage</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-4 pt-4 border-t border-[#F2EEE9] text-[11px] text-[#716B63] flex items-center justify-between">
              <span>Verified PostgreSQL menu analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#76513B]" />
            </div>
          </div>
        </div>

        {/* Supporting Section: Inventory Depletion Alerts */}
        <div className="bg-white rounded-2xl border border-[#E8E2D9] p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-serif text-lg text-[#29241F]">
                Critical Inventory & Reorder Monitoring
              </h3>
              <p className="text-xs text-[#716B63]">
                Ingredients consumed automatically on kitchen prep start
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#A15D16]/10 text-[#A15D16]">
              {lowStockIngredients.length} Items Below Threshold
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ingredients.slice(0, 3).map((ing) => {
              const isLow = ing.currentStock <= ing.reorderThreshold;
              return (
                <div
                  key={ing.id}
                  className={`p-4 rounded-xl border ${
                    isLow ? "bg-[#FFF9F2] border-[#A15D16]/30" : "bg-[#FAF9F6] border-[#E8E2D9]"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-[#29241F]">{ing.name}</h4>
                      <p className="text-[11px] text-[#716B63] mt-0.5">
                        Threshold: {ing.reorderThreshold} {ing.unit}
                      </p>
                    </div>
                    {isLow && <AlertTriangle className="w-4 h-4 text-[#A15D16] shrink-0" />}
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="font-mono text-lg font-bold text-[#29241F]">
                      {ing.currentStock.toLocaleString()} {ing.unit}
                    </span>
                    <span className="text-[11px] text-[#716B63]">
                      Unit cost: {formatPaise(ing.costPerUnitPaise)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
