import { z } from "zod";

export const createOrderItemSchema = z.object({
  productId: z.string().uuid("Invalid product ID format"),
  quantity: z.number().int().positive("Quantity must be a positive integer"),
  customizationOptionIds: z.array(z.string().uuid("Invalid customization option ID")).optional(),
  selectedSize: z.string().optional(),
  notes: z.string().optional(),
});

export const createOrderSchema = z.object({
  orderType: z.enum(["dine_in", "takeaway", "delivery"]).default("dine_in"),
  tableNumber: z.string().optional(),
  customerName: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(createOrderItemSchema).min(1, "Order must contain at least one item"),
});

export type CreateOrderItemInput = z.infer<typeof createOrderItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const updateOrderStatusSchema = z.object({
  status: z.enum(["pending", "in_prep", "ready", "completed", "cancelled"]),
  reason: z.string().optional(),
});

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const posCheckoutSchema = createOrderSchema.extend({
  paymentMethod: z.enum(["cash", "card", "upi"]),
  idempotencyKey: z.string().min(8).max(128).optional(),
  transactionReference: z.string().max(128).optional(),
});

export type PosCheckoutInput = z.infer<typeof posCheckoutSchema>;
