import { db } from "@/server/db";
import {
  orders,
  orderItems,
  orderItemCustomizations,
  products,
  productCustomizations,
  customizationOptions,
  payments,
} from "@/server/db/schema";
import { eq, desc, inArray, sql } from "drizzle-orm";
import { CreateOrderInput } from "../types";
import { consumeIngredientsForOrder } from "@/features/inventory/services/inventory.service";
import { calculateIncludedGstPaise, formatPaise } from "@/lib/currency";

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

    // 1. Fetch authoritative product data from PostgreSQL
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

    // 2. Fetch all valid product customizations for the involved products
    const validProductCustomizations = await tx
      .select({
        productId: productCustomizations.productId,
        optionId: customizationOptions.id,
        slug: customizationOptions.slug,
        name: customizationOptions.name,
        type: customizationOptions.type,
        priceAdjustmentPaise: sql<number>`COALESCE(${productCustomizations.priceAdjustmentPaise}, ${customizationOptions.priceAdjustmentPaise})`,
        isDefault: productCustomizations.isDefault,
      })
      .from(productCustomizations)
      .innerJoin(
        customizationOptions,
        eq(productCustomizations.customizationOptionId, customizationOptions.id)
      )
      .where(
        inArray(productCustomizations.productId, productIds)
      );

    // Group valid customizations by product ID
    const validCustomizationMap = new Map<string, typeof validProductCustomizations>();
    for (const pc of validProductCustomizations) {
      const list = validCustomizationMap.get(pc.productId) || [];
      list.push(pc);
      validCustomizationMap.set(pc.productId, list);
    }

    // 3. Validate customizations, calculate authoritative line prices, and build snapshot items
    let subtotalPaise = 0;
    const itemsToInsert: Array<{
      productId: string;
      productName: string;
      unitPricePaise: number;
      quantity: number;
      subtotalPaise: number;
      selectedSize?: string;
      customizationsSummary?: string;
      customizationsSnapshot: Array<{
        id: string;
        name: string;
        type: string;
        priceAdjustmentPaise: number;
      }>;
      notes?: string;
    }> = [];

    for (const item of input.items) {
      const prod = productMap.get(item.productId)!;
      const validOptions = validCustomizationMap.get(prod.id) || [];
      const validOptionMap = new Map(validOptions.map((o) => [o.optionId, o]));

      const requestedOptionIds = item.customizationOptionIds || [];

      // Validate uniqueness
      const uniqueIds = new Set(requestedOptionIds);
      if (uniqueIds.size !== requestedOptionIds.length) {
        throw new Error(`Duplicate customization options selected for product: ${prod.name}`);
      }

      // Validate each option applies to this product
      const resolvedOptions: Array<{
        id: string;
        name: string;
        type: string;
        priceAdjustmentPaise: number;
      }> = [];

      let selectedSizeLabel: string | undefined = item.selectedSize;
      let sizeOptionsCount = 0;

      for (const optId of requestedOptionIds) {
        const optionDef = validOptionMap.get(optId);
        if (!optionDef) {
          throw new Error(
            `Customization option is not applicable or valid for product: ${prod.name}`
          );
        }

        if (optionDef.type === "size") {
          sizeOptionsCount++;
          selectedSizeLabel = optionDef.name;
        }

        resolvedOptions.push({
          id: optionDef.optionId,
          name: optionDef.name,
          type: optionDef.type,
          priceAdjustmentPaise: Number(optionDef.priceAdjustmentPaise),
        });
      }

      // Mutually exclusive size check: maximum 1 size per item
      if (sizeOptionsCount > 1) {
        throw new Error(`Multiple beverage sizes cannot be selected for: ${prod.name}`);
      }

      // If no size was explicitly passed in requestedOptionIds but product has sizes, find default size
      if (sizeOptionsCount === 0) {
        const defaultSizeOption = validOptions.find((o) => o.type === "size" && o.isDefault);
        if (defaultSizeOption) {
          selectedSizeLabel = defaultSizeOption.name;
          resolvedOptions.unshift({
            id: defaultSizeOption.optionId,
            name: defaultSizeOption.name,
            type: defaultSizeOption.type,
            priceAdjustmentPaise: Number(defaultSizeOption.priceAdjustmentPaise),
          });
        }
      }

      // Calculate authoritative unit price: base price + sum(price adjustments)
      const surchargesPaise = resolvedOptions.reduce(
        (sum, opt) => sum + opt.priceAdjustmentPaise,
        0
      );
      const unitPricePaise = prod.pricePaise + surchargesPaise;
      const itemSubtotal = unitPricePaise * item.quantity;
      subtotalPaise += itemSubtotal;

      // Build readable summary for ticket display
      const summaryParts: string[] = [];
      if (selectedSizeLabel) {
        summaryParts.push(selectedSizeLabel);
      }
      for (const opt of resolvedOptions) {
        if (opt.type !== "size") {
          const surchargeText = opt.priceAdjustmentPaise > 0 ? ` (+${formatPaise(opt.priceAdjustmentPaise)})` : "";
          summaryParts.push(`${opt.name}${surchargeText}`);
        }
      }
      const customizationsSummary = summaryParts.length > 0 ? summaryParts.join(", ") : undefined;

      itemsToInsert.push({
        productId: prod.id,
        productName: prod.name,
        unitPricePaise,
        quantity: item.quantity,
        subtotalPaise: itemSubtotal,
        selectedSize: selectedSizeLabel,
        customizationsSummary,
        customizationsSnapshot: resolvedOptions,
        notes: item.notes,
      });
    }

    const discountPaise = 0; // Extensible for future promotions
    const taxPaise = calculateIncludedGstPaise(subtotalPaise); // Centralized 5% inclusive GST
    const totalPaise = subtotalPaise - discountPaise; // Menu prices are tax-inclusive

    const orderNumber = generateOrderNumber();

    // 4. Insert order header
    const [newOrder] = await tx
      .insert(orders)
      .values({
        orderNumber,
        orderType: input.orderType,
        tableNumber: input.orderType === "takeaway" ? null : (input.tableNumber || null),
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

    // 5. Insert order line items
    const insertedItems = await tx
      .insert(orderItems)
      .values(
        itemsToInsert.map((item) => ({
          orderId: newOrder.id,
          productId: item.productId,
          productName: item.productName,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          subtotalPaise: item.subtotalPaise,
          selectedSize: item.selectedSize || null,
          customizationsSummary: item.customizationsSummary || null,
          customizations: item.customizationsSnapshot,
          notes: item.notes || null,
        }))
      )
      .returning();

    // 6. Insert relational records in order_item_customizations
    const customizationRowsToInsert: Array<{
      orderItemId: string;
      customizationOptionId: string;
      name: string;
      type: string;
      priceAdjustmentPaise: number;
    }> = [];

    for (let idx = 0; idx < insertedItems.length; idx++) {
      const inserted = insertedItems[idx];
      const source = itemsToInsert[idx];
      for (const opt of source.customizationsSnapshot) {
        customizationRowsToInsert.push({
          orderItemId: inserted.id,
          customizationOptionId: opt.id,
          name: opt.name,
          type: opt.type,
          priceAdjustmentPaise: opt.priceAdjustmentPaise,
        });
      }
    }

    if (customizationRowsToInsert.length > 0) {
      await tx.insert(orderItemCustomizations).values(customizationRowsToInsert);
    }

    return {
      ...newOrder,
      items: insertedItems,
    };
  });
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
