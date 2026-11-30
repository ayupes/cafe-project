import { NextRequest } from "next/server";
import { requireAuth, AuthError } from "@/server/auth";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    return apiSuccess({ user });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return apiError(err.message, err.statusCode, err.code);
    }
    const error = err as Error;
    return apiError(error.message || "Failed to authenticate", 500);
  }
}
