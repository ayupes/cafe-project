"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle2,
  Lock,
  RefreshCw,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { formatPaise } from "@/lib/currency";

interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  orderType: string;
  customerName: string;
  orderTotalPaise: number;
  amountPaise: number;
  paymentMethod: "cash" | "card" | "upi" | string;
  status: string;
  transactionReference: string | null;
  createdAt: string;
}

interface PaymentSummary {
  totalSettledVolumePaise: number;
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

export default function TransactionsPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<string>("all");
  const isFetchedRef = useRef(false);

  const fetchPayments = useCallback(async (method = selectedMethod) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const url =
        method !== "all"
          ? `/api/payments?limit=100&paymentMethod=${encodeURIComponent(method)}`
          : "/api/payments?limit=100";
      const res = await fetch(url, { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setPayments(json.data.payments || []);
          setSummary(json.data.summary || null);
          setTotalCount(json.data.pagination?.total || 0);
          setIsLoading(false);
          return;
        }
      }
      const err = await res.json().catch(() => null);
      setErrorMsg(err?.error?.message || "Failed to load payment transactions");
    } catch {
      setErrorMsg("Network error connecting to payment ledger API");
    } finally {
      setIsLoading(false);
    }
  }, [selectedMethod]);

  useEffect(() => {
    if (!isFetchedRef.current) {
      isFetchedRef.current = true;
      void fetchPayments("all");
    }
  }, [fetchPayments]);

  const handleMethodFilter = (method: string) => {
    setSelectedMethod(method);
    void fetchPayments(method);
  };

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

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0]">
      {/* Header */}
      <header className="p-6 bg-white border-b border-[#E8E2D9] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
              Financial Transactions & Ledger
            </h1>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#76513B]/10 text-[#76513B] border border-[#76513B]/30">
              Isolated Ledger
            </span>
          </div>
          <p className="text-xs text-[#716B63] mt-0.5">
            Verified PostgreSQL payment records stored independently from operational order lifecycles
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => void fetchPayments(selectedMethod)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white border border-[#E8E2D9] text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] transition-colors disabled:opacity-50"
            title="Refresh Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-[#76513B]" : ""}`} />
          </button>
          <div className="flex items-center gap-2 text-xs text-[#716B63] bg-[#F7F5F0] px-3 py-1.5 rounded-xl border border-[#E8E2D9]">
            <Lock className="w-3.5 h-3.5 text-[#76513B]" />
            <span>Immutable Ledger Active</span>
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="p-6 space-y-6">
        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#B3423E]/10 border border-[#B3423E]/30 text-xs text-[#B3423E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Ledger Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Settled Gross Volume
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1">
              {isLoading && !summary ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : (
                formatPaise(summary?.totalSettledVolumePaise ?? 0)
              )}
            </div>
            <p className="text-[11px] text-[#326B53] mt-2 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              100% reconciled in integer paise
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Recorded Transactions
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1">
              {isLoading && !summary ? (
                <span className="text-sm font-sans text-[#716B63]">Loading...</span>
              ) : (
                summary?.totalTransactionsCount?.toLocaleString() ?? "0"
              )}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2">
              Authoritative PostgreSQL payment records
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Tender Settlement Mix
            </span>
            <div className="text-xs text-[#29241F] mt-2 space-y-1">
              <div className="flex justify-between">
                <span>UPI QR:</span>
                <span className="font-mono font-semibold">
                  {summary ? `${summary.methodMix.upiSharePct}% (${summary.methodMix.upiCount})` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Card (POS):</span>
                <span className="font-mono font-semibold">
                  {summary ? `${summary.methodMix.cardSharePct}% (${summary.methodMix.cardCount})` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cash Tender:</span>
                <span className="font-mono font-semibold">
                  {summary ? `${summary.methodMix.cashSharePct}% (${summary.methodMix.cashCount})` : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Transactions Table & Filter Bar */}
        <div className="bg-white rounded-2xl border border-[#E8E2D9] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E8E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-base text-[#29241F]">
                Journal Entries {totalCount > 0 && `(${totalCount.toLocaleString()} Total)`}
              </h3>
              <span className="text-xs text-[#716B63]">
                Preserving snapshot payment records immutably
              </span>
            </div>

            {/* Filter by Tender Method */}
            <div className="flex items-center gap-1 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9]">
              {(["all", "upi", "card", "cash"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => handleMethodFilter(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
                    selectedMethod === m
                      ? "bg-white text-[#29241F] shadow-xs"
                      : "text-[#716B63] hover:text-[#29241F]"
                  }`}
                >
                  {m === "all" ? "All" : m}
                </button>
              ))}
            </div>
          </div>

          {isLoading && payments.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#716B63] flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#76513B]" />
              <span>Querying PostgreSQL payment ledger...</span>
            </div>
          ) : payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#716B63]">
              No transactions found matching &quot;{selectedMethod}&quot;.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[750px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-[#E8E2D9] text-[#716B63] font-semibold uppercase tracking-wider text-[10px]">
                    <th className="p-3.5 pl-6">Reference ID</th>
                    <th className="p-3.5">Order No.</th>
                    <th className="p-3.5">Customer</th>
                    <th className="p-3.5">Method</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Timestamp</th>
                    <th className="p-3.5 pr-6 text-right">Amount (Paise)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EEE9]">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAF9F6] transition-colors">
                      <td className="p-3.5 pl-6 font-mono text-[11px] text-[#716B63]">
                        {p.transactionReference || p.id.slice(0, 16)}
                      </td>
                      <td className="p-3.5 font-mono font-semibold text-[#29241F]">
                        {p.orderNumber}
                      </td>
                      <td className="p-3.5 text-[#29241F] font-medium">
                        {p.customerName}
                      </td>
                      <td className="p-3.5">
                        <span className="inline-flex items-center gap-1.5 capitalize font-medium text-[#29241F]">
                          {getMethodIcon(p.paymentMethod)}
                          {p.paymentMethod.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#326B53]/10 text-[#326B53] border border-[#326B53]/30">
                          <CheckCircle2 className="w-3 h-3" />
                          {p.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-right font-mono text-[#716B63]">
                        {new Date(p.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}{" "}
                        {new Date(p.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="p-3.5 pr-6 text-right font-mono font-bold text-[#76513B]">
                        {formatPaise(p.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}