import { db } from "@/server/db";
import { orders, payments, refunds } from "@/server/db/schema";
import { eq, and, or, ilike, gte, lte, desc, sql, inArray } from "drizzle-orm";
import { CreatePaymentInput } from "../types";

const CAFE_UTC_OFFSET = "+05:30";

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
  search?: string;
  from?: string;
  to?: string;
}

export async function getPayments(options?: PaymentQueryOptions) {
  const limit = Math.min(Math.max(1, options?.limit ?? 25), 100);
  const offset = Math.max(0, options?.offset ?? 0);
  const searchTerm = options?.search?.trim();

  const conditions = [];
  if (options?.status && options.status !== "all") {
    conditions.push(eq(payments.status, options.status));
  }
  if (options?.paymentMethod && options.paymentMethod !== "all") {
    conditions.push(eq(payments.paymentMethod, options.paymentMethod));
  }
  if (options?.from) {
    conditions.push(
      gte(payments.createdAt, new Date(`${options.from}T00:00:00.000${CAFE_UTC_OFFSET}`))
    );
  }
  if (options?.to) {
    conditions.push(
      lte(payments.createdAt, new Date(`${options.to}T23:59:59.999${CAFE_UTC_OFFSET}`))
    );
  }
  if (searchTerm) {
    const pattern = `%${searchTerm}%`;
    conditions.push(
      or(
        ilike(orders.orderNumber, pattern),
        ilike(payments.transactionReference, pattern),
        ilike(orders.customerName, pattern)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // 1. Fetch paginated payments joined with orders (newest first, deterministic tie-breaker)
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
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(limit)
    .offset(offset);

  // Fetch completed refunds for the current page rows
  const pagePaymentIds = rows.map((r) => r.id);
  const pageRefundMap = new Map<string, number>();
  if (pagePaymentIds.length > 0) {
    const pageRefunds = await db
      .select({
        paymentId: refunds.paymentId,
        refundedPaise: sql<number>`coalesce(sum(${refunds.amountPaise}), 0)::int`,
      })
      .from(refunds)
      .where(
        and(
          inArray(refunds.paymentId, pagePaymentIds),
          eq(refunds.status, "completed")
        )
      )
      .groupBy(refunds.paymentId);

    for (const r of pageRefunds) {
      pageRefundMap.set(r.paymentId, r.refundedPaise);
    }
  }

  // 2. Fetch total count matching exact filter semantics
  const [countResult] = await db
    .select({ total: sql<number>`count(${payments.id})::int` })
    .from(payments)
    .leftJoin(orders, eq(payments.orderId, orders.id))
    .where(whereClause);

  const total = countResult?.total ?? 0;

  // 3. Compute summary stats matching exact filter semantics
  const [summaryResult] = await db
    .select({
      grossCollectedPaise: sql<number>`coalesce(sum(case when ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      totalTransactionsCount: sql<number>`count(${payments.id})::int`,
      upiCount: sql<number>`count(case when ${payments.paymentMethod} = 'upi' and ${payments.status} = 'completed' then 1 else null end)::int`,
      upiPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'upi' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      cardCount: sql<number>`count(case when ${payments.paymentMethod} = 'card' and ${payments.status} = 'completed' then 1 else null end)::int`,
      cardPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'card' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
      cashCount: sql<number>`count(case when ${payments.paymentMethod} = 'cash' and ${payments.status} = 'completed' then 1 else null end)::int`,
      cashPaise: sql<number>`coalesce(sum(case when ${payments.paymentMethod} = 'cash' and ${payments.status} = 'completed' then ${payments.amountPaise} else 0 end), 0)::int`,
    })
    .from(payments)
    .leftJoin(orders, eq(payments.orderId, orders.id))
    .where(whereClause);

  const [refundSummary] = await db
    .select({
      totalRefundedPaise: sql<number>`coalesce(sum(${refunds.amountPaise}), 0)::int`,
    })
    .from(refunds)
    .innerJoin(payments, eq(refunds.paymentId, payments.id))
    .leftJoin(orders, eq(payments.orderId, orders.id))
    .where(
      whereClause
        ? and(whereClause, eq(refunds.status, "completed"))
        : eq(refunds.status, "completed")
    );

  const grossCollectedPaise = summaryResult?.grossCollectedPaise ?? 0;
  const totalRefundedPaise = refundSummary?.totalRefundedPaise ?? 0;
  const netCollectedPaise = Math.max(0, grossCollectedPaise - totalRefundedPaise);

  const upiCount = summaryResult?.upiCount ?? 0;
  const cardCount = summaryResult?.cardCount ?? 0;
  const cashCount = summaryResult?.cashCount ?? 0;
  const upiPaise = summaryResult?.upiPaise ?? 0;
  const cardPaise = summaryResult?.cardPaise ?? 0;
  const cashPaise = summaryResult?.cashPaise ?? 0;

  // Share of collected value (not transaction count)
  const upiSharePct =
    grossCollectedPaise > 0 ? Math.round((upiPaise / grossCollectedPaise) * 100) : 0;
  const cardSharePct =
    grossCollectedPaise > 0 ? Math.round((cardPaise / grossCollectedPaise) * 100) : 0;
  const cashSharePct =
    grossCollectedPaise > 0
      ? Math.max(0, 100 - upiSharePct - cardSharePct)
      : 0;

  return {
    payments: rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.orderNumber || "UNKNOWN",
      orderType: r.orderType || "dine_in",
      customerName: r.customerName?.trim() || null,
      orderTotalPaise: r.orderTotalPaise ?? r.amountPaise,
      amountPaise: r.amountPaise,
      refundedPaise: pageRefundMap.get(r.id) ?? 0,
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
      totalSettledVolumePaise: netCollectedPaise,
      grossCollectedPaise,
      totalRefundedPaise,
      netCollectedPaise,
      totalTransactionsCount: summaryResult?.totalTransactionsCount ?? 0,
      methodMix: {
        upiCount,
        upiPaise,
        upiSharePct,
        cardCount,
        cardPaise,
        cardSharePct,
        cashCount,
        cashPaise,
        cashSharePct,
      },
    },
  };
}
