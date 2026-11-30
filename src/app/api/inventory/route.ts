import { getAllIngredients } from "@/features/inventory/services/inventory.service";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET() {
  try {
    const ingredients = await getAllIngredients();
    return apiSuccess(ingredients);
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Failed to fetch inventory", 500);
  }
}
