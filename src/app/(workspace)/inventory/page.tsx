"use client";

import { useState, useEffect } from "react";
import {
  Plus,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";
import { formatPaise } from "@/lib/currency";

export default function InventoryPage() {
  const { ingredients, restockItem, notification, fetchInventory } = useKovaStore();
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(null);
  const [restockAmount, setRestockAmount] = useState<number>(5000);
  const [restockReason, setRestockReason] = useState<string>("Shipment arrival");

  useEffect(() => {
    void fetchInventory();
  }, [fetchInventory]);

  const handleRestock = async () => {
    if (!selectedIngredient || restockAmount <= 0) return;
    await restockItem(selectedIngredient, restockAmount, restockReason);
    setSelectedIngredient(null);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F7F5F0]">
      {/* Toast Notification */}
      {notification && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl shadow-md border text-xs font-semibold bg-[#29241F] text-white">
          {notification.message}
        </div>
      )}

      {/* Header */}
      <header className="p-6 bg-white border-b border-[#E8E2D9] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-2xl text-[#29241F] tracking-tight">
              Stock & Recipe Inventory
            </h1>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#76513B]/10 text-[#76513B] border border-[#76513B]/30">
              Recipe-Aware Ledger
            </span>
          </div>
          <p className="text-xs text-[#716B63] mt-0.5">
            Depletions are triggered automatically when orders transition to &apos;In Preparation&apos;
          </p>
        </div>

        <button
          onClick={() => {
            if (ingredients.length > 0) setSelectedIngredient(ingredients[0].id);
          }}
          className="bg-[#76513B] hover:bg-[#5E3F2D] text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all active:scale-[0.99]"
        >
          <Plus className="w-4 h-4" />
          <span>Manual Restock</span>
        </button>
      </header>

      {/* Content */}
      <div className="p-6 space-y-6">
        {/* Ingredient Table */}
        <div className="bg-white rounded-2xl border border-[#E8E2D9] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E8E2D9] flex items-center justify-between">
            <h3 className="font-serif text-base text-[#29241F]">
              Tracked Café Ingredients ({ingredients.length})
            </h3>
            <span className="text-xs text-[#716B63]">
              Immutable movement log active
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF9F6] border-b border-[#E8E2D9] text-[#716B63] font-semibold uppercase tracking-wider text-[10px]">
                  <th className="p-3.5 pl-6">Ingredient</th>
                  <th className="p-3.5">Unit</th>
                  <th className="p-3.5 text-right">Current Stock</th>
                  <th className="p-3.5 text-right">Reorder Threshold</th>
                  <th className="p-3.5 text-right">Unit Cost</th>
                  <th className="p-3.5 text-center">Health Status</th>
                  <th className="p-3.5 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EEE9]">
                {ingredients.map((ing) => {
                  const isLow = ing.currentStock <= ing.reorderThreshold;
                  return (
                    <tr key={ing.id} className="hover:bg-[#FAF9F6] transition-colors">
                      <td className="p-3.5 pl-6 font-semibold text-[#29241F]">
                        {ing.name}
                      </td>
                      <td className="p-3.5 font-mono text-[#716B63]">{ing.unit}</td>
                      <td className="p-3.5 text-right font-mono font-bold text-[#29241F]">
                        {ing.currentStock.toLocaleString()}
                      </td>
                      <td className="p-3.5 text-right font-mono text-[#716B63]">
                        {ing.reorderThreshold.toLocaleString()}
                      </td>
                      <td className="p-3.5 text-right font-mono text-[#716B63]">
                        {formatPaise(ing.costPerUnitPaise)}
                      </td>
                      <td className="p-3.5 text-center">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#A15D16]/10 text-[#A15D16] border border-[#A15D16]/30">
                            <AlertTriangle className="w-3 h-3" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#326B53]/10 text-[#326B53] border border-[#326B53]/30">
                            <CheckCircle2 className="w-3 h-3" />
                            Optimal
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 pr-6 text-right">
                        <button
                          onClick={() => setSelectedIngredient(ing.id)}
                          className="text-xs font-semibold text-[#76513B] hover:text-[#5E3F2D] hover:underline"
                        >
                          Restock
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Restock Dialog Modal */}
      {selectedIngredient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#E8E2D9] p-6">
            <h3 className="font-serif text-xl text-[#29241F] mb-1">
              Restock Ingredient
            </h3>
            <p className="text-xs text-[#716B63] mb-4">
              {ingredients.find((i) => i.id === selectedIngredient)?.name}
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[#29241F] block mb-1">
                  Quantity ({ingredients.find((i) => i.id === selectedIngredient)?.unit})
                </label>
                <input
                  type="number"
                  value={restockAmount}
                  onChange={(e) => setRestockAmount(parseInt(e.target.value) || 0)}
                  className="w-full p-2.5 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] font-mono focus:outline-none focus:border-[#76513B]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#29241F] block mb-1">
                  Reason / Shipment Note
                </label>
                <input
                  type="text"
                  value={restockReason}
                  onChange={(e) => setRestockReason(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-[#E8E2D9] bg-[#F7F5F0] text-[#29241F] focus:outline-none focus:border-[#76513B]"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                onClick={() => setSelectedIngredient(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#716B63] hover:bg-[#F7F5F0]"
              >
                Cancel
              </button>
              <button
                onClick={handleRestock}
                className="bg-[#76513B] hover:bg-[#5E3F2D] text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs"
              >
                Confirm Restock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
