import { db } from "@/server/db";
import { orders, orderItems, products, payments } from "@/server/db/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { CreateOrderInput } from "../types";
import { consumeIngredientsForOrder } from "@/features/inventory/services/inventory.service";

export class OrderTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderTransitionError";
  }
}

// Generate human-friendly unique order number: ORD-YYYYMMDD-XXXX
function generateOrderNumber(): string {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
  const randomSuffix = Math.floor(1000 + Math.random() * 9000).toString();
  return `ORD-${dateStr}-${randomSuffix}`;
}

export async function createOrder(input: CreateOrderInput) {
  return await db.transaction(async (tx) => {
    const productIds = input.items.map((i) => i.productId);

    // Fetch authoritative product data from PostgreSQL
    const dbProducts = await tx
      .select({
        id: products.id,
        name: products.name,
        pricePaise: products.pricePaise,
        isAvailable: products.isAvailable,
        isActive: products.isActive,
      })
      .from(products)
      .where(inArray(products.id, productIds));

    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    // Validate that all items exist and are available
    for (const item of input.items) {
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new Error(`Product not found: ${item.productId}`);
      }
      if (!prod.isActive) {
        throw new Error(`Product is inactive: ${prod.name}`);
      }
      if (!prod.isAvailable) {
        throw new Error(`Product is currently unavailable / out of stock: ${prod.name}`);
      }
    }

    // Calculate line items and totals with snapshot prices
    let subtotalPaise = 0;
    const itemsToInsert: Array<{
      productId: string;
      productName: string;
      unitPricePaise: number;
      quantity: number;
      subtotalPaise: number;
      notes?: string;
    }> = [];

    for (const item of input.items) {
      const prod = productMap.get(item.productId)!;
      const itemSubtotal = prod.pricePaise * item.quantity;
      subtotalPaise += itemSubtotal;

      itemsToInsert.push({
        productId: prod.id,
        productName: prod.name, // Preserved snapshot name
        unitPricePaise: prod.pricePaise, // Preserved snapshot unit price
        quantity: item.quantity,
        subtotalPaise: itemSubtotal,
        notes: item.notes,
      });
    }

    const discountPaise = 0; // Extensible for future promotions
    const taxPaise = 0; // Inclusive tax in paise
    const totalPaise = subtotalPaise - discountPaise + taxPaise;

    const orderNumber = generateOrderNumber();

    // Insert order header
    const [newOrder] = await tx
      .insert(orders)
      .values({
        orderNumber,
        orderType: input.orderType,
        tableNumber: input.tableNumber || null,
        customerName: input.customerName || null,
        notes: input.notes || null,
        status: "pending",
        paymentStatus: "unpaid",
        subtotalPaise,
        discountPaise,
        taxPaise,
        totalPaise,
      })
      .returning();

    // Insert order line items
    const insertedItems = await tx
      .insert(orderItems)
      .values(
        itemsToInsert.map((item) => ({
          orderId: newOrder.id,
          productId: item.productId,
          productName: item.productName,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          subtotalPaise: itemSubtotalPaise(item.unitPricePaise, item.quantity),
          notes: item.notes || null,
        }))
      )
      .returning();

    return {
      ...newOrder,
      items: insertedItems,
    };
  });
}

function itemSubtotalPaise(price: number, quantity: number): number {
  return price * quantity;
}

export async function getOrders(statusFilter?: string) {
  let query = db.select().from(orders);

  if (statusFilter && statusFilter !== "all") {
    const statuses = statusFilter.split(",").map((s) => s.trim());
    query = query.where(inArray(orders.status, statuses)) as typeof query;
  }

  const orderList = await query.orderBy(desc(orders.createdAt));

  if (orderList.length === 0) {
    return [];
  }

  // Fetch items and payments for these orders
  const orderIds = orderList.map((o) => o.id);
  const allItems = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const allPayments = await db
    .select()
    .from(payments)
    .where(inArray(payments.orderId, orderIds));

  // Map items and payments to orders
  return orderList.map((order) => ({
    ...order,
    items: allItems.filter((item) => item.orderId === order.id),
    payments: allPayments.filter((p) => p.orderId === order.id),
  }));
}

export async function getOrderById(orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId));

  if (!order) {
    return null;
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  const orderPayments = await db
    .select()
    .from(payments)
    .where(eq(payments.orderId, orderId));

  return {
    ...order,
    items,
    payments: orderPayments,
  };
}

export async function updateOrderStatus(orderId: string, newStatus: string, cancellationReason?: string) {
  return await db.transaction(async (tx) => {
    // 1. Fetch current order
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId));

    if (!order) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const currentStatus = order.status;

    // Validate lifecycle transitions
    // Approved flow: pending -> in_prep -> ready -> completed
    // Cancellation valid from: pending, in_prep, ready
    const validTransitions: Record<string, string[]> = {
      pending: ["in_prep", "cancelled"],
      in_prep: ["ready", "cancelled"],
      ready: ["completed", "cancelled"],
      completed: [], // Terminal state
      cancelled: [], // Terminal state
    };

    const allowed = validTransitions[currentStatus] || [];
    if (!allowed.includes(newStatus)) {
      throw new OrderTransitionError(
        `Invalid status transition from '${currentStatus}' to '${newStatus}'. Allowed transitions: [${allowed.join(", ")}]`
      );
    }

    // 2. Lifecycle triggers
    const updates: Partial<typeof orders.$inferInsert> = {
      status: newStatus,
      updatedAt: new Date(),
    };

    if (newStatus === "in_prep") {
      updates.prepStartedAt = new Date();
      // Trigger recipe-aware inventory consumption!
      await consumeIngredientsForOrder(orderId, tx);
    } else if (newStatus === "ready") {
      // Order ready for pickup
    } else if (newStatus === "completed") {
      updates.completedAt = new Date();
    } else if (newStatus === "cancelled") {
      updates.cancelledAt = new Date();
      updates.cancellationReason = cancellationReason || "Order cancelled";
      // IMPORTANT: Per rule 9, consumed ingredients are NEVER restored automatically.
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set(updates)
      .where(eq(orders.id, orderId))
      .returning();

    return updatedOrder;
  });
}
