"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Play,
  Check,
  XCircle,
  Coffee,
  History,
  MoreHorizontal,
  AlertCircle,
  Loader2,
  Utensils,
} from "lucide-react";
import { WorkspaceDropdown } from "@/components/workspace-dropdown";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { Order, OrderItem } from "@/features/pos/views/mock-data";

type KitchenFilter = "active" | "pending" | "in_prep" | "ready" | "history";

const OVERDUE_THRESHOLDS_MIN: Partial<Record<Order["status"], number>> = {
  pending: 8,
  in_prep: 10,
  ready: 8,
};

// Historical orders older than 4 hours (or explicit DEMO rows) are treated as shift backlog rather than live kitchen emergencies
const HISTORICAL_AGE_CUTOFF_MIN = 240;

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

const CANCEL_REASON_PRESETS = [
  "Customer requested",
  "Ingredient unavailable",
  "Entered in error",
];

function getOrderTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function formatShortOrderId(orderNumber: string, hasSuffixCollision: boolean): string {
  const parts = orderNumber.split("-");
  const tail = parts[parts.length - 1] || orderNumber;
  if (hasSuffixCollision && parts.length >= 2) {
    const datePart = parts[parts.length - 2].slice(-4);
    return `#${datePart}-${tail}`;
  }
  return `#${tail}`;
}

function formatDurationMinutes(minutes: number): string {
  if (minutes <= 0) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function formatTerminalTime(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date(nowMs || date.getTime());
  const isSameDay =
    nowMs > 0 &&
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  if (isSameDay) return timeStr;
  const dateStr = date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${dateStr}, ${timeStr}`;
}

function resolveItemDisplay(item: OrderItem): {
  sizeLabel: string | null;
  modifiers: string[];
  freeformNote: string | null;
} {
  const structured = Array.isArray(item.customizations) ? item.customizations : [];
  let sizeLabel: string | null = item.selectedSize?.trim() || null;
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
    const freeformNote =
      rawNote && !/^Size:\s/i.test(rawNote) ? rawNote : null;
    return { sizeLabel, modifiers, freeformNote };
  }

  // Fallback for orders with summary string but no JSONB array
  if (item.customizationsSummary?.trim()) {
    const tokens = item.customizationsSummary
      .split(",")
      .map((s) => s.replace(/\s*\(\+₹[^)]+\)\s*$/i, "").trim())
      .filter(Boolean);

    for (const token of tokens) {
      if (sizeLabel && token.toLowerCase() === sizeLabel.toLowerCase()) continue;
      if (!sizeLabel && /\b(ml|regular|large|double)\b/i.test(token)) {
        sizeLabel = token;
      } else {
        modifiers.push(token);
      }
    }
  }

  // Cleanly normalize legacy pre-migration POS note strings (never surface "Note: Size: Standard 8oz")
  const rawNote = item.notes?.trim() || "";
  if (rawNote && /^Size:\s/i.test(rawNote)) {
    if (!sizeLabel && modifiers.length === 0) {
      const segments = rawNote.split(";").map((s) => s.trim());
      for (const seg of segments) {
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
    return { sizeLabel, modifiers, freeformNote: null };
  }

  return {
    sizeLabel,
    modifiers,
    freeformNote: rawNote || null,
  };
}

function formatOrderContext(order: Order): string {
  const parts: string[] = [];
  if (order.orderType === "dine_in") {
    const tbl = order.tableNumber?.trim();
    if (tbl) {
      const formattedTable = /^(t-|table\s)/i.test(tbl) ? tbl : `Table ${tbl}`;
      parts.push(`Dine-In · ${formattedTable}`);
    } else {
      parts.push("Dine-In");
    }
  } else if (order.orderType === "takeaway") {
    parts.push("Takeaway");
  } else {
    parts.push("Delivery");
  }

  const customer = order.customerName?.trim();
  if (customer) {
    parts.push(customer);
  }
  return parts.join(" · ");
}

function getStatusBadgeMeta(status: Order["status"]) {
  switch (status) {
    case "pending":
      return {
        label: "New",
        badgeClass: "bg-[#FEF6EC] text-[#9A5B13] border-[#F0D9B5]",
        dotClass: "bg-[#C27824]",
      };
    case "in_prep":
      return {
        label: "Preparing",
        badgeClass: "bg-[#EEF5F1] text-[#2B614B] border-[#C9E0D4]",
        dotClass: "bg-[#326B53]",
      };
    case "ready":
      return {
        label: "Ready",
        badgeClass: "bg-[#F3EFEA] text-[#29241F] border-[#DDD5CA]",
        dotClass: "bg-[#76513B]",
      };
    case "completed":
      return {
        label: "Completed",
        badgeClass: "bg-[#F7F5F0] text-[#716B63] border-[#E8E2D9]",
        dotClass: "bg-[#326B53]",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        badgeClass: "bg-[#FDF3F2] text-[#A83834] border-[#EBCBC9]",
        dotClass: "bg-[#A83834]",
      };
  }
}

interface TicketCardProps {
  order: Order;
  shortId: string;
  nowMs: number;
  isUpdating: boolean;
  onAdvanceStatus: (
    orderId: string,
    nextStatus: "in_prep" | "ready" | "completed"
  ) => void;
  onRequestCancel: (order: Order, shortId: string) => void;
}

const TicketCard = React.memo(function TicketCard({
  order,
  shortId,
  nowMs,
  isUpdating,
  onAdvanceStatus,
  onRequestCancel,
}: TicketCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const badge = getStatusBadgeMeta(order.status);
  const isTerminal = order.status === "completed" || order.status === "cancelled";

  // Stage-aware timestamp & overdue check
  let stageLabel = "";
  let stageMinutes = 0;
  const effectiveNow = nowMs > 0;
  if (order.status === "pending") {
    const startMs = getOrderTimestampMs(order.createdAt);
    stageMinutes = effectiveNow ? Math.max(0, Math.floor((nowMs - startMs) / 60000)) : 0;
    stageLabel = effectiveNow ? `Waiting ${formatDurationMinutes(stageMinutes)}` : "Waiting";
  } else if (order.status === "in_prep") {
    const startMs = getOrderTimestampMs(order.prepStartedAt || order.createdAt);
    stageMinutes = effectiveNow ? Math.max(0, Math.floor((nowMs - startMs) / 60000)) : 0;
    stageLabel = effectiveNow ? `Preparing ${formatDurationMinutes(stageMinutes)}` : "Preparing";
  } else if (order.status === "ready") {
    // Orders table records updatedAt when transitioning to ready
    const startMs = getOrderTimestampMs(
      order.updatedAt || order.prepStartedAt || order.createdAt
    );
    stageMinutes = effectiveNow ? Math.max(0, Math.floor((nowMs - startMs) / 60000)) : 0;
    stageLabel = effectiveNow ? `Ready for ${formatDurationMinutes(stageMinutes)}` : "Ready";
  } else if (order.status === "completed") {
    stageLabel = formatTerminalTime(
      order.completedAt || order.updatedAt || order.createdAt,
      nowMs
    );
  } else {
    stageLabel = formatTerminalTime(
      order.cancelledAt || order.updatedAt || order.createdAt,
      nowMs
    );
  }

  const totalAgeMinutes = effectiveNow
    ? Math.max(0, Math.floor((nowMs - getOrderTimestampMs(order.createdAt)) / 60000))
    : 0;
  const isHistoricalOrDemo =
    order.orderNumber.startsWith("DEMO-") ||
    Boolean(order.notes?.includes("[DEMO]")) ||
    totalAgeMinutes >= HISTORICAL_AGE_CUTOFF_MIN;

  const overdueThreshold = OVERDUE_THRESHOLDS_MIN[order.status];
  const isOverdue =
    effectiveNow &&
    !isTerminal &&
    !isHistoricalOrDemo &&
    overdueThreshold !== undefined &&
    stageMinutes >= overdueThreshold;

  const orderContext = formatOrderContext(order);
  const visibleOrderNote =
    order.notes?.trim() && !order.notes.includes("[DEMO]") ? order.notes.trim() : null;

  return (
    <article
      className={`bg-white rounded-2xl border shadow-xs flex flex-col justify-between transition-colors duration-200 motion-reduce:transition-none ${
        isOverdue ? "border-[#DCA7A4]" : "border-[#E8E2D9]"
      }`}
    >
      {/* Ticket Header */}
      <div className="px-4 py-3.5 bg-[#FAF9F6] border-b border-[#E8E2D9] rounded-t-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              title={order.orderNumber}
              className="font-mono text-base font-bold tracking-tight text-[#29241F] shrink-0"
            >
              {shortId}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${badge.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} />
              {badge.label}
            </span>
            {isUpdating && (
              <span className="text-[10px] font-medium text-[#716B63]">
                Saving…
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-lg border transition-colors ${
                isOverdue
                  ? "bg-[#FDF3F2] text-[#A83834] border-[#EBCBC9]"
                  : "bg-white text-[#716B63] border-[#E8E2D9]"
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span>{stageLabel}</span>
            </div>

            {!isTerminal && (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  disabled={isUpdating}
                  aria-label={`Order actions for ${shortId}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="p-1 rounded-lg text-[#716B63] hover:text-[#29241F] hover:bg-[#EFECE6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 w-44 bg-white rounded-xl shadow-lg border border-[#E8E2D9] py-1 z-30 origin-top-right animate-in fade-in zoom-in-95 duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:animate-none"
                  >
                    <div className="px-3 py-1 text-[10px] font-mono text-[#A0988E] border-b border-[#F2EEE9] truncate">
                      {order.orderNumber}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestCancel(order, shortId);
                      }}
                      className="w-[calc(100%-0.5rem)] mx-1 mt-1 flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#A83834] hover:bg-[#FDF3F2] transition-colors cursor-pointer text-left"
                    >
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Cancel order</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Concise Operational Context */}
        <div className="mt-1.5 text-xs text-[#716B63] font-medium truncate">
          {orderContext}
        </div>
      </div>

      {/* Ordered Items */}
      <div className="p-4 flex-1">
        <div>
          {order.items.map((item, idx) => {
            const { sizeLabel, modifiers, freeformNote } = resolveItemDisplay(item);
            return (
              <div
                key={item.id || `${order.id}-item-${idx}`}
                className="py-2.5 border-b border-[#F2EEE9] last:border-b-0 last:pb-0 first:pt-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-semibold text-[#29241F] leading-snug">
                    {item.productName}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-[#76513B] shrink-0">
                    × {item.quantity}
                  </span>
                </div>

                {sizeLabel && (
                  <p className="text-xs text-[#716B63] mt-0.5 font-medium">
                    {sizeLabel}
                  </p>
                )}

                {modifiers.length > 0 && (
                  <p className="text-xs text-[#76513B] mt-0.5 font-medium leading-relaxed">
                    {modifiers.join(" · ")}
                  </p>
                )}

                {freeformNote && (
                  <p className="text-[11px] text-[#9A5B13] mt-1.5 bg-[#FEF6EC]/80 border border-[#F0D9B5]/60 rounded-lg px-2 py-1 leading-snug">
                    Note: {freeformNote}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {visibleOrderNote && (
          <div className="mt-3 px-2.5 py-2 rounded-xl bg-[#FAF9F6] border border-[#E8E2D9] text-xs text-[#29241F]">
            <span className="font-semibold text-[#716B63]">Order note: </span>
            <span>{visibleOrderNote}</span>
          </div>
        )}

        {order.status === "cancelled" && order.cancellationReason && (
          <div className="mt-3 px-2.5 py-2 rounded-xl bg-[#FDF3F2] border border-[#EBCBC9] text-xs text-[#A83834]">
            <span className="font-semibold">Reason: </span>
            <span>{order.cancellationReason}</span>
          </div>
        )}
      </div>

      {/* Ticket Footer & Primary Action */}
      <div className="p-3 bg-[#FAF9F6] border-t border-[#E8E2D9] rounded-b-2xl">
        {order.status === "pending" && (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onAdvanceStatus(order.id, "in_prep")}
            className="w-full h-9 bg-[#76513B] hover:bg-[#5E3F2D] text-white px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isUpdating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            )}
            <span>{isUpdating ? "Starting…" : "Start Preparing"}</span>
          </button>
        )}

        {order.status === "in_prep" && (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onAdvanceStatus(order.id, "ready")}
            className="w-full h-9 bg-[#326B53] hover:bg-[#275340] text-white px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isUpdating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            )}
            <span>{isUpdating ? "Updating…" : "Mark Ready"}</span>
          </button>
        )}

        {order.status === "ready" && (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onAdvanceStatus(order.id, "completed")}
            className="w-full h-9 bg-[#29241F] hover:bg-black text-white px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isUpdating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{isUpdating ? "Completing…" : "Complete Order"}</span>
          </button>
        )}

        {order.status === "completed" && (
          <div className="flex items-center text-xs text-[#716B63] px-1 py-0.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#2B614B]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Completed
            </span>
          </div>
        )}

        {order.status === "cancelled" && (
          <div className="flex items-center text-xs text-[#716B63] px-1 py-0.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#A83834]">
              <XCircle className="w-3.5 h-3.5" />
              Cancelled
            </span>
          </div>
        )}
      </div>
    </article>
  );
});

export default function KitchenPage() {
  const {
    orders,
    updateOrderStatus,
    notification,
    fetchOrders,
    currentUser,
    hasLoadedOrders,
    provisionalOrderIds,
  } = useKovaStore();
  const [filter, setFilter] = useState<KitchenFilter>("active");
  const [nowMs, setNowMs] = useState<number>(0);
  const [updatingOrderIds, setUpdatingOrderIds] = useState<Record<string, boolean>>({});
  const updatingIdsRef = useRef<Set<string>>(new Set());
  const [cancelTarget, setCancelTarget] = useState<{
    order: Order;
    shortId: string;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState<string>("");

  // Initialize client clock asynchronously after hydration to satisfy prerendering rules
  useEffect(() => {
    const initTimer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(initTimer);
  }, []);

  // Active-only polling & 30s clock tick; fetches History on demand without polling 1,200+ rows
  useEffect(() => {
    if (!currentUser) return;

    const isHistory = filter === "history";
    if (isHistory) {
      void fetchOrders("completed,cancelled", 60);
    } else {
      void fetchOrders("pending,in_prep,ready");
    }

    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible" && !isHistory) {
        void fetchOrders("pending,in_prep,ready");
      }
    }, 10000);

    const tickInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    }, 30000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
        if (isHistory) {
          void fetchOrders("completed,cancelled", 60);
        } else {
          void fetchOrders("pending,in_prep,ready");
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(pollInterval);
      clearInterval(tickInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [currentUser, filter, fetchOrders]);

  // Escape closes cancellation modal cleanly
  useEffect(() => {
    if (!cancelTarget) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCancelTarget(null);
        setCancelReason("");
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cancelTarget]);

  const activeCount = useMemo(
    () =>
      orders.filter(
        (o) => o.status === "pending" || o.status === "in_prep" || o.status === "ready"
      ).length,
    [orders]
  );

  const displayedOrders = useMemo(() => {
    const filtered = orders.filter((order) => {
      if (filter === "active") {
        return (
          order.status === "pending" ||
          order.status === "in_prep" ||
          order.status === "ready"
        );
      }
      if (filter === "history") {
        return order.status === "completed" || order.status === "cancelled";
      }
      return order.status === filter;
    });

    if (filter === "history") {
      return [...filtered].sort((a, b) => {
        const aTime = getOrderTimestampMs(
          a.completedAt || a.cancelledAt || a.updatedAt || a.createdAt
        );
        const bTime = getOrderTimestampMs(
          b.completedAt || b.cancelledAt || b.updatedAt || b.createdAt
        );
        if (bTime !== aTime) return bTime - aTime;
        return a.id.localeCompare(b.id);
      });
    }

    // Preserve stable ticket positions across New -> Preparing -> Ready and polling refreshes
    return [...filtered].sort((a, b) => {
      const createdDiff =
        getOrderTimestampMs(a.createdAt) - getOrderTimestampMs(b.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return a.id.localeCompare(b.id);
    });
  }, [orders, filter]);

  const suffixCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of displayedOrders) {
      const parts = order.orderNumber.split("-");
      const tail = parts[parts.length - 1] || order.orderNumber;
      counts.set(tail, (counts.get(tail) || 0) + 1);
    }
    return counts;
  }, [displayedOrders]);

  const handleAdvanceStatus = useCallback(
    async (orderId: string, nextStatus: "in_prep" | "ready" | "completed") => {
      if (updatingIdsRef.current.has(orderId)) return;
      updatingIdsRef.current.add(orderId);
      setUpdatingOrderIds((prev) => ({ ...prev, [orderId]: true }));
      try {
        await updateOrderStatus(orderId, nextStatus);
        setNowMs(Date.now());
      } finally {
        updatingIdsRef.current.delete(orderId);
        setUpdatingOrderIds((prev) => {
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
      }
    },
    [updateOrderStatus]
  );

  const handleRequestCancel = useCallback((order: Order, shortId: string) => {
    setCancelReason("");
    setCancelTarget({ order, shortId });
  }, []);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const orderId = cancelTarget.order.id;
    if (updatingOrderIds[orderId]) return;

    setUpdatingOrderIds((prev) => ({ ...prev, [orderId]: true }));
    try {
      const ok = await updateOrderStatus(
        orderId,
        "cancelled",
        cancelReason.trim() || "Cancelled by kitchen"
      );
      if (ok) {
        setCancelTarget(null);
        setCancelReason("");
        setNowMs(Date.now());
      }
    } finally {
      setUpdatingOrderIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const emptyCopy: Record<KitchenFilter, { title: string; subtitle: string }> = {
    active: {
      title: "All clear on the line",
      subtitle: "New orders submitted from Point of Sale will appear here.",
    },
    pending: {
      title: "No new orders waiting",
      subtitle: "Incoming orders awaiting preparation will appear here.",
    },
    in_prep: {
      title: "Nothing currently preparing",
      subtitle: "Orders in preparation will appear here once started.",
    },
    ready: {
      title: "No orders waiting for pickup",
      subtitle: "Orders marked ready will appear here until completed.",
    },
    history: {
      title: "No order history yet",
      subtitle: "Completed and cancelled orders will appear here.",
    },
  };

  const isCancelInFlight = cancelTarget
    ? Boolean(updatingOrderIds[cancelTarget.order.id])
    : false;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#F7F5F0] relative">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200 motion-reduce:animate-none ${
            notification.type === "success"
              ? "bg-[#326B53] text-white border-[#275340]"
              : notification.type === "error"
              ? "bg-[#B3423E] text-white border-[#8E3431]"
              : "bg-[#29241F] text-white border-[#1B1815]"
          }`}
        >
          {notification.type === "success" && (
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          )}
          {notification.type === "error" && (
            <AlertCircle className="w-4 h-4 text-rose-300" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Minimal Kitchen Header matching approved POS treatment */}
      <header className="px-6 py-4 bg-white border-b border-[#E8E2D9] flex flex-wrap items-center justify-between gap-4 shrink-0">
        {/* Left: KOVA / Kitchen */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#76513B] flex items-center justify-center text-white shadow-xs">
              <Coffee className="w-4 h-4 text-[#F7F5F0]" />
            </div>
            <span className="font-serif text-2xl font-normal tracking-tight text-[#29241F]">
              KOVA
            </span>
          </div>
          <span className="text-[#D8D1C7] text-lg font-light select-none">/</span>
          <h1 className="text-sm font-semibold text-[#716B63] tracking-wide">
            Kitchen
          </h1>
        </div>

        {/* Right: Primary Filters, Quiet History Toggle, Workspace Menu */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]"
            role="tablist"
            aria-label="Order status filters"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === "active"}
              onClick={() => setFilter("active")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${
                filter === "active"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              <span>Active Orders</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums leading-none ${
                  filter === "active"
                    ? "bg-[#EFECE6] text-[#29241F]"
                    : "bg-[#EAE4DA]/70 text-[#716B63]"
                }`}
              >
                {activeCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === "pending"}
              onClick={() => setFilter("pending")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${
                filter === "pending"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              New
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === "in_prep"}
              onClick={() => setFilter("in_prep")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${
                filter === "in_prep"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Preparing
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === "ready"}
              onClick={() => setFilter("ready")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${
                filter === "ready"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Ready
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFilter("history")}
            aria-pressed={filter === "history"}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all duration-150 cursor-pointer ${
              filter === "history"
                ? "bg-[#FAF9F6] text-[#29241F] border-[#D8D1C7] shadow-xs"
                : "bg-transparent text-[#716B63] border-transparent hover:text-[#29241F] hover:bg-[#F7F5F0]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </button>

          <WorkspaceDropdown activeWorkspace="kitchen" />
        </div>
      </header>

      {/* Tickets Board */}
      <div className="flex-1 overflow-y-auto p-6">
        {!hasLoadedOrders && displayedOrders.length === 0 ? (
          <div className="max-w-[1680px] mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 items-start">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-[#E8E2D9] shadow-xs overflow-hidden animate-pulse motion-reduce:animate-none"
              >
                <div className="px-4 py-3.5 bg-[#FAF9F6] border-b border-[#E8E2D9] space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="h-5 w-24 rounded bg-[#EAE4DA]" />
                    <div className="h-5 w-20 rounded bg-[#EAE4DA]" />
                  </div>
                  <div className="h-3.5 w-32 rounded bg-[#F2EEE9]" />
                </div>
                <div className="p-4 space-y-3">
                  <div className="h-4 w-3/4 rounded bg-[#F2EEE9]" />
                  <div className="h-3 w-1/2 rounded bg-[#F7F5F0]" />
                </div>
                <div className="p-3 bg-[#FAF9F6] border-t border-[#E8E2D9]">
                  <div className="h-9 w-full rounded-xl bg-[#EAE4DA]" />
                </div>
              </div>
            ))}
          </div>
        ) : displayedOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-80 text-center">
            <div className="w-14 h-14 rounded-full bg-white border border-[#E8E2D9] flex items-center justify-center mb-3 shadow-xs">
              {filter === "history" ? (
                <Utensils className="w-6 h-6 text-[#A0988E]" />
              ) : (
                <ChefHat className="w-7 h-7 text-[#A0988E]" />
              )}
            </div>
            <h2 className="font-serif text-lg text-[#29241F]">
              {emptyCopy[filter].title}
            </h2>
            <p className="text-xs text-[#716B63] mt-1 max-w-sm">
              {emptyCopy[filter].subtitle}
            </p>
          </div>
        ) : (
          <div className="max-w-[1680px] mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 items-start">
            {displayedOrders.map((order) => {
              const parts = order.orderNumber.split("-");
              const tail = parts[parts.length - 1] || order.orderNumber;
              const hasCollision = (suffixCounts.get(tail) || 0) > 1;
              const shortId = formatShortOrderId(order.orderNumber, hasCollision);

              return (
                <TicketCard
                  key={order.id}
                  order={order}
                  shortId={shortId}
                  nowMs={nowMs}
                  isUpdating={
                    Boolean(provisionalOrderIds[order.id]) ||
                    Boolean(updatingOrderIds[order.id])
                  }
                  onAdvanceStatus={handleAdvanceStatus}
                  onRequestCancel={handleRequestCancel}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Cancel Order Confirmation Dialog */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-order-title"
          onClick={() => {
            if (!isCancelInFlight) {
              setCancelTarget(null);
              setCancelReason("");
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 motion-reduce:animate-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E8E2D9] shadow-xl p-6 animate-in zoom-in-95 duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:animate-none"
          >
            <h2
              id="cancel-order-title"
              className="font-serif text-xl text-[#29241F]"
            >
              Cancel order {cancelTarget.shortId}?
            </h2>
            <p className="text-xs text-[#716B63] mt-1.5 leading-relaxed">
              {cancelTarget.order.status === "pending"
                ? "This order will be cancelled and removed from the active kitchen queue."
                : "Preparation has already started. Any ingredients already deducted for this order will not be automatically restored."}
            </p>

            {/* Quick Reason Chips */}
            <div className="mt-4">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#716B63] mb-2">
                Reason (optional)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {CANCEL_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCancelReason(preset)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      cancelReason === preset
                        ? "bg-[#FDF3F2] text-[#A83834] border-[#EBCBC9]"
                        : "bg-[#FAF9F6] text-[#716B63] border-[#E8E2D9] hover:text-[#29241F]"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Add a note for this cancellation..."
                className="w-full text-xs px-3 py-2 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B]"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isCancelInFlight}
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason("");
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] border border-[#E8E2D9] transition-colors cursor-pointer disabled:opacity-50"
              >
                Keep order
              </button>
              <button
                type="button"
                disabled={isCancelInFlight}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#A83834] hover:bg-[#8E2E2B] text-white transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isCancelInFlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isCancelInFlight ? "Cancelling…" : "Cancel order"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
