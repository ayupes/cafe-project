import { NextRequest } from "next/server";
import { restockIngredient } from "@/features/inventory/services/inventory.service";
import { restockSchema } from "@/features/inventory/types";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";
import { ZodError } from "zod";

export async function POST(request: NextRequest) {
  try {
    await requireAuth(request);
    const body = await request.json();
    const validatedInput = restockSchema.parse(body);
    const result = await restockIngredient(validatedInput);
    return apiSuccess(result, 201);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    if (err instanceof ZodError) {
      return apiError(err.issues.map((i) => i.message).join(", "), 400, "VALIDATION_ERROR");
    }
    const error = err as Error;
    return apiError(error.message || "Failed to restock ingredient", 400);
  }
}
