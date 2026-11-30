import { NextRequest } from "next/server";
import { getProductPerformance } from "@/features/analytics/services/analytics.service";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    const days = searchParams.get("days") || undefined;

    const data = await getProductPerformance({ from, to, days });
    return apiSuccess(data);
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve product performance", 500);
  }
}
