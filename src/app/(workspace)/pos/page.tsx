"use client";

import React, { useState, useEffect, useRef, useMemo, useDeferredValue, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  QrCode,
  Banknote,
  ShoppingBag,
  CheckCircle2,
  Clock,
  AlertCircle,
  Coffee,
  ChefHat,
  BarChart3,
  ChevronDown,
  User,
  LogOut,
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { ProductModal } from "@/features/pos/components/product-modal";
import { Product } from "@/features/pos/views/mock-data";
import { formatPaise } from "@/lib/currency";

function getCategoryDisplayLabel(name: string, slug?: string): string {
  const normalized = (name || "").toLowerCase().trim();
  const s = (slug || "").toLowerCase().trim();

  if (s === "espresso-coffee" || normalized.includes("espresso") || normalized.includes("coffee")) {
    return "Coffee";
  }
  if (s === "cold-iced-beverages" || normalized.includes("cold") || normalized.includes("iced") || normalized.includes("beverage")) {
    return "Cold Drinks";
  }
  if (s === "artisanal-teas" || normalized.includes("tea") || normalized.includes("artisanal")) {
    return "Tea";
  }
  if (s === "pastries-bakery" || normalized.includes("pastr") || normalized.includes("baker")) {
    return "Bakery";
  }
  return name;
}

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  priority?: boolean;
}

const ProductCard = React.memo(function ProductCard({
  product,
  onSelect,
  priority = false,
}: ProductCardProps) {
  return (
    <div
      onClick={() => onSelect(product)}
      className="group bg-white rounded-2xl border border-[#E8E2D9] p-3 shadow-xs hover:shadow-md hover:border-[#76513B]/40 active:scale-[0.98] transition-all duration-200 cursor-pointer flex flex-col justify-between"
    >
      <div>
        {/* Product Image */}
        <div className="relative w-full aspect-4/3 rounded-xl overflow-hidden bg-[#F7F5F0] mb-3">
          <Image
            src={product.image}
            alt={product.name}
            fill
            sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"
            priority={priority}
            className="object-cover group-hover:scale-105 transition-transform duration-300"
          />
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-[11px] font-sans tabular-nums font-semibold text-white">
            {formatPaise(product.pricePaise)}
          </span>
        </div>

        <h3 className="font-serif text-base font-normal text-[#29241F] group-hover:text-[#76513B] transition-colors line-clamp-1">
          {product.name}
        </h3>
        <p className="text-[11px] text-[#716B63] mt-1 line-clamp-2 leading-tight">
          {product.description}
        </p>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#F2EEE9] flex items-center justify-end text-xs">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(product);
          }}
          className="w-7 h-7 rounded-lg bg-[#F7F5F0] group-hover:bg-[#76513B] text-[#716B63] group-hover:text-white flex items-center justify-center active:scale-95 transition-all duration-150 cursor-pointer"
          title="Customize & Add"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

export default function PosPage() {
  const {
    categories,
    cart,
    orderType,
    setOrderType,
    tableNumber,
    setTableNumber,
    customerName,
    setCustomerName,
    orderNotes,
    setOrderNotes,
    isSubmitting,
    notification,
    currentUser,
    addToCart,
    updateCartQuantity,
    clearCart,
    cartTaxPaise,
    cartTotalPaise,
    submitOrder,
  } = useKovaStore();

  // Pre-tax subtotal for intuitive checkout breakdown: Total − GST
  const displayedSubtotalPaise = cartTotalPaise - cartTaxPaise;

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [lastTableNumber, setLastTableNumber] = useState<string>("T-01");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Keyboard Escape and click-outside dismissal
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDropdownOpen]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {}
    window.location.reload();
  };

  const [activeCategorySlug, setActiveCategorySlug] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "card" | "cash">("upi");

  const handleSelectProduct = useCallback((product: Product) => {
    setSelectedProduct(product);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedProduct(null);
  }, []);

  // Flatten all products (memoized)
  const allProducts = useMemo(
    () => categories.flatMap((cat) => cat.products),
    [categories]
  );

  // Map category slug to category ID for O(1) matching
  const categoryIdMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.slug, cat.id);
    }
    return map;
  }, [categories]);

  // Filter products by category and deferred search query (fast, responsive)
  const filteredProducts = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    const activeCatId = activeCategorySlug === "all" ? null : categoryIdMap.get(activeCategorySlug);

    return allProducts.filter((product) => {
      const matchesCategory = !activeCatId || product.categoryId === activeCatId;
      if (!matchesCategory) return false;
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query)
      );
    });
  }, [allProducts, activeCategorySlug, categoryIdMap, deferredSearchQuery]);

  return (
    <div className="flex h-full w-full overflow-x-auto relative">
      {/* Toast Notification Banner */}
      {notification && (
        <div
          className={`absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2 ${
            notification.type === "success"
              ? "bg-[#326B53] text-white border-[#275340]"
              : notification.type === "error"
              ? "bg-[#B3423E] text-white border-[#8E3431]"
              : "bg-[#29241F] text-white border-[#1B1815]"
          }`}
        >
          {notification.type === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-300" />}
          {notification.type === "error" && <AlertCircle className="w-4 h-4 text-rose-300" />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* CENTER REGION: Product Catalog & Browsing */}
      <section className="flex-1 flex flex-col h-full overflow-hidden border-r border-[#E8E2D9] min-w-[480px]">
        {/* Top Header & Search Bar */}
        <header className="p-6 pb-4 bg-white border-b border-[#E8E2D9]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Left: Branding & Page Name */}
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
                Point of Sale
              </h1>
            </div>

            {/* Right: Search & Account Dropdown */}
            <div className="flex items-center gap-3">
              <div className="relative w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#716B63]" />
                <input
                  type="text"
                  placeholder="Search coffee, drinks, pastries..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#716B63] focus:outline-none focus:border-[#76513B] transition-colors"
                />
              </div>

              {/* Discreet Account / Workspace Dropdown */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsDropdownOpen((prev) => !prev)}
                  title={currentUser?.email || "Account & Workspaces"}
                  className="flex items-center gap-1.5 p-1.5 rounded-xl border border-[#E8E2D9] bg-[#FAF9F6] hover:bg-[#F2EEE9] text-[#716B63] hover:text-[#29241F] transition-colors focus:outline-none focus:ring-2 focus:ring-[#76513B]/20 cursor-pointer"
                  aria-haspopup="true"
                  aria-expanded={isDropdownOpen}
                  aria-label="Account and workspace options"
                >
                  <div className="w-6 h-6 rounded-lg bg-[#76513B] text-white flex items-center justify-center">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#716B63] transition-transform duration-150 ${
                      isDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isDropdownOpen && (
                  <div
                    className="absolute right-0 top-full mt-2 w-52 bg-white rounded-xl shadow-lg border border-[#E8E2D9] py-1.5 z-50 origin-top-right transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] animate-in fade-in zoom-in-95"
                    role="menu"
                  >
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#A0988E]">
                      Switch workspace
                    </div>
                    <Link
                      href="/pos"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex items-center justify-between px-3 py-1.5 text-xs font-medium text-[#29241F] hover:bg-[#F7F5F0] rounded-lg mx-1 transition-colors"
                      role="menuitem"
                    >
                      <span className="flex items-center gap-2">
                        <Coffee className="w-3.5 h-3.5 text-[#76513B]" />
                        <span>Point of Sale</span>
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#326B53]" />
                    </Link>
                    <Link
                      href="/kitchen"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] rounded-lg mx-1 transition-colors"
                      role="menuitem"
                    >
                      <ChefHat className="w-3.5 h-3.5 text-[#716B63]" />
                      <span>Kitchen</span>
                    </Link>
                    <Link
                      href="/dashboard"
                      onClick={() => setIsDropdownOpen(false)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] rounded-lg mx-1 transition-colors"
                      role="menuitem"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-[#716B63]" />
                      <span>Management</span>
                    </Link>

                    <div className="my-1 border-t border-[#F2EEE9]" />

                    <button
                      type="button"
                      onClick={() => {
                        setIsDropdownOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#716B63] hover:text-[#B3423E] hover:bg-[#FFF5F5] rounded-lg mx-1 transition-colors cursor-pointer text-left"
                      role="menuitem"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-2 mt-5 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setActiveCategorySlug("all")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                activeCategorySlug === "all"
                  ? "bg-[#76513B] text-white shadow-sm"
                  : "bg-[#F7F5F0] text-[#716B63] hover:text-[#29241F] hover:bg-[#EAE4DC]"
              }`}
            >
              All
            </button>
            {categories.map((cat) => {
              const isSelected = activeCategorySlug === cat.slug;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategorySlug(cat.slug)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                    isSelected
                      ? "bg-[#76513B] text-white shadow-sm"
                      : "bg-[#F7F5F0] text-[#716B63] hover:text-[#29241F] hover:bg-[#EAE4DC]"
                  }`}
                >
                  {getCategoryDisplayLabel(cat.name, cat.slug)}
                </button>
              );
            })}
          </div>
        </header>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#F7F5F0]">
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-center">
              <ShoppingBag className="w-10 h-10 text-[#716B63] mb-2 stroke-[1.5]" />
              <p className="text-sm font-semibold text-[#29241F]">No products found</p>
              <p className="text-xs text-[#716B63]">Try adjusting your search or category filter</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredProducts.map((product, idx) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onSelect={handleSelectProduct}
                  priority={idx < 4}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT REGION: Current Order & Immediate Checkout */}
      <aside className="w-[380px] shrink-0 bg-white h-full flex flex-col justify-between select-none">
        {/* Order Header & Options */}
        <div className="p-5 border-b border-[#E8E2D9]">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-serif text-xl font-normal text-[#29241F] leading-tight">
                Current Order
              </h2>
            </div>
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-xs text-[#B3423E] hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {/* Dine-In vs Takeaway Selector */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#F7F5F0] p-1 rounded-xl border border-[#E8E2D9] mb-3">
            <button
              type="button"
              onClick={() => {
                setOrderType("dine_in");
                setTableNumber(lastTableNumber || "T-01");
              }}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                orderType === "dine_in"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Dine-In
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderType("takeaway");
                setTableNumber("");
              }}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                orderType === "takeaway"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Takeaway
            </button>
          </div>

          {/* Table & Customer Fields */}
          {orderType === "dine_in" ? (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[11px] font-medium text-[#716B63] block mb-1">
                  Table
                </label>
                <select
                  value={tableNumber || lastTableNumber}
                  onChange={(e) => {
                    setTableNumber(e.target.value);
                    setLastTableNumber(e.target.value);
                  }}
                  className="w-full py-1.5 px-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] font-semibold text-xs focus:outline-none focus:border-[#76513B]"
                >
                  <option value="T-01">Table 01</option>
                  <option value="T-02">Table 02</option>
                  <option value="T-03">Table 03</option>
                  <option value="T-04">Table 04</option>
                  <option value="T-05">Table 05</option>
                  <option value="T-06">Table 06</option>
                  <option value="Bar-1">Bar Stool 1</option>
                  <option value="Bar-2">Bar Stool 2</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#716B63] block mb-1">
                  Customer name
                </label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full py-1.5 px-2.5 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] text-xs focus:outline-none focus:border-[#76513B]"
                />
              </div>
            </div>
          ) : (
            <div className="text-xs">
              <label className="text-[11px] font-medium text-[#716B63] block mb-1">
                Customer name
              </label>
              <input
                type="text"
                placeholder="Optional"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] text-xs focus:outline-none focus:border-[#76513B]"
              />
            </div>
          )}

          <div className="mt-2">
            <input
              type="text"
              placeholder="Special instructions…"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B]"
            />
          </div>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#716B63]">
              <div className="w-9 h-9 rounded-full bg-[#F7F5F0] border border-[#E8E2D9] flex items-center justify-center mb-2.5">
                <ShoppingBag className="w-4 h-4 text-[#A0988E] stroke-[1.5]" />
              </div>
              <p className="text-xs font-semibold text-[#29241F]">Your order is empty</p>
              <p className="text-[11px] text-[#A0988E] mt-0.5">
                Select an item to get started
              </p>
            </div>
          ) : (
            cart.map((item, idx) => (
              <div
                key={`${item.product.id}-${idx}`}
                className="p-3 rounded-xl border border-[#E8E2D9] bg-[#FAF9F6] flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-serif text-sm font-normal text-[#29241F] leading-tight">
                      {item.product.name}
                    </h4>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {item.selectedSize && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E8E2D9] text-[#716B63]">
                          {item.selectedSize}
                        </span>
                      )}
                      {item.selectedAddons && item.selectedAddons.length > 0 &&
                        item.selectedAddons.map((addonId) => {
                          const addonObj = item.product.addons?.find((a) => a.id === addonId);
                          const name = addonObj?.name || addonId;
                          return (
                            <span
                              key={addonId}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E8E2D9] text-[#76513B] font-medium"
                            >
                              {name}
                            </span>
                          );
                        })}
                    </div>
                  </div>
                  <span className="tabular-nums text-xs font-semibold text-[#29241F]">
                    {formatPaise(item.subtotalPaise)}
                  </span>
                </div>

                {item.notes && (
                  <p className="text-[10px] italic text-[#716B63] bg-white px-2 py-1 rounded border border-[#E8E2D9]">
                    &quot;{item.notes}&quot;
                  </p>
                )}

                {/* Quantity Control Buttons */}
                <div className="flex items-center justify-between pt-1 border-t border-[#F0EBE3]">
                  <span className="text-[11px] text-[#716B63] tabular-nums">
                    {formatPaise(item.unitPricePaise)} each
                  </span>
                  <div className="flex items-center gap-1.5 bg-white rounded-lg p-0.5 border border-[#E8E2D9]">
                    <button
                      onClick={() => updateCartQuantity(idx, item.quantity - 1)}
                      className="w-5 h-5 flex items-center justify-center rounded text-[#716B63] hover:text-[#B3423E] hover:bg-[#F7F5F0] active:scale-90 transition-transform duration-100 cursor-pointer"
                      title="Decrease quantity"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center tabular-nums text-xs font-semibold text-[#29241F]">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateCartQuantity(idx, item.quantity + 1)}
                      className="w-5 h-5 flex items-center justify-center rounded text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] active:scale-90 transition-transform duration-100 cursor-pointer"
                      title="Increase quantity"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Order Totals & Instant Checkout */}
        <div className="p-5 border-t border-[#E8E2D9] bg-[#FAF9F6]">
          {/* Paired Calculations (Integer Paise, Inclusive 5% GST Breakdown) */}
          <div className="space-y-1.5 text-xs text-[#716B63] mb-4">
            <div className="flex justify-between items-center">
              <span>Subtotal</span>
              <span className="tabular-nums font-medium text-[#29241F]">
                {formatPaise(displayedSubtotalPaise, true)}
              </span>
            </div>
            <div className="flex justify-between items-center text-[#716B63]">
              <span>GST (5%)</span>
              <span className="tabular-nums font-medium text-[#716B63]">
                {formatPaise(cartTaxPaise, true)}
              </span>
            </div>
            <div className="flex justify-between items-baseline pt-2 border-t border-[#E8E2D9]">
              <span className="font-serif text-base font-normal text-[#29241F]">Total</span>
              <span className="tabular-nums text-base font-semibold text-[#76513B]">
                {formatPaise(cartTotalPaise, true)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="mb-3">
            <div className="text-[11px] font-medium text-[#716B63] mb-1.5">
              Payment method
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentMethod("upi")}
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all cursor-pointer ${
                  paymentMethod === "upi"
                    ? "bg-[#76513B] text-white border-[#76513B] shadow-xs"
                    : "bg-white text-[#716B63] border-[#E8E2D9] hover:bg-[#F7F5F0]"
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>UPI</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("card")}
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all cursor-pointer ${
                  paymentMethod === "card"
                    ? "bg-[#76513B] text-white border-[#76513B] shadow-xs"
                    : "bg-white text-[#716B63] border-[#E8E2D9] hover:bg-[#F7F5F0]"
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Card</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("cash")}
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all cursor-pointer ${
                  paymentMethod === "cash"
                    ? "bg-[#76513B] text-white border-[#76513B] shadow-xs"
                    : "bg-white text-[#716B63] border-[#E8E2D9] hover:bg-[#F7F5F0]"
                }`}
              >
                <Banknote className="w-4 h-4" />
                <span>Cash</span>
              </button>
            </div>
          </div>

          {/* Place & Pay Order Button */}
          <button
            type="button"
            disabled={cart.length === 0 || isSubmitting}
            onClick={() => submitOrder(paymentMethod)}
            className="w-full bg-[#76513B] hover:bg-[#5E3F2D] disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Clock className="w-4 h-4 animate-spin" />
                <span>Processing Order...</span>
              </>
            ) : (
              <span>Place &amp; Pay</span>
            )}
          </button>
        </div>
      </aside>

      {/* Premium Product Detail Popup Modal */}
      <ProductModal
        product={selectedProduct}
        onClose={handleCloseModal}
        onAddToCart={addToCart}
      />
    </div>
  );
}
