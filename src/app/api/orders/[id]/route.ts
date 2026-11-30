import { NextRequest } from "next/server";
import { getOrderById } from "@/features/pos/services/order.service";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(request);
    const { id } = await params;
    const order = await getOrderById(id);
    if (!order) {
      return apiError(`Order not found: ${id}`, 404, "NOT_FOUND");
    }
    return apiSuccess(order);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve order", 500);
  }
}
