"use client";

import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { X, Plus, Minus, Check } from "lucide-react";
import { Product } from "../views/mock-data";
import { formatPaise } from "@/lib/currency";

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (
    product: Product,
    quantity: number,
    selectedSize?: string,
    selectedAddons?: string[],
    notes?: string,
    customizationOptionIds?: string[],
    unitPricePaise?: number
  ) => void;
}

function ProductModalContent({
  product,
  onClose,
  onAddToCart,
}: {
  product: Product;
  onClose: () => void;
  onAddToCart: (
    product: Product,
    quantity: number,
    selectedSize?: string,
    selectedAddons?: string[],
    notes?: string,
    customizationOptionIds?: string[],
    unitPricePaise?: number
  ) => void;
}) {
  const defaultSizeObj = product.sizes?.find((s) => s.isDefault) || product.sizes?.[0];
  const [selectedSize, setSelectedSize] = useState<string | undefined>(defaultSizeObj?.label);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [isClosing, setIsClosing] = useState(false);

  const handleRequestClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 180);
  }, [isClosing, onClose]);

  // Keyboard Escape listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleRequestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRequestClose]);

  const toggleAddon = (addonId: string) => {
    setSelectedAddons((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  // Find active size option object
  const activeSize = product.sizes?.find((s) => s.label === selectedSize);
  const sizeSurchargePaise = activeSize?.priceAdjustmentPaise ?? 0;

  // Calculate sum of active addon surcharges
  const activeAddons = (product.addons || []).filter((a) => selectedAddons.includes(a.id));
  const addonsSurchargePaise = activeAddons.reduce(
    (sum, a) => sum + (a.priceAdjustmentPaise ?? a.pricePaise ?? 0),
    0
  );

  // Authoritative base unit price + selected option surcharges
  const currentUnitPricePaise = product.pricePaise + sizeSurchargePaise + addonsSurchargePaise;
  const currentTotalPaise = currentUnitPricePaise * quantity;

  // Collect structured customization option IDs
  const customizationOptionIds: string[] = [];
  if (activeSize?.id) {
    customizationOptionIds.push(activeSize.id);
  }
  for (const addon of activeAddons) {
    if (addon.id) {
      customizationOptionIds.push(addon.id);
    }
  }

  const handleAdd = () => {
    onAddToCart(
      product,
      quantity,
      selectedSize,
      selectedAddons,
      notes.trim() || undefined,
      customizationOptionIds,
      currentUnitPricePaise
    );
    handleRequestClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={handleRequestClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/40 backdrop-blur-sm transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
        isClosing ? "opacity-0 pointer-events-none" : "opacity-100 animate-in fade-in duration-200"
      }`}
    >
      <div
        className={`relative w-full max-w-2xl bg-[#FFFFFF] rounded-2xl shadow-2xl border border-[#E8E2D9] overflow-hidden flex flex-col md:flex-row transform transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          isClosing
            ? "scale-[0.96] opacity-0 translate-y-1"
            : "scale-100 opacity-100 translate-y-0 animate-in fade-in zoom-in-95 duration-200"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={handleRequestClose}
          aria-label="Close dialog"
          className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#29241F] flex items-center justify-center shadow-md transition-all hover:scale-105 active:scale-95 border border-[#E8E2D9] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Visual Product Image Panel */}
        <div className="md:w-5/12 relative h-56 md:h-auto bg-[#F7F5F0] overflow-hidden flex items-center justify-center p-6">
          <div className="relative w-full h-full min-h-[200px] rounded-xl overflow-hidden shadow-sm">
            <Image
              src={product.image}
              alt={product.name}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 320px"
              className="object-cover transform hover:scale-105 transition-transform duration-500"
            />
          </div>
        </div>

        {/* Product Customization Panel */}
        <div className="md:w-7/12 p-6 flex flex-col justify-between">
          <div>
            <h2 id="product-modal-title" className="font-serif text-2xl font-normal text-[#29241F] leading-snug">
              {product.name}
            </h2>
            <p className="text-xs text-[#716B63] mt-2 leading-relaxed">
              {product.description}
            </p>

            <div className="mt-4 pt-4 border-t border-[#F2EEE9]">
              {/* Sizes selection if available */}
              {product.sizes && product.sizes.length > 0 && (
                <div className="mb-4">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#716B63] block mb-2">
                    Size
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {product.sizes.map((size) => {
                      const isSelected = selectedSize === size.label;
                      const surcharge = size.priceAdjustmentPaise ?? 0;
                      return (
                        <button
                          key={size.label}
                          type="button"
                          onClick={() => setSelectedSize(size.label)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                            isSelected
                              ? "bg-[#76513B] text-white border-[#76513B] shadow-sm"
                              : "bg-[#F7F5F0] text-[#29241F] border-[#E8E2D9] hover:border-[#76513B]"
                          }`}
                        >
                          <span>{size.label}</span>
                          {surcharge > 0 && (
                            <span className={`ml-1.5 text-[11px] tabular-nums ${isSelected ? "text-white/80" : "text-[#76513B]"}`}>
                              +{formatPaise(surcharge)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Addons selection if available */}
              {product.addons && product.addons.length > 0 && (
                <div className="mb-4">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#716B63] block mb-2">
                    Add-ons & Substitutions
                  </label>
                  <div className="space-y-1.5">
                    {product.addons.map((addon) => {
                      const isChecked = selectedAddons.includes(addon.id);
                      const surcharge = addon.priceAdjustmentPaise ?? addon.pricePaise ?? 0;
                      return (
                        <label
                          key={addon.id}
                          onClick={() => toggleAddon(addon.id)}
                          className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all duration-150 active:scale-[0.99] ${
                            isChecked
                              ? "bg-[#F7F5F0] border-[#76513B] text-[#29241F]"
                              : "bg-white border-[#E8E2D9] text-[#716B63] hover:bg-[#FAF9F6]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center border transition-colors duration-150 ${
                                isChecked ? "bg-[#76513B] border-[#76513B] text-white" : "border-[#D8D1C7]"
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span>{addon.name}</span>
                          </div>
                          <span className="text-[10px] font-semibold text-[#76513B] bg-[#F7F5F0] px-2 py-0.5 rounded border border-[#E8E2D9] tabular-nums">
                            {surcharge > 0 ? `+${formatPaise(surcharge)}` : "Included"}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Custom Order Notes */}
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-[#716B63] block mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  placeholder="Any special instructions?"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B] transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Footer: Quantity and Confirm Action */}
          <div className="mt-6 pt-4 border-t border-[#F2EEE9] flex items-center justify-between gap-4">
            {/* Quantity Controls */}
            <div className="flex items-center gap-2 bg-[#F7F5F0] rounded-xl p-1 border border-[#E8E2D9]">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#29241F] hover:bg-[#E8E2D9] active:scale-90 transition-transform duration-100 border border-[#E8E2D9] cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-6 text-center text-sm font-bold font-sans tabular-nums text-[#29241F]">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#29241F] hover:bg-[#E8E2D9] active:scale-90 transition-transform duration-100 border border-[#E8E2D9] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Add Button with Paired Price */}
            <button
              type="button"
              onClick={handleAdd}
              className="flex-1 bg-[#76513B] hover:bg-[#5E3F2D] active:scale-[0.99] text-white py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-between shadow-sm transition-all duration-150 hover:shadow cursor-pointer"
            >
              <span>Add to Order</span>
              <span className="font-sans tabular-nums text-xs bg-white/20 px-2 py-0.5 rounded">
                {formatPaise(currentTotalPaise)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductModal(props: ProductModalProps) {
  if (!props.product) return null;
  return <ProductModalContent key={props.product.id} product={props.product} onClose={props.onClose} onAddToCart={props.onAddToCart} />;
}
