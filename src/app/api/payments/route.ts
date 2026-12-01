import { NextRequest } from "next/server";
import {
  recordPayment,
  getPayments,
  PaymentValidationError,
} from "@/features/transactions/services/payment.service";
import { createPaymentSchema } from "@/features/transactions/types";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError, z } from "zod";

const paymentsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).optional(),
    status: z.enum(["all", "pending", "completed", "failed", "refunded"]).optional(),
    paymentMethod: z.enum(["all", "upi", "card", "cash"]).optional(),
    search: z.string().max(120).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid 'from' date").optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid 'to' date").optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "'from' date cannot be after 'to' date",
  });

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;

    const query = paymentsQuerySchema.parse({
      limit: searchParams.get("limit") ?? undefined,
      offset: searchParams.get("offset") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      paymentMethod: searchParams.get("paymentMethod") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      from: searchParams.get("from") || undefined,
      to: searchParams.get("to") || undefined,
    });

    const result = await getPayments(query);
    return apiSuccess(result);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    if (err instanceof ZodError) {
      return apiError(err.issues.map((i) => i.message).join(", "), 400, "VALIDATION_ERROR");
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
