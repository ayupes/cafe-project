import { NextRequest } from "next/server";
import { recordPayment, PaymentValidationError } from "@/features/transactions/services/payment.service";
import { createPaymentSchema } from "@/features/transactions/types";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError } from "zod";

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
