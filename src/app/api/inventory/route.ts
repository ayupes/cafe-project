import { NextRequest } from "next/server";
import { getAllIngredients } from "@/features/inventory/services/inventory.service";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const ingredients = await getAllIngredients();
    return apiSuccess(ingredients);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to fetch inventory", 500);
  }
}
