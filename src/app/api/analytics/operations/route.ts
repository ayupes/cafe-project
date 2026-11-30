import { NextRequest } from "next/server";
import { getOperationsAndInventoryAnalytics } from "@/features/analytics/services/analytics.service";
import { apiSuccess, apiError } from "@/lib/api-response";
import { requireAuth, AuthError } from "@/server/auth";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    const days = searchParams.get("days") || undefined;

    const data = await getOperationsAndInventoryAnalytics({ from, to, days });
    return apiSuccess(data);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to retrieve operations analytics", 500);
  }
}
