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
  restockItem: (ingredientId: string, quantity: number, reason: string) => Promise<boolean>;
  showNotification: (message: string, type?: "success" | "error" | "info") => void;
  fetchOrders: () => Promise<void>;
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
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const [currentUser, setCurrentUser] = useState<{ id?: string; email: string; role: string } | null>(null);

  const isMountedRef = useRef(false);
  const isFetchingProductsRef = useRef(false);
  const productsFetchedRef = useRef(false);
  const isFetchingOrdersRef = useRef(false);
  const isFetchingInventoryRef = useRef(false);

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

  // Fetch live orders from authoritative backend (guarded against concurrent fetches)
  const fetchOrders = useCallback(async () => {
    if (isFetchingOrdersRef.current) return;
    isFetchingOrdersRef.current = true;
    try {
      const res = await fetch("/api/orders", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setIsLiveBackendConnected(true);
          setOrders(json.data);
          return;
        }
      }
    } catch {} finally {
      isFetchingOrdersRef.current = false;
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

      showNotification(`Added ${product.name} to order`, "success");
    },
    [showNotification]
  );

  const updateCartQuantity = useCallback((index: number, quantity: number) => {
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
    setCart([]);
  }, []);

  // Cart calculations: Menu catalog prices are tax-inclusive
  const cartSubtotalPaise = cart.reduce((sum, item) => sum + item.subtotalPaise, 0);
  const cartTaxPaise = calculateIncludedGstPaise(cartSubtotalPaise);
  const cartTotalPaise = cartSubtotalPaise;

  // Submit Order to backend (no fake fallback simulation)
  const submitOrder = useCallback(
    async (paymentMethod: "cash" | "card" | "upi" = "upi") => {
      if (cart.length === 0) {
        showNotification("Cart is empty", "error");
        return null;
      }

      setIsSubmitting(true);
      const orderPayload = {
        orderType,
        tableNumber: orderType === "dine_in" ? tableNumber : undefined,
        customerName: customerName.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        items: cart.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          selectedSize: item.selectedSize,
          customizationOptionIds: item.customizationOptionIds || [],
          notes: item.notes?.trim() || undefined,
        })),
      };

      try {
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(orderPayload),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const created = json.data;

            // Immediately record payment for POS completed order
            try {
              const payRes = await fetch("/api/payments", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                  orderId: created.id,
                  amountPaise: created.totalPaise,
                  paymentMethod,
                  idempotencyKey: `pos-pay-${created.id}-${Date.now()}`,
                  transactionReference: `${paymentMethod.toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`,
                }),
              });
              if (payRes.ok) {
                created.paymentStatus = "paid";
              }
            } catch {
              // Payment record error logged
            }

            clearCart();
            showNotification(`Order #${created.orderNumber} placed successfully!`, "success");
            setIsSubmitting(false);
            void fetchOrders();
            void fetchInventory();
            return created;
          }
        }

        const errorJson = await res.json().catch(() => null);
        showNotification(errorJson?.error?.message || "Failed to create order on server", "error");
        setIsSubmitting(false);
        return null;
      } catch {
        showNotification("Network error submitting order to server", "error");
        setIsSubmitting(false);
        return null;
      }
    },
    [cart, orderType, tableNumber, customerName, orderNotes, clearCart, showNotification, fetchOrders, fetchInventory]
  );

  // Update order status (KDS flow - authoritative server mutation)
  const updateOrderStatus = useCallback(
    async (orderId: string, nextStatus: "pending" | "in_prep" | "ready" | "completed" | "cancelled", reason?: string) => {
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
            setOrders((prev) =>
              prev.map((ord) => (ord.id === orderId ? { ...ord, status: nextStatus, prepStartedAt: json.data?.prepStartedAt || ord.prepStartedAt } : ord))
            );
            showNotification(`Order status updated to ${nextStatus.replace("_", " ").toUpperCase()}`, "success");
            void fetchOrders();
            void fetchInventory();
            return true;
          }
        }

        const errorJson = await res.json().catch(() => null);
        if (errorJson?.error?.code === "INSUFFICIENT_STOCK") {
          showNotification(`Stock alert: ${errorJson.error.message}`, "error");
          return false;
        }
        showNotification(errorJson?.error?.message || `Failed to update status to ${nextStatus}`, "error");
        return false;
      } catch {
        showNotification("Network error updating order status", "error");
        return false;
      }
    },
    [showNotification, fetchOrders, fetchInventory]
  );

  // Restock inventory (authoritative server mutation)
  const restockItem = useCallback(
    async (ingredientId: string, quantity: number, reason: string) => {
      try {
        const res = await fetch("/api/inventory/restock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ ingredientId, quantity, reason }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            showNotification(`Restocked successfully`, "success");
            void fetchInventory();
            return true;
          }
        }
        const errorJson = await res.json().catch(() => null);
        showNotification(errorJson?.error?.message || "Restock failed on server", "error");
        return false;
      } catch {
        showNotification("Network error processing restock", "error");
        return false;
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
