"use client";

import { useState, useEffect } from "react";
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Play,
  Check,
  XCircle,
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";

export default function KitchenPage() {
  const { orders, updateOrderStatus, notification, fetchOrders } = useKovaStore();
  const [filter, setFilter] = useState<"active" | "pending" | "in_prep" | "ready" | "completed">("active");
  const [currentTime, setCurrentTime] = useState<number>(0);

  useEffect(() => {
    void fetchOrders();
    // Schedule initial and recurring tick asynchronously
    const t = setTimeout(() => setCurrentTime(Date.now()), 0);
    const tickInterval = setInterval(() => setCurrentTime(Date.now()), 30000);
    const pollInterval = setInterval(() => void fetchOrders(), 10000);
    return () => {
      clearTimeout(t);
      clearInterval(tickInterval);
      clearInterval(pollInterval);
    };
  }, [fetchOrders]);

  // Filter orders based on status
  const displayedOrders = orders.filter((order) => {
    if (filter === "active") {
      return order.status === "pending" || order.status === "in_prep" || order.status === "ready";
    }
    return order.status === filter;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return {
          bg: "bg-[#A15D16]/10 text-[#A15D16] border-[#A15D16]/30",
          label: "Queued (Pending)",
        };
      case "in_prep":
        return {
          bg: "bg-[#76513B]/10 text-[#76513B] border-[#76513B]/30",
          label: "Brewing / Preparing",
        };
      case "ready":
        return {
          bg: "bg-[#326B53]/10 text-[#326B53] border-[#326B53]/30",
          label: "Ready for Pickup",
        };
      case "completed":
        return {
          bg: "bg-neutral-100 text-[#716B63] border-neutral-200",
          label: "Completed",
        };
      case "cancelled":
        return {
          bg: "bg-[#B3423E]/10 text-[#B3423E] border-[#B3423E]/30",
          label: "Cancelled",
        };
      default:
        return { bg: "bg-gray-100 text-gray-800", label: status };
    }
  };

  const getElapsedMinutes = (isoDate: string) => {
    if (!currentTime) return 2;
    const elapsedMs = currentTime - new Date(isoDate).getTime();
    return Math.max(1, Math.floor(elapsedMs / 60000));
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#F7F5F0]">
      {/* Toast Notification */}
      {notification && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl shadow-md border text-xs font-semibold bg-[#29241F] text-white">
          {notification.message}
        </div>
      )}

      {/* KDS Header */}
      <header className="p-6 bg-white border-b border-[#E8E2D9] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
              KOVA Flow
            </h1>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#76513B]/10 text-[#76513B] border border-[#76513B]/30">
              Kitchen Display System (KDS)
            </span>
          </div>
          <p className="text-xs text-[#716B63] mt-0.5">
            Operational ticket dispatch with automatic ingredient depletion on prep start
          </p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center gap-1.5 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]">
          <button
            onClick={() => setFilter("active")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === "active" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
            }`}
          >
            Active Tickets ({orders.filter((o) => o.status !== "completed" && o.status !== "cancelled").length})
          </button>
          <button
            onClick={() => setFilter("pending")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === "pending" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
            }`}
          >
            Pending
          </button>
          <button
            onClick={() => setFilter("in_prep")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === "in_prep" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
            }`}
          >
            In Prep
          </button>
          <button
            onClick={() => setFilter("ready")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === "ready" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
            }`}
          >
            Ready
          </button>
          <button
            onClick={() => setFilter("completed")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === "completed" ? "bg-white text-[#29241F] shadow-xs" : "text-[#716B63] hover:text-[#29241F]"
            }`}
          >
            History
          </button>
        </div>
      </header>

      {/* Tickets Board */}
      <div className="flex-1 overflow-y-auto p-6">
        {displayedOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-80 text-center">
            <div className="w-16 h-16 rounded-full bg-white border border-[#E8E2D9] flex items-center justify-center mb-3">
              <ChefHat className="w-8 h-8 text-[#A0988E]" />
            </div>
            <h3 className="font-serif text-lg text-[#29241F]">All clear on the line</h3>
            <p className="text-xs text-[#716B63] mt-1 max-w-sm">
              No orders matching &quot;{filter}&quot;. New orders submitted from KOVA Serve will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {displayedOrders.map((order) => {
              const elapsed = getElapsedMinutes(order.createdAt);
              const isDelayed = elapsed >= 10 && order.status !== "completed" && order.status !== "cancelled";
              const badge = getStatusBadge(order.status);

              return (
                <div
                  key={order.id}
                  className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden shadow-xs flex flex-col justify-between ${
                    isDelayed ? "border-[#B3423E] ring-1 ring-[#B3423E]/20" : "border-[#E8E2D9]"
                  }`}
                >
                  {/* Ticket Header */}
                  <div className="p-4 bg-[#FAF9F6] border-b border-[#E8E2D9] flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#29241F]">
                          {order.orderNumber}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${badge.bg}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs text-[#716B63] mt-1 flex items-center gap-2">
                        <span className="font-medium text-[#29241F]">
                          {order.orderType === "dine_in"
                            ? `Dine-In (${order.tableNumber || "Table"})`
                            : "Takeaway"}
                        </span>
                        <span>•</span>
                        <span>Guest: {order.customerName || "Walk-in"}</span>
                      </div>
                    </div>

                    {/* Elapsed Timer */}
                    <div
                      className={`flex items-center gap-1 text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${
                        isDelayed
                          ? "bg-[#B3423E]/10 text-[#B3423E] border-[#B3423E]/30 animate-pulse"
                          : "bg-white text-[#716B63] border-[#E8E2D9]"
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>{elapsed}m ago</span>
                    </div>
                  </div>

                  {/* Order Items */}
                  <div className="p-4 flex-1 space-y-2.5">
                    {order.items.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex items-start justify-between gap-3 text-xs border-b border-[#F2EEE9] pb-2 last:border-none last:pb-0"
                      >
                        <div className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-md bg-[#F7F5F0] border border-[#E8E2D9] text-center font-bold text-[#76513B] text-[11px] flex items-center justify-center shrink-0">
                            {item.quantity}×
                          </span>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[#29241F]">
                                {item.productName}
                              </span>
                              {item.selectedSize && (
                                <span className="text-[10px] font-medium text-[#716B63] bg-[#F7F5F0] px-1.5 py-0.5 rounded border border-[#E8E2D9]">
                                  {item.selectedSize}
                                </span>
                              )}
                            </div>
                            {item.customizationsSummary && (
                              <p className="text-[11px] text-[#76513B] mt-0.5 font-medium">
                                ↳ {item.customizationsSummary}
                              </p>
                            )}
                            {item.notes && (
                              <p className="text-[11px] text-[#A15D16] mt-0.5 font-medium">
                                Note: {item.notes}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}

                    {order.notes && (
                      <div className="mt-3 p-2 rounded-lg bg-[#FAF9F6] border border-[#E8E2D9] text-[11px] text-[#716B63]">
                        <span className="font-semibold text-[#29241F]">Ticket Note: </span>
                        {order.notes}
                      </div>
                    )}
                  </div>

                  {/* Ticket Footer & Actions */}
                  <div className="p-3 bg-[#FAF9F6] border-t border-[#E8E2D9] flex items-center justify-between gap-2">
                    {order.status === "pending" && (
                      <button
                        onClick={() => void updateOrderStatus(order.id, "in_prep")}
                        className="flex-1 bg-[#76513B] hover:bg-[#5E3F2D] text-white py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-[0.99]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Preparation</span>
                      </button>
                    )}

                    {order.status === "in_prep" && (
                      <button
                        onClick={() => void updateOrderStatus(order.id, "ready")}
                        className="flex-1 bg-[#326B53] hover:bg-[#275340] text-white py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-[0.99]"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>Mark as Ready</span>
                      </button>
                    )}

                    {order.status === "ready" && (
                      <button
                        onClick={() => void updateOrderStatus(order.id, "completed")}
                        className="flex-1 bg-[#29241F] hover:bg-black text-white py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-[0.99]"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Handover & Complete</span>
                      </button>
                    )}

                    {order.status !== "completed" && order.status !== "cancelled" && (
                      <button
                        onClick={() => {
                          const reason = prompt("Enter cancellation reason:");
                          if (reason !== null) {
                            void updateOrderStatus(order.id, "cancelled", reason || "Guest requested");
                          }
                        }}
                        className="px-2.5 py-2 rounded-xl text-xs font-medium text-[#B3423E] hover:bg-[#B3423E]/10 transition-colors"
                        title="Cancel Order"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}

                    {order.status === "completed" && (
                      <span className="text-xs text-[#326B53] font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" />
                        Served & Completed
                      </span>
                    )}

                    {order.status === "cancelled" && (
                      <span className="text-xs text-[#B3423E] font-medium flex items-center gap-1">
                        <XCircle className="w-4 h-4" />
                        Cancelled
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
