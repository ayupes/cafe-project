"use client";

import { useState } from "react";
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
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { ProductModal } from "@/features/pos/components/product-modal";
import { Product } from "@/features/pos/views/mock-data";
import { formatPaise } from "@/lib/currency";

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
    isLiveBackendConnected,
    notification,
    addToCart,
    updateCartQuantity,
    clearCart,
    cartSubtotalPaise,
    cartTaxPaise,
    cartTotalPaise,
    submitOrder,
  } = useKovaStore();

  const [activeCategorySlug, setActiveCategorySlug] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "card" | "cash">("upi");

  // Flatten all products
  const allProducts = categories.flatMap((cat) => cat.products);

  // Filter products by category and search
  const filteredProducts = allProducts.filter((product) => {
    const matchesCategory =
      activeCategorySlug === "all" ||
      categories.find((c) => c.slug === activeCategorySlug)?.products.some((p) => p.id === product.id);
    const matchesSearch =
      product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      product.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="flex h-full w-full overflow-hidden relative">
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
      <section className="flex-1 flex flex-col h-full overflow-hidden border-r border-[#E8E2D9]">
        {/* Top Header & Search Bar */}
        <header className="p-6 pb-4 bg-white border-b border-[#E8E2D9]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
                  KOVA Serve
                </h1>
                {isLiveBackendConnected ? (
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#326B53]/10 text-[#326B53] border border-[#326B53]/30">
                    Live API Connected
                  </span>
                ) : (
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#A15D16]/10 text-[#A15D16] border border-[#A15D16]/30">
                    Local Verified Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-[#716B63] mt-0.5">
                High-velocity point-of-sale and beverage configuration
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#716B63]" />
              <input
                type="text"
                placeholder="Search coffee, drinks, pastries..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#716B63] focus:outline-none focus:border-[#76513B] transition-colors"
              />
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-2 mt-5 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setActiveCategorySlug("all")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                activeCategorySlug === "all"
                  ? "bg-[#76513B] text-white shadow-sm"
                  : "bg-[#F7F5F0] text-[#716B63] hover:text-[#29241F] hover:bg-[#EAE4DC]"
              }`}
            >
              All Items ({allProducts.length})
            </button>
            {categories.map((cat) => {
              const isSelected = activeCategorySlug === cat.slug;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategorySlug(cat.slug)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    isSelected
                      ? "bg-[#76513B] text-white shadow-sm"
                      : "bg-[#F7F5F0] text-[#716B63] hover:text-[#29241F] hover:bg-[#EAE4DC]"
                  }`}
                >
                  {cat.name} ({cat.products.length})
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
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  onClick={() => setSelectedProduct(product)}
                  className="group bg-white rounded-2xl border border-[#E8E2D9] p-3 shadow-xs hover:shadow-md hover:border-[#76513B]/40 transition-all duration-200 cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    {/* Product Image */}
                    <div className="relative w-full aspect-4/3 rounded-xl overflow-hidden bg-[#F7F5F0] mb-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-[11px] font-mono font-semibold text-white">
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

                  <div className="mt-3 pt-2.5 border-t border-[#F2EEE9] flex items-center justify-between text-xs">
                    <span className="text-[10px] text-[#326B53] font-medium flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#326B53]" />
                      Ready to brew
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedProduct(product);
                      }}
                      className="w-7 h-7 rounded-lg bg-[#F7F5F0] group-hover:bg-[#76513B] text-[#716B63] group-hover:text-white flex items-center justify-center transition-colors"
                      title="Customize & Add"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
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
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#716B63]">
                Register #01
              </span>
              <h2 className="font-serif text-xl font-normal text-[#29241F] leading-tight">
                Current Ticket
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
              onClick={() => setOrderType("dine_in")}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                orderType === "dine_in"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Dine-In
            </button>
            <button
              type="button"
              onClick={() => setOrderType("takeaway")}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                orderType === "takeaway"
                  ? "bg-white text-[#29241F] shadow-xs"
                  : "text-[#716B63] hover:text-[#29241F]"
              }`}
            >
              Takeaway
            </button>
          </div>

          {/* Table & Customer Fields */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            {orderType === "dine_in" ? (
              <div>
                <label className="text-[10px] uppercase font-semibold text-[#716B63] block mb-1">
                  Table No.
                </label>
                <select
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  className="w-full py-1.5 px-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] font-semibold focus:outline-none focus:border-[#76513B]"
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
            ) : (
              <div>
                <label className="text-[10px] uppercase font-semibold text-[#716B63] block mb-1">
                  Packaging
                </label>
                <div className="py-1.5 px-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] font-semibold text-xs">
                  Recyclable Bag
                </div>
              </div>
            )}

            <div>
              <label className="text-[10px] uppercase font-semibold text-[#716B63] block mb-1">
                Guest Name
              </label>
              <input
                type="text"
                placeholder="e.g. Rohan"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full py-1.5 px-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] focus:outline-none focus:border-[#76513B]"
              />
            </div>
          </div>

          <div className="mt-2">
            <input
              type="text"
              placeholder="Order ticket instructions (e.g. Rush, VIP, Table by window)..."
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              className="w-full text-xs py-1.5 px-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B]"
            />
          </div>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#716B63]">
              <div className="w-12 h-12 rounded-full bg-[#F7F5F0] border border-[#E8E2D9] flex items-center justify-center mb-2">
                <ShoppingBag className="w-5 h-5 text-[#A0988E]" />
              </div>
              <p className="text-sm font-semibold text-[#29241F]">No items selected</p>
              <p className="text-xs text-[#716B63] mt-1 max-w-[200px]">
                Tap any product on the menu to customize and start this order.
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
                      {item.selectedAddons && item.selectedAddons.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E8E2D9] text-[#76513B] font-medium">
                          +{item.selectedAddons.length} add-on
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#29241F]">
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
                  <span className="text-[11px] text-[#716B63]">
                    {formatPaise(item.unitPricePaise)} each
                  </span>
                  <div className="flex items-center gap-1.5 bg-white rounded-lg p-0.5 border border-[#E8E2D9]">
                    <button
                      onClick={() => updateCartQuantity(idx, item.quantity - 1)}
                      className="w-5 h-5 flex items-center justify-center rounded text-[#716B63] hover:text-[#B3423E] hover:bg-[#F7F5F0]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center font-mono text-xs font-semibold text-[#29241F]">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateCartQuantity(idx, item.quantity + 1)}
                      className="w-5 h-5 flex items-center justify-center rounded text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0]"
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
          {/* Paired Calculations (Integer Paise) */}
          <div className="space-y-1.5 text-xs text-[#716B63] mb-4">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-mono font-medium text-[#29241F]">
                {formatPaise(cartSubtotalPaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GST (5% Authoritative)</span>
              <span className="font-mono font-medium text-[#29241F]">
                {formatPaise(cartTaxPaise)}
              </span>
            </div>
            <div className="flex justify-between text-sm font-bold text-[#29241F] pt-2 border-t border-[#E8E2D9]">
              <span className="font-serif">Total Due</span>
              <span className="font-mono text-base text-[#76513B]">
                {formatPaise(cartTotalPaise)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="mb-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#716B63] mb-1.5">
              Select Tender Method
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentMethod("upi")}
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all ${
                  paymentMethod === "upi"
                    ? "bg-[#76513B] text-white border-[#76513B] shadow-xs"
                    : "bg-white text-[#716B63] border-[#E8E2D9] hover:bg-[#F7F5F0]"
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>UPI QR</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("card")}
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all ${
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
                className={`py-2 px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition-all ${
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
            className="w-full bg-[#76513B] hover:bg-[#5E3F2D] disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99]"
          >
            {isSubmitting ? (
              <>
                <Clock className="w-4 h-4 animate-spin" />
                <span>Dispatching Order...</span>
              </>
            ) : (
              <>
                <span>Complete & Dispatch</span>
                <span className="font-mono text-xs bg-white/20 px-2 py-0.5 rounded">
                  {formatPaise(cartTotalPaise)}
                </span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Premium Product Detail Popup Modal */}
      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addToCart}
      />
    </div>
  );
}
