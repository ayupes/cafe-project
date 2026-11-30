import { NextRequest } from "next/server";
import { getOrderById } from "@/features/pos/services/order.service";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const order = await getOrderById(id);
    if (!order) {
      return apiError(`Order not found: ${id}`, 404, "NOT_FOUND");
    }
    return apiSuccess(order);
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve order", 500);
  }
}
