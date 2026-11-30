"use client";

import { useState } from "react";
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
    notes?: string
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
    notes?: string
  ) => void;
}) {
  const defaultSize = product.sizes?.find((s) => s.isDefault)?.label || product.sizes?.[0]?.label;
  const [selectedSize, setSelectedSize] = useState<string | undefined>(defaultSize);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");

  const toggleAddon = (addonId: string) => {
    setSelectedAddons((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  let currentUnitPricePaise = product.pricePaise;
  if (selectedSize && product.sizes) {
    const sizeObj = product.sizes.find((s) => s.label === selectedSize);
    if (sizeObj) currentUnitPricePaise = Math.round(currentUnitPricePaise * sizeObj.priceMultiplier);
  }
  if (selectedAddons.length > 0 && product.addons) {
    const addonsCost = selectedAddons.reduce((sum, addonId) => {
      const addon = product.addons?.find((a) => a.id === addonId);
      return sum + (addon ? addon.pricePaise : 0);
    }, 0);
    currentUnitPricePaise += addonsCost;
  }

  const currentTotalPaise = currentUnitPricePaise * quantity;

  const handleAdd = () => {
    onAddToCart(product, quantity, selectedSize, selectedAddons, notes.trim() || undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/40 backdrop-blur-sm transition-opacity duration-200">
      <div
        className="relative w-full max-w-2xl bg-[#FFFFFF] rounded-2xl shadow-2xl border border-[#E8E2D9] overflow-hidden flex flex-col md:flex-row transform transition-all duration-200 animate-in fade-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#29241F] flex items-center justify-center shadow-md transition-all hover:scale-105 border border-[#E8E2D9]"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Visual Product Image Panel */}
        <div className="md:w-5/12 relative h-56 md:h-auto bg-[#F7F5F0] overflow-hidden flex items-center justify-center p-6">
          <div className="relative w-full h-full min-h-[200px] rounded-xl overflow-hidden shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-full object-cover transform hover:scale-105 transition-transform duration-500"
            />
          </div>
        </div>

        {/* Product Customization Panel */}
        <div className="md:w-7/12 p-6 flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#A15D16]">
              Handcrafted Recipe
            </div>
            <h2 className="font-serif text-2xl font-normal text-[#29241F] mt-1 leading-snug">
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
                    Select Size
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {product.sizes.map((size) => {
                      const isSelected = selectedSize === size.label;
                      return (
                        <button
                          key={size.label}
                          type="button"
                          onClick={() => setSelectedSize(size.label)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                            isSelected
                              ? "bg-[#76513B] text-white border-[#76513B] shadow-sm"
                              : "bg-[#F7F5F0] text-[#29241F] border-[#E8E2D9] hover:border-[#76513B]"
                          }`}
                        >
                          {size.label}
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
                      return (
                        <label
                          key={addon.id}
                          onClick={() => toggleAddon(addon.id)}
                          className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                            isChecked
                              ? "bg-[#F7F5F0] border-[#76513B] text-[#29241F]"
                              : "bg-white border-[#E8E2D9] text-[#716B63] hover:bg-[#FAF9F6]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center border ${
                                isChecked ? "bg-[#76513B] border-[#76513B] text-white" : "border-[#D8D1C7]"
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span>{addon.name}</span>
                          </div>
                          <span className="font-semibold text-[#29241F]">
                            +{formatPaise(addon.pricePaise)}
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
                  Barista Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Extra hot, less sweet, dash of cinnamon..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B]"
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
                className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#29241F] hover:bg-[#E8E2D9] transition-colors border border-[#E8E2D9]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-6 text-center text-sm font-bold font-mono text-[#29241F]">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#29241F] hover:bg-[#E8E2D9] transition-colors border border-[#E8E2D9]"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Add Button with Paired Price */}
            <button
              type="button"
              onClick={handleAdd}
              className="flex-1 bg-[#76513B] hover:bg-[#5E3F2D] text-white py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-between shadow-sm transition-all hover:shadow active:scale-[0.99]"
            >
              <span>Add to Order</span>
              <span className="font-mono text-xs bg-white/20 px-2 py-0.5 rounded">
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
