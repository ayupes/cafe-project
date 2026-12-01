"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Plus,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import { WorkspaceDropdown } from "@/components/workspace-dropdown";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { Ingredient } from "@/features/pos/views/mock-data";
import { formatPaise } from "@/lib/currency";

type StockStatus = "out_of_stock" | "low_stock" | "in_stock";
type RestockInputUnit = "L" | "ml" | "kg" | "g" | "unit";

const STATUS_RANK: Record<StockStatus, number> = {
  out_of_stock: 0,
  low_stock: 1,
  in_stock: 2,
};

function getStockStatus(ing: Ingredient): StockStatus {
  if (ing.currentStock <= 0) return "out_of_stock";
  if (ing.currentStock <= ing.reorderThreshold) return "low_stock";
  return "in_stock";
}

function formatMetricDecimal(value: number): string {
  // Exact up to 3 decimal places without trailing zeros or misleading 1-decimal rounding
  const fixed = Number(value.toFixed(3));
  return fixed.toLocaleString(undefined, { maximumFractionDigits: 3 });
}

export function formatMetricQuantity(amount: number, unit: string): string {
  if (unit === "ml") {
    if (amount >= 1000) {
      return `${formatMetricDecimal(amount / 1000)} L`;
    }
    return `${amount.toLocaleString()} ml`;
  }
  if (unit === "g") {
    if (amount >= 1000) {
      return `${formatMetricDecimal(amount / 1000)} kg`;
    }
    return `${amount.toLocaleString()} g`;
  }
  if (unit === "unit") {
    return `${amount.toLocaleString()} ${amount === 1 ? "unit" : "units"}`;
  }
  return `${amount.toLocaleString()} ${unit}`;
}

export function formatUnitCost(costPerUnitPaise: number, unit: string): string {
  if (unit === "ml") {
    return `${formatPaise(costPerUnitPaise * 1000)}/L`;
  }
  if (unit === "g") {
    return `${formatPaise(costPerUnitPaise * 1000)}/kg`;
  }
  if (unit === "unit") {
    return `${formatPaise(costPerUnitPaise)}/unit`;
  }
  return `${formatPaise(costPerUnitPaise)}/${unit}`;
}

function getDefaultInputUnit(baseUnit: string): RestockInputUnit {
  if (baseUnit === "ml") return "L";
  if (baseUnit === "g") return "kg";
  return "unit";
}

function getAvailableInputUnits(baseUnit: string): RestockInputUnit[] {
  if (baseUnit === "ml") return ["L", "ml"];
  if (baseUnit === "g") return ["kg", "g"];
  return ["unit"];
}

function getDefaultQuantityText(inputUnit: RestockInputUnit): string {
  if (inputUnit === "L" || inputUnit === "kg") return "5";
  if (inputUnit === "ml" || inputUnit === "g") return "500";
  return "20";
}

export function parseRestockQuantity(
  rawText: string,
  inputUnit: RestockInputUnit
): { baseQuantity: number | null; error: string | null } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { baseQuantity: null, error: "Enter a quantity to add" };
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { baseQuantity: null, error: "Enter a valid positive number" };
  }

  const isScaled = inputUnit === "L" || inputUnit === "kg";
  const decimalPart = trimmed.split(".")[1] || "";
  if (isScaled && decimalPart.length > 3) {
    return {
      baseQuantity: null,
      error: `Use at most 3 decimal places for ${inputUnit}`,
    };
  }
  if (!isScaled && decimalPart.length > 0) {
    const unitLabel = inputUnit === "unit" ? "units" : inputUnit;
    return {
      baseQuantity: null,
      error: `Enter a whole number of ${unitLabel}`,
    };
  }

  const multiplier = isScaled ? 1000 : 1;
  const baseQuantity = Math.round(Number(trimmed) * multiplier);
  if (!Number.isSafeInteger(baseQuantity) || baseQuantity <= 0) {
    return { baseQuantity: null, error: "Quantity must be greater than zero" };
  }

  return { baseQuantity, error: null };
}

function getStatusBadgeMeta(status: StockStatus) {
  switch (status) {
    case "out_of_stock":
      return {
        label: "Out of Stock",
        Icon: XCircle,
        className: "bg-[#FDF3F2] text-[#A83834] border-[#EBCBC9]",
      };
    case "low_stock":
      return {
        label: "Low Stock",
        Icon: AlertTriangle,
        className: "bg-[#FEF6EC] text-[#9A5B13] border-[#F0D9B5]",
      };
    case "in_stock":
      return {
        label: "In Stock",
        Icon: CheckCircle2,
        className: "bg-[#EEF5F1] text-[#2B614B] border-[#C9E0D4]",
      };
  }
}

export default function InventoryPage() {
  const { ingredients, restockItem, notification, fetchInventory, currentUser } =
    useKovaStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [allowIngredientSelect, setAllowIngredientSelect] = useState(false);
  const [selectedIngredientId, setSelectedIngredientId] = useState<string>("");
  const [inputUnit, setInputUnit] = useState<RestockInputUnit>("L");
  const [quantityText, setQuantityText] = useState<string>("5");
  const [restockReason, setRestockReason] = useState<string>("Shipment arrival");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recentlyRestockedId, setRecentlyRestockedId] = useState<string | null>(null);

  const fetchedRef = useRef(false);
  const attemptKeyRef = useRef<string>("");

  useEffect(() => {
    if (!currentUser || fetchedRef.current) return;
    fetchedRef.current = true;
    void fetchInventory();
  }, [currentUser, fetchInventory]);

  // Sort: Out of Stock -> Low Stock -> In Stock, stable alphabetical within each group
  const sortedIngredients = useMemo(() => {
    return [...ingredients].sort((a, b) => {
      const rankDiff = STATUS_RANK[getStockStatus(a)] - STATUS_RANK[getStockStatus(b)];
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    });
  }, [ingredients]);

  const activeIngredient = useMemo(
    () => ingredients.find((i) => i.id === selectedIngredientId) || null,
    [ingredients, selectedIngredientId]
  );

  const openRestockModal = useCallback(
    (ing: Ingredient, allowSelect: boolean) => {
      const defaultUnit = getDefaultInputUnit(ing.unit);
      setSelectedIngredientId(ing.id);
      setAllowIngredientSelect(allowSelect);
      setInputUnit(defaultUnit);
      setQuantityText(getDefaultQuantityText(defaultUnit));
      setRestockReason("Shipment arrival");
      setSubmitError(null);
      attemptKeyRef.current = `restock-${ing.id}-${Date.now()}`;
      setModalOpen(true);
    },
    []
  );

  const closeRestockModal = useCallback(() => {
    if (isSubmitting) return;
    setModalOpen(false);
    setSubmitError(null);
  }, [isSubmitting]);

  useEffect(() => {
    if (!modalOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeRestockModal();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, closeRestockModal]);

  const handleIngredientChange = (nextId: string) => {
    const nextIng = ingredients.find((i) => i.id === nextId);
    setSelectedIngredientId(nextId);
    setSubmitError(null);
    if (nextIng) {
      const defaultUnit = getDefaultInputUnit(nextIng.unit);
      setInputUnit(defaultUnit);
      setQuantityText(getDefaultQuantityText(defaultUnit));
      attemptKeyRef.current = `restock-${nextIng.id}-${Date.now()}`;
    }
  };

  const handleUnitToggle = (nextUnit: RestockInputUnit) => {
    if (nextUnit === inputUnit) return;
    setInputUnit(nextUnit);
    setSubmitError(null);
    // Convert current valid input cleanly between L <-> ml or kg <-> g
    const parsed = parseRestockQuantity(quantityText, inputUnit);
    if (parsed.baseQuantity !== null) {
      if (nextUnit === "L" || nextUnit === "kg") {
        setQuantityText(String(Number((parsed.baseQuantity / 1000).toFixed(3))));
      } else {
        setQuantityText(String(parsed.baseQuantity));
      }
    } else {
      setQuantityText(getDefaultQuantityText(nextUnit));
    }
  };

  const parsedInput = useMemo(
    () => parseRestockQuantity(quantityText, inputUnit),
    [quantityText, inputUnit]
  );

  const projectedStock =
    activeIngredient && parsedInput.baseQuantity !== null
      ? activeIngredient.currentStock + parsedInput.baseQuantity
      : null;

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIngredient || parsedInput.baseQuantity === null || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const result = await restockItem(
        activeIngredient.id,
        parsedInput.baseQuantity,
        restockReason.trim() || "Shipment arrival",
        attemptKeyRef.current
      );
      if (result.ok) {
        const updatedId = activeIngredient.id;
        setModalOpen(false);
        setRecentlyRestockedId(updatedId);
        setTimeout(() => {
          setRecentlyRestockedId((curr) => (curr === updatedId ? null : curr));
        }, 1800);
      } else {
        setSubmitError(result.error || "Unable to complete restock");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0] relative">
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

      {/* Header */}
      <header className="px-6 py-4 bg-white border-b border-[#E8E2D9] flex items-center justify-between gap-4 shrink-0">
        <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
          Inventory
        </h1>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={sortedIngredients.length === 0}
            onClick={() => {
              if (sortedIngredients.length > 0) {
                openRestockModal(sortedIngredients[0], true);
              }
            }}
            className="bg-[#76513B] hover:bg-[#5E3F2D] text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all duration-150 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Restock</span>
          </button>
          <WorkspaceDropdown activeWorkspace="dashboard" />
        </div>
      </header>

      {/* Content */}
      <div className="p-6 max-w-[1440px] w-full mx-auto">
        <div className="bg-white rounded-2xl border border-[#E8E2D9] overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-[#E8E2D9] flex items-center gap-2">
            <h2 className="font-serif text-base text-[#29241F]">Ingredients</h2>
            <span className="px-2 py-0.5 rounded-md bg-[#F7F5F0] border border-[#E8E2D9] text-[11px] font-semibold text-[#716B63] tabular-nums">
              {ingredients.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF9F6] border-b border-[#E8E2D9] text-[#716B63] font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-3.5 pl-6 pr-4">Ingredient</th>
                  <th className="py-3.5 px-4 text-right">Available</th>
                  <th className="py-3.5 px-4 text-right">Reorder At</th>
                  <th className="py-3.5 px-4 text-right">Unit Cost</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 pl-4 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EEE9]">
                {sortedIngredients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-xs text-[#716B63]"
                    >
                      Loading ingredients…
                    </td>
                  </tr>
                ) : (
                  sortedIngredients.map((ing) => {
                    const status = getStockStatus(ing);
                    const badge = getStatusBadgeMeta(status);
                    const StatusIcon = badge.Icon;
                    const isHighlighted = recentlyRestockedId === ing.id;

                    return (
                      <tr
                        key={ing.id}
                        className={`transition-colors duration-300 motion-reduce:transition-none ${
                          isHighlighted
                            ? "bg-[#EEF5F1]/70"
                            : "hover:bg-[#FAF9F6]"
                        }`}
                      >
                        <td className="py-3.5 pl-6 pr-4 font-semibold text-[#29241F]">
                          {ing.name}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-[#29241F]">
                          {formatMetricQuantity(ing.currentStock, ing.unit)}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[#716B63]">
                          {formatMetricQuantity(ing.reorderThreshold, ing.unit)}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[#716B63]">
                          {formatUnitCost(ing.costPerUnitPaise, ing.unit)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badge.className}`}
                          >
                            <StatusIcon className="w-3 h-3 shrink-0" />
                            <span>{badge.label}</span>
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 pr-6 text-right">
                          <button
                            type="button"
                            onClick={() => openRestockModal(ing, false)}
                            className="text-xs font-semibold text-[#76513B] hover:text-[#5E3F2D] hover:underline cursor-pointer"
                          >
                            Restock
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Restock Modal */}
      {modalOpen && activeIngredient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restock-modal-title"
          onClick={closeRestockModal}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 motion-reduce:animate-none"
        >
          <form
            onSubmit={handleConfirmRestock}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#E8E2D9] p-6 animate-in zoom-in-95 duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:animate-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="restock-modal-title"
                  className="font-serif text-xl text-[#29241F]"
                >
                  Restock Ingredient
                </h3>
                {!allowIngredientSelect && (
                  <p className="text-xs font-medium text-[#716B63] mt-0.5">
                    {activeIngredient.name}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeRestockModal}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              {allowIngredientSelect && (
                <div>
                  <label
                    htmlFor="restock-ingredient-select"
                    className="font-semibold text-[#29241F] block mb-1.5"
                  >
                    Ingredient
                  </label>
                  <select
                    id="restock-ingredient-select"
                    value={activeIngredient.id}
                    onChange={(e) => handleIngredientChange(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] font-medium focus:outline-none focus:border-[#76513B]"
                  >
                    {sortedIngredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({formatMetricQuantity(ing.currentStock, ing.unit)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Current & Projected Stock Summary */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E8E2D9]">
                <div>
                  <span className="text-[11px] text-[#716B63] block">
                    Current Available
                  </span>
                  <span className="text-sm font-semibold text-[#29241F] tabular-nums mt-0.5 block">
                    {formatMetricQuantity(
                      activeIngredient.currentStock,
                      activeIngredient.unit
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[#716B63] block">
                    After Restock
                  </span>
                  <span className="text-sm font-semibold text-[#2B614B] tabular-nums mt-0.5 block">
                    {projectedStock !== null
                      ? formatMetricQuantity(projectedStock, activeIngredient.unit)
                      : "—"}
                  </span>
                </div>
              </div>

              {/* Quantity Input with Metric Unit Switch */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="restock-quantity-input"
                    className="font-semibold text-[#29241F]"
                  >
                    Quantity to Add (
                    {inputUnit === "unit" ? "units" : inputUnit})
                  </label>

                  {getAvailableInputUnits(activeIngredient.unit).length > 1 && (
                    <div className="flex items-center gap-0.5 bg-[#F7F5F0] p-0.5 rounded-lg border border-[#E8E2D9]">
                      {getAvailableInputUnits(activeIngredient.unit).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => handleUnitToggle(u)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            inputUnit === u
                              ? "bg-white text-[#29241F] shadow-xs"
                              : "text-[#716B63] hover:text-[#29241F]"
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <input
                  id="restock-quantity-input"
                  type="text"
                  inputMode="decimal"
                  value={quantityText}
                  onChange={(e) => {
                    setQuantityText(e.target.value);
                    setSubmitError(null);
                  }}
                  placeholder={
                    inputUnit === "L" || inputUnit === "kg" ? "e.g. 5 or 1.5" : "e.g. 500"
                  }
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] tabular-nums font-medium focus:outline-none focus:border-[#76513B]"
                />

                {parsedInput.error && (
                  <p className="mt-1.5 text-[11px] text-[#A83834] font-medium">
                    {parsedInput.error}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="restock-reason-input"
                  className="font-semibold text-[#29241F] block mb-1.5"
                >
                  Note (optional)
                </label>
                <input
                  id="restock-reason-input"
                  type="text"
                  value={restockReason}
                  onChange={(e) => setRestockReason(e.target.value)}
                  placeholder="Shipment arrival"
                  className="w-full p-2.5 rounded-xl border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] focus:outline-none focus:border-[#76513B]"
                />
              </div>

              {submitError && (
                <div className="p-2.5 rounded-xl bg-[#FDF3F2] border border-[#EBCBC9] text-[11px] text-[#A83834] font-medium flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeRestockModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#716B63] hover:text-[#29241F] hover:bg-[#F7F5F0] border border-[#E8E2D9] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={parsedInput.baseQuantity === null || isSubmitting}
                className="bg-[#76513B] hover:bg-[#5E3F2D] text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSubmitting ? "Restocking…" : "Confirm Restock"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
