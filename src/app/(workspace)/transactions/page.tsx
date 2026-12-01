"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle2,
  Clock,
  XCircle,
  RotateCcw,
  RefreshCw,
  Loader2,
  AlertCircle,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
} from "lucide-react";
import { WorkspaceDropdown } from "@/components/workspace-dropdown";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { formatPaise } from "@/lib/currency";

interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  orderType: string;
  customerName: string | null;
  orderTotalPaise: number;
  amountPaise: number;
  refundedPaise: number;
  paymentMethod: "cash" | "card" | "upi" | string;
  status: string;
  transactionReference: string | null;
  createdAt: string;
}

interface PaymentSummary {
  totalSettledVolumePaise: number;
  grossCollectedPaise: number;
  totalRefundedPaise: number;
  netCollectedPaise: number;
  totalTransactionsCount: number;
  methodMix: {
    upiCount: number;
    upiPaise: number;
    upiSharePct: number;
    cardCount: number;
    cardPaise: number;
    cardSharePct: number;
    cashCount: number;
    cashPaise: number;
    cashSharePct: number;
  };
}

interface OrderItemDetail {
  id: string;
  productName: string;
  unitPricePaise: number;
  quantity: number;
  subtotalPaise: number;
  selectedSize?: string | null;
  customizationsSummary?: string | null;
  customizations?: Array<{
    id: string;
    name: string;
    type: string;
    priceAdjustmentPaise: number;
  }> | null;
  notes?: string | null;
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  orderType: string;
  tableNumber?: string | null;
  customerName?: string | null;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  createdAt: string;
  items: OrderItemDetail[];
}

const PAGE_SIZE = 25;

const LEGACY_SIZE_MAP: Record<string, string> = {
  "standard 8oz": "Regular · 240 ml",
  "regular 8oz": "Regular · 240 ml",
  "large 12oz": "Large · 350 ml",
  "doppio (2oz)": "Double · 60 ml",
};

const LEGACY_ADDON_MAP: Record<string, string> = {
  "add-oat": "Barista Oat Milk",
  "add-shot": "Extra Espresso Shot",
  "add-vanilla": "Madagascar Vanilla",
  "add-caramel": "Salted Caramel",
};

function formatDisplayDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function DateFilterInput({
  label,
  value,
  min,
  max,
  onChange,
  ariaLabel,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] font-medium text-[#716B63]">{label}</span>
      <div
        className={`relative min-h-[34px] min-w-[140px] px-2.5 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors focus-within:border-[#76513B] ${
          value
            ? "bg-white border-[#76513B]/40 text-[#29241F] font-medium"
            : "bg-[#F7F5F0] border-[#E8E2D9] text-[#716B63]"
        }`}
      >
        <span className="tabular-nums truncate pointer-events-none">
          {value ? formatDisplayDate(value) : "Select date"}
        </span>
        <input
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            try {
              (e.currentTarget as HTMLInputElement).showPicker?.();
            } catch {}
          }}
          aria-label={ariaLabel}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
        {value ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            aria-label={`Clear ${ariaLabel.toLowerCase()}`}
            className="relative z-10 text-[#716B63] hover:text-[#29241F] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <Calendar className="w-3.5 h-3.5 text-[#716B63] pointer-events-none shrink-0" />
        )}
      </div>
    </div>
  );
}

function formatShortOrderId(orderNumber: string): string {
  const parts = orderNumber.split("-");
  const tail = parts[parts.length - 1] || orderNumber;
  return `#${tail}`;
}

function formatIstTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function formatIstFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function formatMethodLabel(method: string): string {
  switch (method.toLowerCase()) {
    case "upi":
      return "UPI";
    case "card":
      return "Card";
    case "cash":
      return "Cash";
    default:
      return method;
  }
}

function getStatusBadge(status: string) {
  switch (status.toLowerCase()) {
    case "completed":
      return {
        label: "Completed",
        Icon: CheckCircle2,
        className: "bg-[#EEF5F1] text-[#2B614B] border-[#C9E0D4]",
      };
    case "pending":
      return {
        label: "Pending",
        Icon: Clock,
        className: "bg-[#FEF6EC] text-[#9A5B13] border-[#F0D9B5]",
      };
    case "refunded":
      return {
        label: "Refunded",
        Icon: RotateCcw,
        className: "bg-[#F3EFEA] text-[#716B63] border-[#DDD5CA]",
      };
    case "failed":
      return {
        label: "Failed",
        Icon: XCircle,
        className: "bg-[#FDF3F2] text-[#A83834] border-[#EBCBC9]",
      };
    default:
      return {
        label: status,
        Icon: Clock,
        className: "bg-[#F7F5F0] text-[#716B63] border-[#E8E2D9]",
      };
  }
}

function resolveDetailItemOptions(item: OrderItemDetail): {
  sizeLabel: string | null;
  modifiers: string[];
  note: string | null;
} {
  const structured = Array.isArray(item.customizations) ? item.customizations : [];
  let sizeLabel = item.selectedSize?.trim() || null;
  const modifiers: string[] = [];

  if (structured.length > 0) {
    for (const opt of structured) {
      if (opt.type === "size") {
        if (!sizeLabel) sizeLabel = opt.name;
      } else if (opt.name) {
        modifiers.push(opt.name);
      }
    }
    const rawNote = item.notes?.trim() || "";
    return {
      sizeLabel,
      modifiers,
      note: rawNote && !/^Size:\s/i.test(rawNote) ? rawNote : null,
    };
  }

  if (item.customizationsSummary?.trim()) {
    const tokens = item.customizationsSummary
      .split(",")
      .map((s) => s.replace(/\s*\(\+₹[^)]+\)\s*$/i, "").trim())
      .filter(Boolean);
    for (const token of tokens) {
      if (sizeLabel && token.toLowerCase() === sizeLabel.toLowerCase()) continue;
      modifiers.push(token);
    }
  }

  const rawNote = item.notes?.trim() || "";
  if (rawNote && /^Size:\s/i.test(rawNote)) {
    if (!sizeLabel && modifiers.length === 0) {
      for (const seg of rawNote.split(";").map((s) => s.trim())) {
        if (/^Size:\s*/i.test(seg)) {
          const val = seg.replace(/^Size:\s*/i, "").trim();
          sizeLabel = LEGACY_SIZE_MAP[val.toLowerCase()] || val;
        } else if (/^Addons:\s*/i.test(seg)) {
          const list = seg
            .replace(/^Addons:\s*/i, "")
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean);
          for (const a of list) {
            modifiers.push(LEGACY_ADDON_MAP[a.toLowerCase()] || a);
          }
        }
      }
    }
    return { sizeLabel, modifiers, note: null };
  }

  return { sizeLabel, modifiers, note: rawNote || null };
}

export default function TransactionsPage() {
  const { currentUser } = useKovaStore();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & pagination
  const [selectedMethod, setSelectedMethod] = useState<"all" | "upi" | "card" | "cash">("all");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);
  const [page, setPage] = useState<number>(0);

  // Read-only details panel
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [orderDetail, setOrderDetail] = useState<OrderDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const listAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const orderCacheRef = useRef<Map<string, OrderDetail>>(new Map());
  const closeDetailBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  // Debounce search query cleanly
  useEffect(() => {
    const t = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(0);
        return next;
      });
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchPayments = useCallback(async () => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (selectedMethod !== "all") params.set("paymentMethod", selectedMethod);
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/payments?${params.toString()}`, {
        credentials: "include",
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (res.ok) {
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (json.success && json.data) {
          setPayments(json.data.payments || []);
          setSummary(json.data.summary || null);
          setTotalCount(json.data.pagination?.total ?? 0);
          setIsLoading(false);
          return;
        }
      }

      const err = await res.json().catch(() => null);
      setErrorMsg(err?.error?.message || "Unable to load transactions");
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      setErrorMsg("Unable to reach the transactions service");
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [page, selectedMethod, debouncedSearch, fromDate, toDate]);

  useEffect(() => {
    if (!currentUser) return;
    const t = setTimeout(() => {
      void fetchPayments();
    }, 0);
    return () => {
      clearTimeout(t);
      listAbortRef.current?.abort();
    };
  }, [currentUser, fetchPayments]);

  const openDetails = useCallback(async (payment: PaymentRecord, triggerEl?: HTMLElement | null) => {
    lastTriggerRef.current = triggerEl ?? (document.activeElement as HTMLElement | null);
    setSelectedPayment(payment);
    setDetailError(null);

    const cached = orderCacheRef.current.get(payment.orderId);
    if (cached) {
      setOrderDetail(cached);
      setIsDetailLoading(false);
      return;
    }

    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;

    setOrderDetail(null);
    setIsDetailLoading(true);
    try {
      const res = await fetch(`/api/orders/${payment.orderId}`, {
        credentials: "include",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          orderCacheRef.current.set(payment.orderId, json.data);
          setOrderDetail(json.data);
          setIsDetailLoading(false);
          return;
        }
      }
      const err = await res.json().catch(() => null);
      setDetailError(err?.error?.message || "Unable to load order details");
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      setDetailError("Network error loading order details");
    } finally {
      if (!controller.signal.aborted) {
        setIsDetailLoading(false);
      }
    }
  }, []);

  const closeDetails = useCallback(() => {
    detailAbortRef.current?.abort();
    setSelectedPayment(null);
    setOrderDetail(null);
    setDetailError(null);
    requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!selectedPayment) return;
    const focusTimer = setTimeout(() => {
      closeDetailBtnRef.current?.focus();
    }, 20);
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeDetails();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedPayment, closeDetails]);

  const getMethodIcon = (method: string) => {
    switch (method.toLowerCase()) {
      case "upi":
        return <QrCode className="w-3.5 h-3.5 text-[#A15D16]" />;
      case "card":
        return <CreditCard className="w-3.5 h-3.5 text-[#76513B]" />;
      case "cash":
        return <Banknote className="w-3.5 h-3.5 text-[#326B53]" />;
      default:
        return <CreditCard className="w-3.5 h-3.5 text-[#716B63]" />;
    }
  };

  const hasActiveFilters =
    selectedMethod !== "all" ||
    Boolean(debouncedSearch) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const handleFromDateChange = (nextFrom: string) => {
    if (nextFrom && toDate && nextFrom > toDate) {
      setDateRangeError("From date cannot be after To date");
      return;
    }
    setDateRangeError(null);
    setFromDate(nextFrom);
    setPage(0);
  };

  const handleToDateChange = (nextTo: string) => {
    if (fromDate && nextTo && nextTo < fromDate) {
      setDateRangeError("To date cannot be before From date");
      return;
    }
    setDateRangeError(null);
    setToDate(nextTo);
    setPage(0);
  };

  const clearAllFilters = () => {
    setSelectedMethod("all");
    setSearchInput("");
    setDebouncedSearch("");
    setFromDate("");
    setToDate("");
    setDateRangeError(null);
    setPage(0);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const startRecord = totalCount === 0 ? 0 : page * PAGE_SIZE + 1;
  const endRecord = Math.min(totalCount, (page + 1) * PAGE_SIZE);
  const scopeLabel = hasActiveFilters ? "Filtered" : "All time";

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0] relative">
      {/* Header */}
      <header className="px-6 py-4 bg-white border-b border-[#E8E2D9] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
            Transactions
          </h1>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F7F5F0] text-[#716B63] border border-[#E8E2D9]">
            {scopeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchPayments()}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white border border-[#E8E2D9] text-[#716B63] hover:text-[#29241F] hover:bg-[#FAF9F6] transition-colors disabled:opacity-50 cursor-pointer"
            title="Refresh transactions"
            aria-label="Refresh transactions"
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoading ? "animate-spin text-[#76513B]" : ""}`}
            />
          </button>
          <WorkspaceDropdown activeWorkspace="dashboard" />
        </div>
      </header>

      {/* Content */}
      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#FDF3F2] border border-[#EBCBC9] text-xs text-[#A83834] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Three Summary Cards */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-3 gap-4 transition-opacity duration-200 motion-reduce:transition-none ${
            isLoading && summary ? "opacity-75" : "opacity-100"
          }`}
        >
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Total Collected
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1 tabular-nums">
              {summary
                ? formatPaise(summary.netCollectedPaise ?? summary.totalSettledVolumePaise)
                : "—"}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2 tabular-nums">
              {summary && summary.totalRefundedPaise > 0
                ? `Net of ${formatPaise(summary.totalRefundedPaise)} refunded`
                : "Completed payments"}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Transactions
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1 tabular-nums">
              {summary ? summary.totalTransactionsCount.toLocaleString() : "—"}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2">
              {hasActiveFilters ? "Matching selected filters" : "Recorded payments"}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Payment Methods
            </span>
            <div className="text-xs text-[#29241F] mt-2 space-y-1">
              <div className="flex justify-between tabular-nums">
                <span className="text-[#716B63]">UPI</span>
                <span className="font-medium">
                  {summary
                    ? `${summary.methodMix.upiSharePct}% · ${formatPaise(summary.methodMix.upiPaise)}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[#716B63]">Card</span>
                <span className="font-medium">
                  {summary
                    ? `${summary.methodMix.cardSharePct}% · ${formatPaise(summary.methodMix.cardPaise)}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[#716B63]">Cash</span>
                <span className="font-medium">
                  {summary
                    ? `${summary.methodMix.cashSharePct}% · ${formatPaise(summary.methodMix.cashPaise)}`
                    : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Transaction History Table Card */}
        <div className="bg-white rounded-2xl border border-[#E8E2D9] overflow-hidden shadow-xs">
          {/* Toolbar */}
          <div className="p-4 border-b border-[#E8E2D9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-serif text-base text-[#29241F]">
                Transaction History
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#F7F5F0] border border-[#E8E2D9] text-[11px] font-semibold text-[#716B63] tabular-nums">
                {totalCount.toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search */}
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#716B63]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Order #, reference, customer..."
                  aria-label="Search transactions"
                  className="w-full min-h-[34px] text-xs pl-8 pr-7 py-1.5 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#716B63] focus:outline-none focus:border-[#76513B]"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setDebouncedSearch("");
                      setPage(0);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#716B63] hover:text-[#29241F] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Date Range (IST Calendar Dates) */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <DateFilterInput
                  label="From"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={handleFromDateChange}
                  ariaLabel="From date"
                />
                <DateFilterInput
                  label="To"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={handleToDateChange}
                  ariaLabel="To date"
                />
              </div>

              {/* Method Pills */}
              <div className="flex items-center gap-1 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]">
                {(["all", "upi", "card", "cash"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      if (selectedMethod !== m) {
                        setSelectedMethod(m);
                        setPage(0);
                      }
                    }}
                    className={`min-h-[28px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedMethod === m
                        ? "bg-white text-[#29241F] shadow-xs"
                        : "text-[#716B63] hover:text-[#29241F]"
                    }`}
                  >
                    {m === "all" ? "All" : formatMethodLabel(m)}
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="min-h-[32px] text-xs font-medium text-[#76513B] hover:underline px-2 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {dateRangeError && (
            <div className="px-4 py-2 bg-[#FDF3F2] border-b border-[#EBCBC9] text-[11px] font-medium text-[#A83834]">
              {dateRangeError}
            </div>
          )}

          {isLoading && payments.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#716B63] flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#76513B]" />
              <span>Loading transactions…</span>
            </div>
          ) : payments.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#716B63]">
              No transactions match the current filters.
            </div>
          ) : (
            <div
              className={`overflow-x-auto transition-opacity duration-200 motion-reduce:transition-none ${
                isLoading ? "opacity-60" : "opacity-100"
              }`}
            >
              <table className="w-full min-w-[760px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#E8E2D9] text-[#716B63] font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-3.5 pl-6 pr-4">Order</th>
                    <th className="py-3.5 px-4">Reference</th>
                    <th className="py-3.5 px-4">Customer</th>
                    <th className="py-3.5 px-4">Method</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Timestamp</th>
                    <th className="py-3.5 pl-4 pr-6 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EEE9]">
                  {payments.map((p) => {
                    const badge = getStatusBadge(p.status);
                    const StatusIcon = badge.Icon;
                    const isSelected = selectedPayment?.id === p.id;
                    return (
                      <tr
                        key={p.id}
                        tabIndex={0}
                        onClick={(e) => void openDetails(p, e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            void openDetails(p, e.currentTarget);
                          }
                        }}
                        className={`cursor-pointer transition-colors focus:outline-none focus:bg-[#FAF9F6] ${
                          isSelected ? "bg-[#FAF9F6]" : "hover:bg-[#FAF9F6]"
                        }`}
                      >
                        <td className="py-3.5 pl-6 pr-4 font-semibold tabular-nums text-[#29241F]">
                          {formatShortOrderId(p.orderNumber)}
                        </td>
                        <td className="py-3.5 px-4 text-[#716B63] tabular-nums">
                          {p.transactionReference || "—"}
                        </td>
                        <td className="py-3.5 px-4 text-[#29241F] font-medium">
                          {p.customerName || "—"}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#29241F]">
                            {getMethodIcon(p.paymentMethod)}
                            {formatMethodLabel(p.paymentMethod)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badge.className}`}
                          >
                            <StatusIcon className="w-3 h-3 shrink-0" />
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#716B63] tabular-nums">
                          {formatIstTimestamp(p.createdAt)}
                        </td>
                        <td className="py-3.5 pl-4 pr-6 text-right font-semibold tabular-nums text-[#29241F]">
                          {formatPaise(p.amountPaise)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {totalCount > 0 && (
            <div className="px-6 py-3.5 border-t border-[#E8E2D9] bg-[#FAF9F6] flex items-center justify-between text-xs text-[#716B63]">
              <span className="tabular-nums">
                Showing {startRecord.toLocaleString()}–{endRecord.toLocaleString()} of{" "}
                {totalCount.toLocaleString()}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 0 || isLoading}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#E8E2D9] text-[#29241F] font-medium hover:bg-[#F7F5F0] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || isLoading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#E8E2D9] text-[#29241F] font-medium hover:bg-[#F7F5F0] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Read-Only Transaction Details Panel */}
      {selectedPayment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-detail-title"
          onClick={closeDetails}
          className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs animate-in fade-in duration-150 motion-reduce:animate-none"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-white border-l border-[#E8E2D9] shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:animate-none"
          >
            {/* Panel Header */}
            <div className="px-6 py-5 border-b border-[#E8E2D9] flex items-start justify-between gap-3 bg-[#FAF9F6]">
              <div>
                <h2
                  id="tx-detail-title"
                  className="font-serif text-xl text-[#29241F]"
                >
                  Order {formatShortOrderId(selectedPayment.orderNumber)}
                </h2>
                <p className="text-xs text-[#716B63] mt-0.5 tabular-nums">
                  {selectedPayment.orderNumber}
                </p>
              </div>
              <button
                ref={closeDetailBtnRef}
                type="button"
                onClick={closeDetails}
                aria-label="Close details"
                className="p-1.5 rounded-lg text-[#716B63] hover:text-[#29241F] hover:bg-[#EFECE6] transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#76513B]/30"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {/* Payment Summary */}
              <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E8E2D9] space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[#716B63]">Payment Amount</span>
                  <span className="font-serif text-xl text-[#29241F] tabular-nums">
                    {formatPaise(selectedPayment.amountPaise)}
                  </span>
                </div>

                {selectedPayment.refundedPaise > 0 && (
                  <div className="flex justify-between text-[#A83834]">
                    <span>Refunded</span>
                    <span className="font-semibold tabular-nums">
                      −{formatPaise(selectedPayment.refundedPaise)}
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-[#E8E2D9] space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#716B63]">Method</span>
                    <span className="font-medium text-[#29241F]">
                      {formatMethodLabel(selectedPayment.paymentMethod)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#716B63]">Status</span>
                    <span className="font-medium text-[#29241F] capitalize">
                      {selectedPayment.status}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#716B63]">Reference</span>
                    <span className="font-medium text-[#29241F] tabular-nums">
                      {selectedPayment.transactionReference || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#716B63]">Date & Time</span>
                    <span className="font-medium text-[#29241F] tabular-nums">
                      {formatIstFullTimestamp(selectedPayment.createdAt)}
                    </span>
                  </div>
                  {(orderDetail?.customerName || selectedPayment.customerName) && (
                    <div className="flex justify-between">
                      <span className="text-[#716B63]">Customer</span>
                      <span className="font-medium text-[#29241F]">
                        {orderDetail?.customerName || selectedPayment.customerName}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Order Items Snapshot */}
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#716B63] mb-3">
                  Items Purchased
                </h3>

                {isDetailLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-[#716B63]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#76513B]" />
                    <span>Loading order items…</span>
                  </div>
                ) : detailError ? (
                  <div className="p-3 rounded-xl bg-[#FDF3F2] border border-[#EBCBC9] text-[#A83834]">
                    {detailError}
                  </div>
                ) : !orderDetail ? null : (
                  <div className="space-y-3">
                    {orderDetail.items.map((item) => {
                      const { sizeLabel, modifiers, note } =
                        resolveDetailItemOptions(item);
                      return (
                        <div
                          key={item.id}
                          className="pb-3 border-b border-[#F2EEE9] last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-[#29241F]">
                              {item.productName} × {item.quantity}
                            </span>
                            <span className="font-medium text-[#29241F] tabular-nums shrink-0">
                              {formatPaise(item.subtotalPaise)}
                            </span>
                          </div>
                          {sizeLabel && (
                            <p className="text-[11px] text-[#716B63] mt-0.5">
                              {sizeLabel}
                            </p>
                          )}
                          {modifiers.length > 0 && (
                            <p className="text-[11px] text-[#76513B] mt-0.5">
                              {modifiers.join(" · ")}
                            </p>
                          )}
                          {note && (
                            <p className="text-[11px] text-[#9A5B13] mt-0.5">
                              Note: {note}
                            </p>
                          )}
                          <p className="text-[11px] text-[#A0988E] mt-0.5 tabular-nums">
                            {formatPaise(item.unitPricePaise)} each
                          </p>
                        </div>
                      );
                    })}

                    {/* Order Totals & Authoritative Tax Breakdown */}
                    <div className="pt-3 mt-3 border-t border-[#E8E2D9] space-y-1.5">
                      {orderDetail.taxPaise > 0 && (
                        <>
                          <div className="flex justify-between text-[#716B63] tabular-nums">
                            <span>Subtotal</span>
                            <span>
                              {formatPaise(
                                orderDetail.totalPaise - orderDetail.taxPaise
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between text-[#716B63] tabular-nums">
                            <span>Included GST (5%)</span>
                            <span>{formatPaise(orderDetail.taxPaise)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between font-semibold text-sm text-[#29241F] pt-1 tabular-nums">
                        <span>Order Total</span>
                        <span>{formatPaise(orderDetail.totalPaise)}</span>
                      </div>

                      {selectedPayment.amountPaise < orderDetail.totalPaise && (
                        <p className="text-[11px] text-[#9A5B13] pt-1">
                          Partial payment: {formatPaise(selectedPayment.amountPaise)}{" "}
                          of {formatPaise(orderDetail.totalPaise)} order total.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
