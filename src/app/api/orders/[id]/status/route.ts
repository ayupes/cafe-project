import { NextRequest } from "next/server";
import { updateOrderStatus, OrderTransitionError } from "@/features/pos/services/order.service";
import { updateOrderStatusSchema } from "@/features/pos/types";
import { InsufficientStockError } from "@/features/inventory/services/inventory.service";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError } from "zod";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(request);
    const { id } = await params;
    const body = await request.json();
    const validatedInput = updateOrderStatusSchema.parse(body);

    const updatedOrder = await updateOrderStatus(
      id,
      validatedInput.status,
      validatedInput.reason
    );

    return apiSuccess(updatedOrder);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    if (err instanceof ZodError) {
      return apiError(err.issues.map((i) => i.message).join(", "), 400, "VALIDATION_ERROR");
    }
    if (err instanceof OrderTransitionError) {
      return apiError(err.message, 400, "INVALID_TRANSITION");
    }
    if (err instanceof InsufficientStockError) {
      return apiError(err.message, 409, "INSUFFICIENT_STOCK");
    }
    const error = err as Error;
    return apiError(error.message || "Failed to update order status", 400);
  }
}
