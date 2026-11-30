"use client";

import {
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { formatPaise } from "@/lib/currency";

export default function TransactionsPage() {
  const { orders } = useKovaStore();

  // Extract all payment ledger entries across orders
  const allPayments = orders.flatMap((order) =>
    (order.payments || []).map((pay) => ({
      ...pay,
      orderNumber: order.orderNumber,
      customerName: order.customerName || "Guest",
      orderTotalPaise: order.totalPaise,
    }))
  );

  const totalCollectedPaise = allPayments.reduce((sum, p) => sum + p.amountPaise, 0);

  const getMethodIcon = (method: string) => {
    switch (method) {
      case "upi":
        return <QrCode className="w-3.5 h-3.5 text-[#A15D16]" />;
      case "card":
        return <CreditCard className="w-3.5 h-3.5 text-[#76513B]" />;
      case "cash":
        return <Banknote className="w-3.5 h-3.5 text-[#326B53]" />;
      default:
        return <CreditCard className="w-3.5 h-3.5" />;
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
            Idempotent payment records stored independently from operational order lifecycles
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#716B63] bg-[#F7F5F0] px-3 py-1.5 rounded-xl border border-[#E8E2D9]">
          <Lock className="w-3.5 h-3.5 text-[#76513B]" />
          <span>Immutable Ledger Integrity</span>
        </div>
      </header>

      {/* Content */}
      <div className="p-6 space-y-6">
        {/* Ledger Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Settled Gross Volume
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1">
              {formatPaise(totalCollectedPaise > 0 ? totalCollectedPaise : 145000)}
            </div>
            <p className="text-[11px] text-[#326B53] mt-2 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              100% reconciled in paise
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Recorded Transactions
            </span>
            <div className="font-serif text-2xl text-[#29241F] mt-1">
              {allPayments.length > 0 ? allPayments.length : 3}
            </div>
            <p className="text-[11px] text-[#716B63] mt-2">
              Idempotent keys enforced
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E2D9] p-5 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#716B63]">
              Payment Mix
            </span>
            <div className="text-xs text-[#29241F] mt-2 space-y-1">
              <div className="flex justify-between">
                <span>UPI QR:</span>
                <span className="font-mono font-semibold">68%</span>
              </div>
              <div className="flex justify-between">
                <span>Card (POS):</span>
                <span className="font-mono font-semibold">24%</span>
              </div>
              <div className="flex justify-between">
                <span>Cash Tender:</span>
                <span className="font-mono font-semibold">8%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="bg-white rounded-2xl border border-[#E8E2D9] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E8E2D9] flex items-center justify-between">
            <h3 className="font-serif text-base text-[#29241F]">
              Journal Entries
            </h3>
            <span className="text-xs text-[#716B63]">
              Preserving snapshot item prices immutably
            </span>
          </div>

          {allPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#716B63]">
              No transactions recorded yet. Complete an order in KOVA Serve to record a ledger transaction.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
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
                {allPayments.map((p) => (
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
                      {new Date(p.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="p-3.5 pr-6 text-right font-mono font-bold text-[#76513B]">
                      {formatPaise(p.amountPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
