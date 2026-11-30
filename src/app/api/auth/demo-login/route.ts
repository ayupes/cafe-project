import { NextRequest } from "next/server";
import {
  verifyDemoAccessCode,
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
} from "@/server/auth";
import { apiSuccess, apiError } from "@/lib/api-response";

export async function POST(request: NextRequest) {
  // 1. IP-based rate limiting to prevent brute-force attacks
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";

  const rateCheck = checkLoginRateLimit(clientIp);
  if (!rateCheck.allowed) {
    const response = apiError(
      `Too many failed attempts. Please wait ${rateCheck.retryAfterSeconds} seconds before trying again.`,
      429,
      "RATE_LIMIT_EXCEEDED"
    );
    response.headers.set("Retry-After", String(rateCheck.retryAfterSeconds || 60));
    return response;
  }

  try {
    const body = await request.json();
    const accessCode = body?.accessCode;

    if (!accessCode || typeof accessCode !== "string") {
      return apiError("Missing required accessCode parameter", 400, "INVALID_REQUEST");
    }

    const result = verifyDemoAccessCode(accessCode);
    if (!result.valid || !result.token) {
      recordFailedLoginAttempt(clientIp);
      return apiError("Invalid demo access code", 401, "INVALID_CREDENTIALS");
    }

    // Reset failed attempts on success
    resetLoginRateLimit(clientIp);

    const response = apiSuccess({
      message: "Demo session established successfully",
      token: result.token, // Signed, expiring session token (no server secrets)
      user: result.user,
    });

    // 2. Secure HttpOnly, SameSite cookie (no localStorage requirement)
    response.cookies.set("kova-demo-token", result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return response;
  } catch (err: unknown) {
    const error = err as Error;
    return apiError(error.message || "Authentication failed", 500);
  }
}
