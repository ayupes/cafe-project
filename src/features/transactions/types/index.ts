import { z } from "zod";

export const createPaymentSchema = z.object({
  orderId: z.string().uuid("Invalid order ID format"),
  amountPaise: z.number().int().positive("Payment amount must be positive in paise"),
  paymentMethod: z.enum(["cash", "card", "upi"]),
  idempotencyKey: z.string().min(1, "Idempotency key cannot be empty").optional(),
  transactionReference: z.string().optional(),
  notes: z.string().optional(),
});

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
