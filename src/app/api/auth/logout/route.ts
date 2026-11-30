import { NextRequest } from "next/server";
import { apiSuccess } from "@/lib/api-response";

export async function POST(request: NextRequest) {
  // Validate origin for CSRF protection when origin header is supplied
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              message: "Invalid request origin",
              code: "CSRF_ERROR",
            },
          }),
          {
            status: 403,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
    } catch {
      // If URL parsing fails, ignore and proceed with logout
    }
  }

  const response = apiSuccess({ message: "Logged out successfully" });

  // Clear demo session cookie server-side with matching attributes
  response.cookies.set("kova-demo-token", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
