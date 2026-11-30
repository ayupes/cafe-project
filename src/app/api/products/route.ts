import { getMenuCategoriesAndProducts } from "@/features/pos/services/menu.service";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET() {
  try {
    const data = await getMenuCategoriesAndProducts();
    return apiSuccess(data);
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Failed to fetch menu products", 500);
  }
}
