import { db } from "@/server/db";
import { orders, payments } from "@/server/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { CreatePaymentInput } from "../types";

export class PaymentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentValidationError";
  }
}

export async function recordPayment(input: CreatePaymentInput) {
  return await db.transaction(async (tx) => {
    // 1. Check idempotency key if provided
    if (input.idempotencyKey) {
      const [existingPayment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, input.idempotencyKey));

      if (existingPayment) {
        // Return existing payment idempotently
        return {
          payment: existingPayment,
          isDuplicate: true,
        };
      }
    }

    // 2. Fetch the target order
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, input.orderId));

    if (!order) {
      throw new PaymentValidationError(`Order not found: ${input.orderId}`);
    }

    if (order.status === "cancelled") {
      throw new PaymentValidationError("Cannot record payments for a cancelled order");
    }

    // 3. Calculate current total paid for this order
    const existingPayments = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, input.orderId),
          eq(payments.status, "completed")
        )
      );

    const alreadyPaidPaise = existingPayments.reduce(
      (sum, p) => sum + p.amountPaise,
      0
    );

    const remainingPaise = order.totalPaise - alreadyPaidPaise;

    if (remainingPaise <= 0) {
      throw new PaymentValidationError("Order is already fully paid");
    }

    if (input.amountPaise > remainingPaise) {
      throw new PaymentValidationError(
        `Overpayment rejected: payment amount (${input.amountPaise} paise) exceeds remaining balance (${remainingPaise} paise)`
      );
    }

    // 4. Insert payment record into isolated payments ledger
    const [newPayment] = await tx
      .insert(payments)
      .values({
        orderId: input.orderId,
        amountPaise: input.amountPaise,
        paymentMethod: input.paymentMethod,
        status: "completed",
        idempotencyKey: input.idempotencyKey || null,
        transactionReference: input.transactionReference || null,
        notes: input.notes || null,
      })
      .returning();

    // 5. Update order payment status consistently
    const newTotalPaid = alreadyPaidPaise + input.amountPaise;
    const newPaymentStatus =
      newTotalPaid >= order.totalPaise ? "paid" : "partially_paid";

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paymentStatus: newPaymentStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, input.orderId))
      .returning();

    return {
      payment: newPayment,
      order: updatedOrder,
      isDuplicate: false,
    };
  });
}

export async function getPaymentsForOrder(orderId: string) {
  return await db
    .select()
    .from(payments)
    .where(eq(payments.orderId, orderId));
}

export interface PaymentQueryOptions {
  limit?: number;
  offset?: number;
  status?: string;
  paymentMethod?: string;
}

export async function getPayments(options?: PaymentQueryOptions) {
  const limit = Math.min(Math.max(1, options?.limit ?? 50), 100);
  const offset = Math.max(0, options?.offset ?? 0);

  const conditions = [];
  if (options?.status && options.status !== "all") {
    conditions.push(eq(payments.status, options.status));
  }
  if (options?.paymentMethod && options.paymentMethod !== "all") {
    conditions.push(eq(payments.paymentMethod, options.paymentMethod));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // 1. Fetch paginated payments joined with orders
  const rows = await db
    .select({
      id: payments.id,
      orderId: payments.orderId,
      amountPaise: payments.amountPaise,
      paymentMethod: payments.paymentMethod,
      status: payments.status,
      idempotencyKey: payments.idempotencyKey,
      transactionReference: payments.transactionReference,
      notes: payments.notes,
      createdAt: payments.createdAt,
      orderNumber: orders.orderNumber,
      orderType: orders.orderType,
      customerName: orders.customerName,
      orderTotalPaise: orders.totalPaise,
    })
    .from(payments)
    .leftJoin(orders, eq(payments.orderId, orders.id))
    .where(whereClause)
    .orderBy(desc(payments.createdAt))
    .limit(limit)
    .offset(offset);

  // 2. Fetch total count
  const [countResult] = await db
    .select({ total: sql<number>`count(${payments.id})::int` })
    .from(payments)
    .where(whereClause);

  const total = countResult?.total ?? 0;

  // 3. Compute ledger summary stats across all completed payments
  const [summaryResult] = await db
    .select({
      totalSettledVolumePaise: sql<number>`coalesce(sum(case when ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      totalTransactionsCount: sql<number>`count(${payments.id})::int`,
      upiCount: sql<number>`count(case when ${payments.paymentMethod} = 'upi' and ${payments.status} = 'completed' then 1 else null end)::int`,
      upiPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'upi' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      cardCount: sql<number>`count(case when ${payments.paymentMethod} = 'card' and ${payments.status} = 'completed' then 1 else null end)::int`,
      cardPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'card' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      cashCount: sql<number>`count(case when ${payments.paymentMethod} = 'cash' and ${payments.status} = 'completed' then 1 else null end)::int`,
      cashPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'cash' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
    })
    .from(payments);

  const totalSettled = summaryResult?.totalSettledVolumePaise ?? 0;
  const upiCount = summaryResult?.upiCount ?? 0;
  const cardCount = summaryResult?.cardCount ?? 0;
  const cashCount = summaryResult?.cashCount ?? 0;
  const settledCount = upiCount + cardCount + cashCount;

  const upiSharePct = settledCount > 0 ? Math.round((upiCount / settledCount) * 100) : 0;
  const cardSharePct = settledCount > 0 ? Math.round((cardCount / settledCount) * 100) : 0;
  const cashSharePct = settledCount > 0 ? Math.max(0, 100 - upiSharePct - cardSharePct) : 0;

  return {
    payments: rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.orderNumber || "UNKNOWN",
      orderType: r.orderType || "dine_in",
      customerName: r.customerName || "Guest",
      orderTotalPaise: r.orderTotalPaise || r.amountPaise,
      amountPaise: r.amountPaise,
      paymentMethod: r.paymentMethod,
      status: r.status,
      idempotencyKey: r.idempotencyKey,
      transactionReference: r.transactionReference,
      createdAt: r.createdAt.toISOString(),
    })),
    pagination: {
      limit,
      offset,
      total,
    },
    summary: {
      totalSettledVolumePaise: totalSettled,
      totalTransactionsCount: summaryResult?.totalTransactionsCount ?? 0,
      methodMix: {
        upiCount,
        upiPaise: summaryResult?.upiPaise ?? 0,
        upiSharePct,
        cardCount,
        cardPaise: summaryResult?.cardPaise ?? 0,
        cardSharePct,
        cashCount,
        cashPaise: summaryResult?.cashPaise ?? 0,
        cashSharePct,
      },
    },
  };
}
