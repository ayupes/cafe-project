import { db } from "@/server/db";
import { orders, payments } from "@/server/db/schema";
import { eq, and } from "drizzle-orm";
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
