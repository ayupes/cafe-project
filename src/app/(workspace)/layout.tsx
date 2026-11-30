"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Coffee,
  ChefHat,
  BarChart3,
  Boxes,
  ReceiptText,
  Sparkles,
} from "lucide-react";
import { AuthBanner } from "@/components/auth-banner";
import { KovaProvider, useKovaStore } from "@/features/pos/hooks/use-kova-store";

const NAV_ITEMS = [
  {
    label: "KOVA Serve",
    subtitle: "Cashier POS",
    href: "/pos",
    icon: Coffee,
  },
  {
    label: "KOVA Flow",
    subtitle: "Kitchen Display",
    href: "/kitchen",
    icon: ChefHat,
  },
  {
    label: "KOVA Insight",
    subtitle: "Manager Analytics",
    href: "/dashboard",
    icon: BarChart3,
  },
  {
    label: "Stock & Recipes",
    subtitle: "Inventory Health",
    href: "/inventory",
    icon: Boxes,
  },
  {
    label: "Transactions",
    subtitle: "Payment Ledger",
    href: "/transactions",
    icon: ReceiptText,
  },
];

function WorkspaceInner({ children }: { children: React.ReactNode }) {
  const { fetchOrders, fetchInventory, fetchProducts } = useKovaStore();

  const handleAuthChange = () => {
    void fetchOrders();
    void fetchInventory();
    void fetchProducts();
  };

  return (
    <>
      <AuthBanner onAuthChange={handleAuthChange} />
      {children}
    </>
  );
}

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F7F5F0]">
      {/* Editorial Navigation Sidebar */}
      <aside className="w-[240px] shrink-0 border-r border-[#E8E2D9] bg-[#FFFFFF] flex flex-col justify-between select-none">
        <div>
          {/* Brand Header */}
          <div className="p-6 pb-5 border-b border-[#F2EEE9]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#76513B] flex items-center justify-center text-white shadow-sm">
                <Coffee className="w-4 h-4 text-[#F7F5F0]" />
              </div>
              <div>
                <span className="font-serif text-2xl font-normal tracking-tight text-[#29241F] block leading-none">
                  KOVA
                </span>
                <span className="text-[10px] tracking-widest uppercase font-medium text-[#716B63] block mt-0.5">
                  Coffee Intelligence
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1">
            <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#716B63]">
              Workspaces
            </div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? "bg-[#76513B] text-white shadow-sm"
                      : "text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0]"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive ? "text-white" : "text-[#716B63] group-hover:text-[#76513B]"
                    }`}
                  />
                  <div className="flex flex-col text-left leading-tight">
                    <span className={isActive ? "text-white font-semibold" : "text-[#29241F]"}>
                      {item.label}
                    </span>
                    <span
                      className={`text-[11px] ${
                        isActive ? "text-[#E8E2D9]" : "text-[#716B63]"
                      }`}
                    >
                      {item.subtitle}
                    </span>
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Operational Status Pill */}
        <div className="p-4 border-t border-[#F2EEE9] space-y-3">
          <div className="bg-[#F7F5F0] rounded-xl p-3 border border-[#E8E2D9]">
            <div className="flex items-center justify-between text-xs font-medium text-[#29241F]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#326B53] animate-pulse" />
                Live Node
              </span>
              <span className="text-[10px] text-[#716B63] bg-white px-1.5 py-0.5 rounded border border-[#E8E2D9]">
                v0.1-prod
              </span>
            </div>
            <p className="text-[11px] text-[#716B63] mt-1.5 leading-snug">
              Integer paise ledger active. Direct PostgreSQL pooler connected.
            </p>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#716B63] px-1">
            <span>Terminal #01 (Main Bar)</span>
            <Sparkles className="w-3.5 h-3.5 text-[#A15D16]" />
          </div>
        </div>
      </aside>

      {/* Main Workspace Body */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#F7F5F0]">
        <KovaProvider>
          <WorkspaceInner>{children}</WorkspaceInner>
        </KovaProvider>
      </main>
    </div>
  );
}
