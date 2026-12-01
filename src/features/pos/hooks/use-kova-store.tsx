"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Category,
  Product,
  Order,
  Ingredient,
  INITIAL_CATEGORIES,
} from "../views/mock-data";
import { calculateIncludedGstPaise } from "@/lib/currency";

export interface CartItem {
  product: Product;
  quantity: number;
  selectedSize?: string;
  selectedAddons?: string[];
  customizationOptionIds?: string[];
  unitPricePaise: number;
  subtotalPaise: number;
  notes?: string;
}

interface RawBackendProduct {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  pricePaise: number;
  isAvailable: boolean;
  sizes?: Array<{ id?: string; slug?: string; label: string; priceAdjustmentPaise?: number; isDefault?: boolean }>;
  addons?: Array<{ id: string; slug?: string; name: string; type?: "addon" | "substitution"; priceAdjustmentPaise?: number; pricePaise?: number }>;
  customizations?: Array<{ id: string; slug: string; name: string; type: "size" | "addon" | "substitution"; priceAdjustmentPaise: number; isDefault?: boolean }>;
}

interface RawBackendCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  products: RawBackendProduct[];
}

export interface KovaStoreContextValue {
  categories: Category[];
  orders: Order[];
  ingredients: Ingredient[];
  cart: CartItem[];
  orderType: "dine_in" | "takeaway" | "delivery";
  setOrderType: (t: "dine_in" | "takeaway" | "delivery") => void;
  tableNumber: string;
  setTableNumber: (s: string) => void;
  customerName: string;
  setCustomerName: (s: string) => void;
  orderNotes: string;
  setOrderNotes: (s: string) => void;
  isSubmitting: boolean;
  isLiveBackendConnected: boolean;
  hasLoadedOrders: boolean;
  provisionalOrderIds: Record<string, boolean>;
  notification: { message: string; type: "success" | "error" | "info" } | null;
  currentUser: { id?: string; email: string; role: string } | null;
  setCurrentUser: (u: { id?: string; email: string; role: string } | null) => void;
  addToCart: (
    product: Product,
    quantity?: number,
    selectedSize?: string,
    selectedAddons?: string[],
    customNotes?: string,
    customizationOptionIds?: string[],
    calculatedUnitPricePaise?: number
  ) => void;
  updateCartQuantity: (index: number, quantity: number) => void;
  clearCart: () => void;
  cartSubtotalPaise: number;
  cartTaxPaise: number;
  cartTotalPaise: number;
  submitOrder: (paymentMethod?: "cash" | "card" | "upi") => Promise<Order | null>;
  updateOrderStatus: (
    orderId: string,
    nextStatus: "pending" | "in_prep" | "ready" | "completed" | "cancelled",
    reason?: string
  ) => Promise<boolean>;
  restockItem: (
    ingredientId: string,
    quantity: number,
    reason: string,
    idempotencyKey?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  showNotification: (message: string, type?: "success" | "error" | "info") => void;
  fetchOrders: (statusFilter?: string, limit?: number) => Promise<void>;
  fetchInventory: () => Promise<void>;
  fetchProducts: () => Promise<void>;
}

const KovaContext = createContext<KovaStoreContextValue | null>(null);

export function KovaProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway" | "delivery">("dine_in");
  const [tableNumber, setTableNumber] = useState<string>("T-01");
  const [customerName, setCustomerName] = useState<string>("");
  const [orderNotes, setOrderNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLiveBackendConnected, setIsLiveBackendConnected] = useState(false);
  const [hasLoadedOrders, setHasLoadedOrders] = useState(false);
  const [provisionalOrderIds, setProvisionalOrderIds] = useState<Record<string, boolean>>({});
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const [currentUser, setCurrentUser] = useState<{ id?: string; email: string; role: string } | null>(null);

  const ordersRef = useRef<Order[]>(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const isMountedRef = useRef(false);
  const isFetchingProductsRef = useRef(false);
  const productsFetchedRef = useRef(false);
  const isFetchingOrdersRef = useRef(false);
  const ordersEpochRef = useRef(0);
  const ordersAbortRef = useRef<AbortController | null>(null);
  const inFlightOrderIdsRef = useRef<Set<string>>(new Set());
  const isFetchingInventoryRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const checkoutAttemptKeyRef = useRef<string | null>(null);

  const showNotification = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification((current) => (current?.message === message ? null : current));
    }, 4000);
  }, []);

  // Fetch live products & categories from authoritative backend (deduplicated & guarded)
  const fetchProducts = useCallback(async (force = false) => {
    if (isFetchingProductsRef.current || (productsFetchedRef.current && !force)) {
      return;
    }
    isFetchingProductsRef.current = true;
    try {
      const res = await fetch("/api/products", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.categories?.length > 0) {
          setIsLiveBackendConnected(true);
          productsFetchedRef.current = true;
          const enriched: Category[] = json.data.categories.map((cat: RawBackendCategory) => ({
            id: cat.id,
            name: cat.name,
            slug: cat.slug,
            description: cat.description,
            displayOrder: cat.displayOrder,
            products: (cat.products || []).map((prod: RawBackendProduct) => {
              const fallbackProd = INITIAL_CATEGORIES.flatMap((c) => c.products).find(
                (p) => p.slug === prod.slug || p.name.toLowerCase() === prod.name.toLowerCase()
              );
              return {
                id: prod.id,
                categoryId: prod.categoryId,
                name: prod.name,
                slug: prod.slug,
                description: prod.description || fallbackProd?.description || "",
                pricePaise: prod.pricePaise, // Authoritative price from DB
                isAvailable: prod.isAvailable,
                image: fallbackProd?.image || "https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=800&q=80",
                sizes: prod.sizes && prod.sizes.length > 0 ? prod.sizes : fallbackProd?.sizes,
                addons: prod.addons && prod.addons.length > 0 ? prod.addons : fallbackProd?.addons,
                customizations: prod.customizations || fallbackProd?.customizations,
              };
            }),
          }));
          setCategories(enriched);
        }
      }
    } catch {
      // Backend unreachable or offline
    } finally {
      isFetchingProductsRef.current = false;
    }
  }, []);

  // Fetch live orders from authoritative backend (aborts superseded requests; epoch-guarded against stale polls)
  const fetchOrders = useCallback(async (statusFilter?: string, limit?: number) => {
    ordersAbortRef.current?.abort();
    const controller = new AbortController();
    ordersAbortRef.current = controller;
    const requestEpoch = ++ordersEpochRef.current;
    isFetchingOrdersRef.current = true;

    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (limit && limit > 0) params.set("limit", String(limit));
      const qs = params.toString();
      const url = qs ? `/api/orders?${qs}` : "/api/orders";

      const res = await fetch(url, {
        credentials: "include",
        signal: controller.signal,
      });

      if (controller.signal.aborted || ordersEpochRef.current !== requestEpoch) {
        return;
      }

      if (res.ok) {
        const json = await res.json();
        if (controller.signal.aborted || ordersEpochRef.current !== requestEpoch) {
          return;
        }
        if (json.success && Array.isArray(json.data)) {
          setIsLiveBackendConnected(true);
          setHasLoadedOrders(true);
          const incoming: Order[] = json.data;
          const isActiveOnly = statusFilter === "pending,in_prep,ready";
          const isHistoryOnly = statusFilter === "completed,cancelled";

          setOrders((prev) => {
            const prevMap = new Map(prev.map((o) => [o.id, o]));
            const isSameOrder = (a: Order, b: Order) =>
              a.status === b.status &&
              a.paymentStatus === b.paymentStatus &&
              a.updatedAt === b.updatedAt &&
              a.prepStartedAt === b.prepStartedAt &&
              a.completedAt === b.completedAt &&
              a.cancelledAt === b.cancelledAt &&
              a.notes === b.notes &&
              a.items.length === b.items.length;

            if (isActiveOnly) {
              const incomingIds = new Set(incoming.map((o) => o.id));
              let changed = false;

              const mergedActive = incoming.map((nextOrd) => {
                const existing = prevMap.get(nextOrd.id);
                if (existing && inFlightOrderIdsRef.current.has(nextOrd.id)) {
                  return existing;
                }
                if (existing && isSameOrder(existing, nextOrd)) {
                  return existing;
                }
                changed = true;
                return nextOrd;
              });

              const preservedTerminal = prev.filter(
                (o) =>
                  (o.status === "completed" || o.status === "cancelled") &&
                  !incomingIds.has(o.id)
              );

              const prevActiveCount = prev.filter(
                (o) => o.status !== "completed" && o.status !== "cancelled"
              ).length;
              if (prevActiveCount !== mergedActive.length) {
                changed = true;
              }

              if (!changed) return prev;
              return [...mergedActive, ...preservedTerminal];
            }

            if (isHistoryOnly) {
              const preservedActive = prev.filter(
                (o) => o.status === "pending" || o.status === "in_prep" || o.status === "ready"
              );
              let changed = false;
              const mergedTerminal = incoming.map((nextOrd) => {
                const existing = prevMap.get(nextOrd.id);
                if (existing && isSameOrder(existing, nextOrd)) {
                  return existing;
                }
                changed = true;
                return nextOrd;
              });
              const prevTerminalCount = prev.length - preservedActive.length;
              if (prevTerminalCount !== mergedTerminal.length) {
                changed = true;
              }
              if (!changed) return prev;
              return [...preservedActive, ...mergedTerminal];
            }

            if (prev.length === 0) return incoming;
            let anyChanged = incoming.length !== prev.length;
            const merged = incoming.map((nextOrd, idx) => {
              const existing = prevMap.get(nextOrd.id);
              if (existing && inFlightOrderIdsRef.current.has(nextOrd.id)) {
                return existing;
              }
              if (existing && isSameOrder(existing, nextOrd)) {
                if (prev[idx] !== existing) anyChanged = true;
                return existing;
              }
              anyChanged = true;
              return nextOrd;
            });
            return anyChanged ? merged : prev;
          });
          return;
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    } finally {
      if (ordersEpochRef.current === requestEpoch) {
        isFetchingOrdersRef.current = false;
      }
    }
  }, []);

  // Fetch live inventory from authoritative backend (guarded against concurrent fetches)
  const fetchInventory = useCallback(async () => {
    if (isFetchingInventoryRef.current) return;
    isFetchingInventoryRef.current = true;
    try {
      const res = await fetch("/api/inventory", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setIsLiveBackendConnected(true);
          setIngredients(json.data);
          return;
        }
      }
    } catch {} finally {
      isFetchingInventoryRef.current = false;
    }
  }, []);

  // Initial mount: Only fetch products needed for the POS catalog
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      void fetchProducts();
    }
  }, [fetchProducts]);

  // Cart actions: Authoritative unit pricing with customizations
  const addToCart = useCallback(
    (
      product: Product,
      quantity = 1,
      selectedSize?: string,
      selectedAddons?: string[],
      customNotes?: string,
      customizationOptionIds?: string[],
      calculatedUnitPricePaise?: number
    ) => {
      // Authoritative unit price: base price + size surcharge + addons surcharges
      let unitPrice = calculatedUnitPricePaise;
      if (unitPrice === undefined) {
        const sizeOpt = product.sizes?.find((s) => s.label === selectedSize);
        const sizeSurcharge = sizeOpt?.priceAdjustmentPaise ?? 0;
        const activeAddons = (product.addons || []).filter((a) => selectedAddons?.includes(a.id));
        const addonsSurcharge = activeAddons.reduce(
          (sum, a) => sum + (a.priceAdjustmentPaise ?? a.pricePaise ?? 0),
          0
        );
        unitPrice = product.pricePaise + sizeSurcharge + addonsSurcharge;
      }

      setCart((prev) => {
        const optKey = (customizationOptionIds || []).slice().sort().join(",");
        const existingIdx = prev.findIndex(
          (item) =>
            item.product.id === product.id &&
            item.selectedSize === selectedSize &&
            (item.customizationOptionIds || []).slice().sort().join(",") === optKey
        );

        if (existingIdx >= 0) {
          const next = [...prev];
          const item = next[existingIdx];
          const newQty = item.quantity + quantity;
          next[existingIdx] = {
            ...item,
            quantity: newQty,
            subtotalPaise: newQty * item.unitPricePaise,
          };
          return next;
        }

        return [
          ...prev,
          {
            product,
            quantity,
            selectedSize,
            selectedAddons,
            customizationOptionIds,
            unitPricePaise: unitPrice!,
            subtotalPaise: unitPrice! * quantity,
            notes: customNotes,
          },
        ];
      });

      checkoutAttemptKeyRef.current = null;
      showNotification(`Added ${product.name} to order`, "success");
    },
    [showNotification]
  );

  const updateCartQuantity = useCallback((index: number, quantity: number) => {
    checkoutAttemptKeyRef.current = null;
    setCart((prev) => {
      if (quantity <= 0) {
        return prev.filter((_, i) => i !== index);
      }
      const next = [...prev];
      const item = next[index];
      next[index] = {
        ...item,
        quantity,
        subtotalPaise: quantity * item.unitPricePaise,
      };
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    checkoutAttemptKeyRef.current = null;
    setCart([]);
  }, []);

  // Cart calculations: Menu catalog prices are tax-inclusive
  const cartSubtotalPaise = cart.reduce((sum, item) => sum + item.subtotalPaise, 0);
  const cartTaxPaise = calculateIncludedGstPaise(cartSubtotalPaise);
  const cartTotalPaise = cartSubtotalPaise;

  // Single-request atomic checkout: order + payment committed together with idempotency
  const submitOrder = useCallback(
    async (paymentMethod: "cash" | "card" | "upi" = "upi") => {
      if (isSubmittingRef.current) {
        return null;
      }
      if (cart.length === 0) {
        showNotification("Cart is empty", "error");
        return null;
      }

      isSubmittingRef.current = true;
      setIsSubmitting(true);

      if (!checkoutAttemptKeyRef.current) {
        const suffix =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        checkoutAttemptKeyRef.current = `pos-checkout-${suffix}`;
      }

      const payload = {
        orderType,
        tableNumber: orderType === "dine_in" ? tableNumber : undefined,
        customerName: customerName.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        paymentMethod,
        idempotencyKey: checkoutAttemptKeyRef.current,
        items: cart.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          selectedSize: item.selectedSize,
          customizationOptionIds: item.customizationOptionIds || [],
          notes: item.notes?.trim() || undefined,
        })),
      };

      try {
        const res = await fetch("/api/pos/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const created = json.data;
            checkoutAttemptKeyRef.current = null;
            clearCart();

            // Prepend into in-memory orders only if orders were already loaded
            setOrders((prev) => {
              if (prev.length === 0 || prev.some((o) => o.id === created.id)) {
                return prev;
              }
              return [created, ...prev];
            });

            showNotification(`Order #${created.orderNumber} placed successfully!`, "success");
            return created;
          }
        }

        const errorJson = await res.json().catch(() => null);
        showNotification(
          errorJson?.error?.message || "Checkout failed. Please try again.",
          "error"
        );
        return null;
      } catch {
        showNotification("Network error during checkout. Your cart was kept.", "error");
        return null;
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [cart, orderType, tableNumber, customerName, orderNotes, clearCart, showNotification]
  );

  // Controlled optimistic order status update with authoritative reconciliation & rollback on failure
  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      nextStatus: "pending" | "in_prep" | "ready" | "completed" | "cancelled",
      reason?: string
    ) => {
      if (inFlightOrderIdsRef.current.has(orderId)) {
        return false;
      }

      const previousSnapshot = ordersRef.current.find((o) => o.id === orderId);
      inFlightOrderIdsRef.current.add(orderId);
      ordersEpochRef.current += 1;
      ordersAbortRef.current?.abort();

      setProvisionalOrderIds((prev) => ({ ...prev, [orderId]: true }));

      // Apply immediate provisional state so UI responds without waiting for remote DB RTT
      if (previousSnapshot) {
        const nowIso = new Date().toISOString();
        setOrders((prev) =>
          prev.map((ord) =>
            ord.id === orderId
              ? {
                  ...ord,
                  status: nextStatus,
                  prepStartedAt:
                    nextStatus === "in_prep"
                      ? ord.prepStartedAt || nowIso
                      : ord.prepStartedAt,
                  completedAt:
                    nextStatus === "completed"
                      ? ord.completedAt || nowIso
                      : ord.completedAt,
                  cancelledAt:
                    nextStatus === "cancelled"
                      ? ord.cancelledAt || nowIso
                      : ord.cancelledAt,
                  updatedAt: nowIso,
                }
              : ord
          )
        );
      }

      const rollback = () => {
        if (!previousSnapshot) return;
        setOrders((prev) =>
          prev.map((ord) => (ord.id === orderId ? previousSnapshot : ord))
        );
      };

      try {
        const res = await fetch(`/api/orders/${orderId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status: nextStatus, reason }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            ordersEpochRef.current += 1;
            setOrders((prev) =>
              prev.map((ord) =>
                ord.id === orderId
                  ? {
                      ...ord,
                      status: nextStatus,
                      prepStartedAt: json.data?.prepStartedAt ?? ord.prepStartedAt,
                      completedAt: json.data?.completedAt ?? ord.completedAt,
                      cancelledAt: json.data?.cancelledAt ?? ord.cancelledAt,
                      cancellationReason:
                        json.data?.cancellationReason ?? ord.cancellationReason,
                      updatedAt: json.data?.updatedAt ?? ord.updatedAt,
                    }
                  : ord
              )
            );
            const statusToastMap: Record<typeof nextStatus, string> = {
              pending: "Order returned to queue",
              in_prep: "Order moved to Preparing",
              ready: "Order marked Ready",
              completed: "Order completed",
              cancelled: "Order cancelled",
            };
            showNotification(statusToastMap[nextStatus], "success");
            return true;
          }
        }

        rollback();
        const errorJson = await res.json().catch(() => null);
        if (errorJson?.error?.code === "INSUFFICIENT_STOCK") {
          showNotification(`Stock alert: ${errorJson.error.message}`, "error");
          return false;
        }
        if (errorJson?.error?.code === "INVALID_TRANSITION") {
          showNotification(
            errorJson.error.message || "Order was updated by another terminal",
            "error"
          );
          void fetchOrders("pending,in_prep,ready");
          return false;
        }
        showNotification(
          errorJson?.error?.message || `Failed to update status to ${nextStatus}`,
          "error"
        );
        return false;
      } catch {
        rollback();
        showNotification("Network error updating order status", "error");
        return false;
      } finally {
        inFlightOrderIdsRef.current.delete(orderId);
        setProvisionalOrderIds((prev) => {
          if (!prev[orderId]) return prev;
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
      }
    },
    [showNotification, fetchOrders]
  );

  // Restock inventory (authoritative server mutation; updates affected row in place)
  const restockItem = useCallback(
    async (
      ingredientId: string,
      quantity: number,
      reason: string,
      idempotencyKey?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch("/api/inventory/restock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            ingredientId,
            quantity,
            reason,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            const updated = json.data?.ingredient;
            if (updated && updated.id) {
              setIngredients((prev) =>
                prev.map((item) => (item.id === ingredientId ? updated : item))
              );
            } else {
              void fetchInventory();
            }
            showNotification("Inventory restocked", "success");
            return { ok: true };
          }
        }
        const errorJson = await res.json().catch(() => null);
        const errMsg = errorJson?.error?.message || "Restock failed on server";
        showNotification(errMsg, "error");
        return { ok: false, error: errMsg };
      } catch {
        const errMsg = "Network error processing restock";
        showNotification(errMsg, "error");
        return { ok: false, error: errMsg };
      }
    },
    [showNotification, fetchInventory]
  );

  const value: KovaStoreContextValue = useMemo(
    () => ({
      categories,
      orders,
      ingredients,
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
      hasLoadedOrders,
      provisionalOrderIds,
      notification,
      currentUser,
      setCurrentUser,
      addToCart,
      updateCartQuantity,
      clearCart,
      cartSubtotalPaise,
      cartTaxPaise,
      cartTotalPaise,
      submitOrder,
      updateOrderStatus,
      restockItem,
      showNotification,
      fetchOrders,
      fetchInventory,
      fetchProducts,
    }),
    [
      categories,
      orders,
      ingredients,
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
      hasLoadedOrders,
      provisionalOrderIds,
      notification,
      currentUser,
      addToCart,
      updateCartQuantity,
      clearCart,
      cartSubtotalPaise,
      cartTaxPaise,
      cartTotalPaise,
      submitOrder,
      updateOrderStatus,
      restockItem,
      showNotification,
      fetchOrders,
      fetchInventory,
      fetchProducts,
    ]
  );

  return <KovaContext.Provider value={value}>{children}</KovaContext.Provider>;
}

export function useKovaStore() {
  const context = useContext(KovaContext);
  if (!context) {
    throw new Error("useKovaStore must be used within a KovaProvider");
  }
  return context;
}
