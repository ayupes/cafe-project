import { getSalesOverview } from "@/features/analytics/services/analytics.service";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET() {
  try {
    const overview = await getSalesOverview();
    return apiSuccess(overview);
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve sales overview", 500);
  }
}
