import { z } from "zod";

export const restockSchema = z.object({
  ingredientId: z.string().uuid("Invalid ingredient ID format"),
  quantity: z.number().int().positive("Quantity must be a positive integer in base units"),
  reason: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export type RestockInput = z.infer<typeof restockSchema>;
