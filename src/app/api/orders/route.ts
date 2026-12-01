import { NextRequest } from "next/server";
import { createOrder, getOrders } from "@/features/pos/services/order.service";
import { createOrderSchema } from "@/features/pos/types";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError } from "zod";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;
    const statusFilter = searchParams.get("status") || undefined;
    const limitParam = searchParams.get("limit");
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : undefined;
    const limit =
      parsedLimit && Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 500)
        : undefined;
    const orders = await getOrders(statusFilter, limit);
    return apiSuccess(orders);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to query orders", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAuth(request);
    const body = await request.json();
    const validatedInput = createOrderSchema.parse(body);
    const order = await createOrder(validatedInput);
    return apiSuccess(order, 201);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    if (err instanceof ZodError) {
      return apiError(err.issues.map((i) => i.message).join(", "), 400, "VALIDATION_ERROR");
    }
    const error = err as Error;
    return apiError(error.message || "Failed to create order", 400);
  }
}
