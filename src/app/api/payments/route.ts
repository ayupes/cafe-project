import { NextRequest } from "next/server";
import {
  recordPayment,
  getPayments,
  PaymentValidationError,
} from "@/features/transactions/services/payment.service";
import { createPaymentSchema } from "@/features/transactions/types";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError } from "zod";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;

    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");
    const status = searchParams.get("status") || undefined;
    const paymentMethod = searchParams.get("paymentMethod") || undefined;

    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    const offset = offsetParam ? parseInt(offsetParam, 10) : undefined;

    const result = await getPayments({
      limit: isNaN(limit!) ? undefined : limit,
      offset: isNaN(offset!) ? undefined : offset,
      status,
      paymentMethod,
    });

    return apiSuccess(result);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve payment records", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAuth(request);
    const body = await request.json();
    const validatedInput = createPaymentSchema.parse(body);
    const result = await recordPayment(validatedInput);
    return apiSuccess(result, result.isDuplicate ? 200 : 201);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    if (err instanceof ZodError) {
      return apiError(err.issues.map((i) => i.message).join(", "), 400, "VALIDATION_ERROR");
    }
    if (err instanceof PaymentValidationError) {
      return apiError(err.message, 400, "PAYMENT_ERROR");
    }
    const error = err as Error;
    return apiError(error.message || "Failed to process payment", 400);
  }
}
