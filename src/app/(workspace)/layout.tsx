"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Coffee,
  BarChart3,
  Boxes,
  ReceiptText,
} from "lucide-react";
import { AuthBanner } from "@/components/auth-banner";
import { KovaProvider, useKovaStore } from "@/features/pos/hooks/use-kova-store";

const MANAGEMENT_NAV_ITEMS = [
  {
    label: "Overview",
    href: "/dashboard",
    icon: BarChart3,
  },
  {
    label: "Inventory",
    href: "/inventory",
    icon: Boxes,
  },
  {
    label: "Transactions",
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
  const hideSidebar =
    pathname === "/pos" ||
    pathname.startsWith("/pos/") ||
    pathname === "/kitchen" ||
    pathname.startsWith("/kitchen/");

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F7F5F0]">
      {/* Navigation Sidebar (omitted on dedicated Point of Sale & Kitchen workspaces) */}
      {!hideSidebar && (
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
              {MANAGEMENT_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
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
                    <span className={isActive ? "text-white font-semibold" : "text-[#29241F]"}>
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>
      )}

      {/* Main Workspace Body */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#F7F5F0]">
        <KovaProvider>
          <WorkspaceInner>{children}</WorkspaceInner>
        </KovaProvider>
      </main>
    </div>
  );
}
