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
import crypto from "crypto";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { CreateOrderInput, PosCheckoutInput } from "../types";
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

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

interface PreparedOrderItem {
  id: string;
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
}

/** Validates products/customizations and computes authoritative server-side line prices & GST. */
async function prepareOrderLineItems(tx: DbTx, input: CreateOrderInput) {
  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));

  const [dbProducts, validProductCustomizations] = await Promise.all([
    tx
      .select({
        id: products.id,
        name: products.name,
        pricePaise: products.pricePaise,
        isAvailable: products.isAvailable,
        isActive: products.isActive,
      })
      .from(products)
      .where(inArray(products.id, productIds)),
    tx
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
      .where(inArray(productCustomizations.productId, productIds)),
  ]);

  const productMap = new Map(dbProducts.map((p) => [p.id, p]));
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

  const validCustomizationMap = new Map<string, typeof validProductCustomizations>();
  for (const pc of validProductCustomizations) {
    const list = validCustomizationMap.get(pc.productId) || [];
    list.push(pc);
    validCustomizationMap.set(pc.productId, list);
  }

  let subtotalPaise = 0;
  const itemsToInsert: PreparedOrderItem[] = [];

  for (const item of input.items) {
    const prod = productMap.get(item.productId)!;
    const validOptions = validCustomizationMap.get(prod.id) || [];
    const validOptionMap = new Map(validOptions.map((o) => [o.optionId, o]));
    const requestedOptionIds = item.customizationOptionIds || [];

    const uniqueIds = new Set(requestedOptionIds);
    if (uniqueIds.size !== requestedOptionIds.length) {
      throw new Error(`Duplicate customization options selected for product: ${prod.name}`);
    }

    const resolvedOptions: PreparedOrderItem["customizationsSnapshot"] = [];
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

    if (sizeOptionsCount > 1) {
      throw new Error(`Multiple beverage sizes cannot be selected for: ${prod.name}`);
    }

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

    const surchargesPaise = resolvedOptions.reduce(
      (sum, opt) => sum + opt.priceAdjustmentPaise,
      0
    );
    const unitPricePaise = prod.pricePaise + surchargesPaise;
    const itemSubtotal = unitPricePaise * item.quantity;
    subtotalPaise += itemSubtotal;

    const summaryParts: string[] = [];
    if (selectedSizeLabel) {
      summaryParts.push(selectedSizeLabel);
    }
    for (const opt of resolvedOptions) {
      if (opt.type !== "size") {
        const surchargeText =
          opt.priceAdjustmentPaise > 0 ? ` (+${formatPaise(opt.priceAdjustmentPaise)})` : "";
        summaryParts.push(`${opt.name}${surchargeText}`);
      }
    }
    const customizationsSummary = summaryParts.length > 0 ? summaryParts.join(", ") : undefined;

    itemsToInsert.push({
      id: crypto.randomUUID(),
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

  const discountPaise = 0;
  const taxPaise = calculateIncludedGstPaise(subtotalPaise);
  const totalPaise = subtotalPaise - discountPaise;

  return {
    itemsToInsert,
    subtotalPaise,
    discountPaise,
    taxPaise,
    totalPaise,
  };
}

function buildCustomizationRows(itemsToInsert: PreparedOrderItem[]) {
  const rows: Array<{
    orderItemId: string;
    customizationOptionId: string;
    name: string;
    type: string;
    priceAdjustmentPaise: number;
  }> = [];
  for (const item of itemsToInsert) {
    for (const opt of item.customizationsSnapshot) {
      rows.push({
        orderItemId: item.id,
        customizationOptionId: opt.id,
        name: opt.name,
        type: opt.type,
        priceAdjustmentPaise: opt.priceAdjustmentPaise,
      });
    }
  }
  return rows;
}

export async function createOrder(input: CreateOrderInput) {
  return await db.transaction(async (tx) => {
    const { itemsToInsert, subtotalPaise, discountPaise, taxPaise, totalPaise } =
      await prepareOrderLineItems(tx, input);

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const customizationRows = buildCustomizationRows(itemsToInsert);

    const [newOrderRows, insertedItems] = await Promise.all([
      tx
        .insert(orders)
        .values({
          id: orderId,
          orderNumber,
          orderType: input.orderType,
          tableNumber: input.orderType === "takeaway" ? null : input.tableNumber || null,
          customerName: input.customerName || null,
          notes: input.notes || null,
          status: "pending",
          paymentStatus: "unpaid",
          subtotalPaise,
          discountPaise,
          taxPaise,
          totalPaise,
        })
        .returning(),
      tx
        .insert(orderItems)
        .values(
          itemsToInsert.map((item) => ({
            id: item.id,
            orderId,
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
        .returning(),
      ...(customizationRows.length > 0
        ? [tx.insert(orderItemCustomizations).values(customizationRows)]
        : []),
    ]);

    return {
      ...newOrderRows[0],
      items: insertedItems,
    };
  });
}

/**
 * Atomic single-transaction POS checkout: validates catalog, creates order + items +
 * customization snapshots + payment record in one DB transaction with idempotency protection.
 */
export async function checkoutOrderAndPay(input: PosCheckoutInput) {
  return await db.transaction(async (tx) => {
    // 1. Idempotency check prevents duplicate orders or double payments on retries
    if (input.idempotencyKey) {
      const [existingPayment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, input.idempotencyKey));

      if (existingPayment) {
        const [[existingOrder], existingItems] = await Promise.all([
          tx.select().from(orders).where(eq(orders.id, existingPayment.orderId)),
          tx
            .select()
            .from(orderItems)
            .where(eq(orderItems.orderId, existingPayment.orderId)),
        ]);

        if (existingOrder) {
          return {
            ...existingOrder,
            items: existingItems,
            payments: [existingPayment],
            isDuplicate: true,
          };
        }
      }
    }

    // 2. Validate catalog & customizations in parallel
    const { itemsToInsert, subtotalPaise, discountPaise, taxPaise, totalPaise } =
      await prepareOrderLineItems(tx, input);

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const customizationRows = buildCustomizationRows(itemsToInsert);
    const txRef =
      input.transactionReference ||
      `${input.paymentMethod.toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`;

    // 3. Pipeline order, line items, payment, and customization rows in one flush
    const [newOrderRows, insertedItems, insertedPayments] = await Promise.all([
      tx
        .insert(orders)
        .values({
          id: orderId,
          orderNumber,
          orderType: input.orderType,
          tableNumber: input.orderType === "takeaway" ? null : input.tableNumber || null,
          customerName: input.customerName || null,
          notes: input.notes || null,
          status: "pending",
          paymentStatus: "paid",
          subtotalPaise,
          discountPaise,
          taxPaise,
          totalPaise,
        })
        .returning(),
      tx
        .insert(orderItems)
        .values(
          itemsToInsert.map((item) => ({
            id: item.id,
            orderId,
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
        .returning(),
      tx
        .insert(payments)
        .values({
          orderId,
          amountPaise: totalPaise,
          paymentMethod: input.paymentMethod,
          status: "completed",
          idempotencyKey: input.idempotencyKey || null,
          transactionReference: txRef,
        })
        .returning(),
      ...(customizationRows.length > 0
        ? [tx.insert(orderItemCustomizations).values(customizationRows)]
        : []),
    ]);

    return {
      ...newOrderRows[0],
      items: insertedItems,
      payments: insertedPayments,
      isDuplicate: false,
    };
  });
}

export async function getOrders(statusFilter?: string, limit?: number) {
  let query = db.select().from(orders);

  if (statusFilter && statusFilter !== "all") {
    const statuses = statusFilter.split(",").map((s) => s.trim());
    query = query.where(inArray(orders.status, statuses)) as typeof query;
  }

  const ordered = query.orderBy(desc(orders.createdAt));
  const orderList =
    typeof limit === "number" && limit > 0
      ? await ordered.limit(limit)
      : await ordered;

  if (orderList.length === 0) {
    return [];
  }

  // Pipeline items and payments fetches and group in O(N) Maps
  const orderIds = orderList.map((o) => o.id);
  const [allItems, allPayments] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db.select().from(payments).where(inArray(payments.orderId, orderIds)),
  ]);

  const itemsByOrder = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) || [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }

  const paymentsByOrder = new Map<string, typeof allPayments>();
  for (const p of allPayments) {
    const list = paymentsByOrder.get(p.orderId) || [];
    list.push(p);
    paymentsByOrder.set(p.orderId, list);
  }

  return orderList.map((order) => ({
    ...order,
    items: itemsByOrder.get(order.id) || [],
    payments: paymentsByOrder.get(order.id) || [],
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
    } else if (newStatus === "completed") {
      updates.completedAt = new Date();
    } else if (newStatus === "cancelled") {
      updates.cancelledAt = new Date();
      updates.cancellationReason = cancellationReason || "Order cancelled";
      // IMPORTANT: Per rule 9, consumed ingredients are NEVER restored automatically.
    }

    // Acquire row lock and enforce atomic status transition before inventory deduction
    const [updatedOrder] = await tx
      .update(orders)
      .set(updates)
      .where(and(eq(orders.id, orderId), eq(orders.status, currentStatus)))
      .returning();

    if (!updatedOrder) {
      throw new OrderTransitionError(
        "Order status was updated concurrently by another terminal. Refreshing current state."
      );
    }

    if (newStatus === "in_prep") {
      // Trigger recipe-aware inventory consumption (rolled back atomically if insufficient stock)
      await consumeIngredientsForOrder(orderId, tx);
    }

    return updatedOrder;
  });
}
