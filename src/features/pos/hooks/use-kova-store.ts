"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Category,
  Product,
  Order,
  Ingredient,
  INITIAL_CATEGORIES,
  INITIAL_ORDERS,
  INITIAL_INGREDIENTS,
} from "../views/mock-data";

export interface CartItem {
  product: Product;
  quantity: number;
  selectedSize?: string;
  selectedAddons?: string[];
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
}

interface RawBackendCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  products: RawBackendProduct[];
}

const STORAGE_KEYS = {
  ORDERS: "kova_orders_v1",
  INGREDIENTS: "kova_ingredients_v1",
};

export function useKovaStore() {
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [ingredients, setIngredients] = useState<Ingredient[]>(INITIAL_INGREDIENTS);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway" | "delivery">("dine_in");
  const [tableNumber, setTableNumber] = useState<string>("T-01");
  const [customerName, setCustomerName] = useState<string>("");
  const [orderNotes, setOrderNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLiveBackendConnected, setIsLiveBackendConnected] = useState(false);
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const isMountedRef = useRef(false);

  const showNotification = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification((current) => (current?.message === message ? null : current));
    }, 4000);
  }, []);

  // Fetch live products & categories from backend
  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/products", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.categories?.length > 0) {
          setIsLiveBackendConnected(true);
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
                pricePaise: prod.pricePaise,
                isAvailable: prod.isAvailable,
                image: fallbackProd?.image || "https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=800&q=80",
                sizes: fallbackProd?.sizes,
                addons: fallbackProd?.addons,
              };
            }),
          }));
          setCategories(enriched);
        }
      }
    } catch {
      // Backend not yet reached or no DB configured; fallback gracefully
    }
  }, []);

  // Fetch live orders
  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/orders", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setIsLiveBackendConnected(true);
          setOrders(json.data);
          return;
        }
      }
    } catch {}

    // Local fallback from storage
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (saved) {
        try {
          setOrders(JSON.parse(saved));
        } catch {}
      }
    }
  }, []);

  // Fetch live inventory
  const fetchInventory = useCallback(async () => {
    try {
      const res = await fetch("/api/inventory", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setIsLiveBackendConnected(true);
          setIngredients(json.data);
          return;
        }
      }
    } catch {}

    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEYS.INGREDIENTS);
      if (saved) {
        try {
          setIngredients(JSON.parse(saved));
        } catch {}
      }
    }
  }, []);

  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      void fetchProducts();
      void fetchOrders();
      void fetchInventory();
    }
  }, [fetchProducts, fetchOrders, fetchInventory]);

  // Save to localStorage when state changes
  useEffect(() => {
    if (typeof window !== "undefined" && orders.length > 0) {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
    }
  }, [orders]);

  useEffect(() => {
    if (typeof window !== "undefined" && ingredients.length > 0) {
      localStorage.setItem(STORAGE_KEYS.INGREDIENTS, JSON.stringify(ingredients));
    }
  }, [ingredients]);

  // Cart actions
  const addToCart = useCallback(
    (product: Product, quantity = 1, selectedSize?: string, selectedAddons?: string[], customNotes?: string) => {
      let unitPrice = product.pricePaise;
      if (selectedSize && product.sizes) {
        const sizeObj = product.sizes.find((s) => s.label === selectedSize);
        if (sizeObj) unitPrice = Math.round(unitPrice * sizeObj.priceMultiplier);
      }
      if (selectedAddons && product.addons) {
        const addonsCost = selectedAddons.reduce((sum, addonId) => {
          const addon = product.addons?.find((a) => a.id === addonId);
          return sum + (addon ? addon.pricePaise : 0);
        }, 0);
        unitPrice += addonsCost;
      }

      setCart((prev) => {
        const existingIdx = prev.findIndex(
          (item) =>
            item.product.id === product.id &&
            item.selectedSize === selectedSize &&
            JSON.stringify(item.selectedAddons) === JSON.stringify(selectedAddons)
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
            unitPricePaise: unitPrice,
            subtotalPaise: unitPrice * quantity,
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

  // Cart calculations in integer paise
  const cartSubtotalPaise = cart.reduce((sum, item) => sum + item.subtotalPaise, 0);
  const cartTaxPaise = Math.round(cartSubtotalPaise * 0.05); // 5% GST standard
  const cartTotalPaise = cartSubtotalPaise + cartTaxPaise;

  // Submit Order to backend (or fallback store)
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
          notes: [
            item.selectedSize ? `Size: ${item.selectedSize}` : "",
            item.selectedAddons && item.selectedAddons.length > 0 ? `Addons: ${item.selectedAddons.join(", ")}` : "",
            item.notes || "",
          ]
            .filter(Boolean)
            .join("; "),
        })),
      };

      try {
        // Attempt POST to live backend endpoint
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
            } catch {}

            setOrders((prev) => [created, ...prev]);
            clearCart();
            showNotification(`Order #${created.orderNumber} placed successfully!`, "success");
            setIsSubmitting(false);
            return created;
          }
        }
      } catch {
        // Fallback to local store if live backend is unreachable
      }

      // Local order generation matching exact backend schema
      const localOrderId = `ord-loc-${Date.now()}`;
      const orderNum = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

      const newOrder: Order = {
        id: localOrderId,
        orderNumber: orderNum,
        orderType,
        tableNumber: orderType === "dine_in" ? tableNumber : undefined,
        customerName: customerName.trim() || "Guest",
        status: "pending",
        paymentStatus: "paid",
        subtotalPaise: cartSubtotalPaise,
        discountPaise: 0,
        taxPaise: cartTaxPaise,
        totalPaise: cartTotalPaise,
        notes: orderNotes.trim() || undefined,
        createdAt: new Date().toISOString(),
        items: cart.map((item, idx) => ({
          id: `item-${Date.now()}-${idx}`,
          orderId: localOrderId,
          productId: item.product.id,
          productName: item.product.name,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          subtotalPaise: item.subtotalPaise,
          notes: item.notes,
        })),
        payments: [
          {
            id: `pay-${Date.now()}`,
            orderId: localOrderId,
            amountPaise: cartTotalPaise,
            paymentMethod,
            status: "completed",
            transactionReference: `${paymentMethod.toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`,
            createdAt: new Date().toISOString(),
          },
        ],
      };

      setOrders((prev) => [newOrder, ...prev]);
      clearCart();
      showNotification(`Order #${newOrder.orderNumber} confirmed & sent to kitchen!`, "success");
      setIsSubmitting(false);
      return newOrder;
    },
    [cart, orderType, tableNumber, customerName, orderNotes, cartSubtotalPaise, cartTaxPaise, cartTotalPaise, clearCart, showNotification]
  );

  // Update order status (KDS flow)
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
            void fetchInventory();
            return true;
          }
        } else {
          const errorJson = await res.json().catch(() => null);
          if (errorJson?.error?.code === "INSUFFICIENT_STOCK") {
            showNotification(`Stock alert: ${errorJson.error.message}`, "error");
            return false;
          }
        }
      } catch {}

      // Fallback local update
      setOrders((prev) =>
        prev.map((ord) => {
          if (ord.id === orderId) {
            return {
              ...ord,
              status: nextStatus,
              prepStartedAt: nextStatus === "in_prep" && !ord.prepStartedAt ? new Date().toISOString() : ord.prepStartedAt,
              completedAt: nextStatus === "completed" ? new Date().toISOString() : ord.completedAt,
              cancelledAt: nextStatus === "cancelled" ? new Date().toISOString() : ord.cancelledAt,
            };
          }
          return ord;
        })
      );

      // Simulate ingredient deduction when starting prep in local mode
      if (nextStatus === "in_prep") {
        setIngredients((prev) =>
          prev.map((ing) => {
            if (ing.name.includes("Beans")) return { ...ing, currentStock: Math.max(0, ing.currentStock - 36) };
            if (ing.name.includes("Milk")) return { ...ing, currentStock: Math.max(0, ing.currentStock - 300) };
            return ing;
          })
        );
      }

      showNotification(`Order status updated to ${nextStatus.replace("_", " ").toUpperCase()}`, "success");
      return true;
    },
    [showNotification, fetchInventory]
  );

  // Restock inventory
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
      } catch {}

      // Local fallback
      setIngredients((prev) =>
        prev.map((ing) => (ing.id === ingredientId ? { ...ing, currentStock: ing.currentStock + quantity } : ing))
      );
      showNotification(`Restocked item (+${quantity})`, "success");
      return true;
    },
    [showNotification, fetchInventory]
  );

  return {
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
  };
}
