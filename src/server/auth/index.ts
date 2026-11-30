import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

export interface AuthUser {
  id: string;
  email: string;
  role: "manager" | "cashier" | "kitchen";
}

export class AuthError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

// ============================================================================
// RATE LIMITING FOR DEMO LOGIN (BRUTE FORCE PROTECTION)
// ============================================================================

interface RateLimitEntry {
  failedAttempts: number;
  resetAt: number;
}

const loginRateLimitMap = new Map<string, RateLimitEntry>();
const MAX_FAILED_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export function checkLoginRateLimit(ip: string): { allowed: boolean; remainingAttempts: number; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = loginRateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    return { allowed: true, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }

  if (entry.failedAttempts >= MAX_FAILED_ATTEMPTS) {
    const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, remainingAttempts: 0, retryAfterSeconds };
  }

  return { allowed: true, remainingAttempts: MAX_FAILED_ATTEMPTS - entry.failedAttempts };
}

export function recordFailedLoginAttempt(ip: string) {
  const now = Date.now();
  const entry = loginRateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    loginRateLimitMap.set(ip, {
      failedAttempts: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
  } else {
    entry.failedAttempts += 1;
  }
}

export function resetLoginRateLimit(ip: string) {
  loginRateLimitMap.delete(ip);
}

// ============================================================================
// SIGNED DEMO SESSION TOKEN (ZERO EXPOSURE OF SERVER SECRETS)
// ============================================================================

function getSessionSecret(): string {
  return (
    process.env.DEMO_SESSION_SECRET ||
    process.env.DEMO_ACCESS_TOKEN ||
    "kova-internal-session-signing-key"
  );
}

export function createSignedDemoSession(role: "manager" | "cashier" | "kitchen" = "manager"): string {
  const payload = {
    id: "demo-user-session",
    email: "demo@kova.cafe",
    role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
    nonce: crypto.randomBytes(16).toString("hex"),
  };

  const payloadEncoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadEncoded)
    .digest("base64url");

  return `${payloadEncoded}.${signature}`;
}

export function verifySignedDemoSession(sessionToken: string): AuthUser | null {
  try {
    const [payloadEncoded, signature] = sessionToken.split(".");
    if (!payloadEncoded || !signature) return null;

    const expectedSignature = crypto
      .createHmac("sha256", getSessionSecret())
      .update(payloadEncoded)
      .digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSignature);

    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const payloadJson = Buffer.from(payloadEncoded, "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson);

    if (!payload.exp || Date.now() > payload.exp) {
      return null; // Expired
    }

    return {
      id: payload.id,
      email: payload.email,
      role: payload.role,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// CSRF PROTECTION FOR COOKIE-AUTHENTICATED MUTATIONS
// ============================================================================

function verifyOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  // Safe idempotent methods do not require CSRF origin checks
  if (["GET", "HEAD", "OPTIONS"].includes(method)) {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("host");

  if (!host) return false;

  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host === host) return true;
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.host === host) return true;
    } catch {
      return false;
    }
  }

  // If both origin and referer are missing in browser context, reject state-changing cookie requests
  return false;
}

// ============================================================================
// SUPABASE AUTH & TOKEN RESOLUTION
// ============================================================================

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && anonKey) {
    return createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return null;
}

export async function getAuthUser(request: NextRequest): Promise<AuthUser | null> {
  const authHeader = request.headers.get("Authorization") || request.headers.get("authorization");
  let token: string | null = null;
  let isFromCookie = false;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else {
    // Check fallback cookies
    const demoCookie = request.cookies.get("kova-demo-token")?.value;
    if (demoCookie) {
      token = demoCookie;
      isFromCookie = true;
    } else {
      const sbCookie = request.cookies.get("sb-access-token")?.value;
      if (sbCookie) {
        token = sbCookie;
        isFromCookie = true;
      }
    }
  }

  if (!token) return null;

  // Enforce CSRF protection on state-changing cookie-authenticated requests
  if (isFromCookie && !verifyOrigin(request)) {
    throw new AuthError("Cross-site request forgery protection: origin validation failed", 403, "CSRF_ERROR");
  }

  // 1. Verify signed demo session token
  const verifiedDemoUser = verifySignedDemoSession(token);
  if (verifiedDemoUser) {
    return verifiedDemoUser;
  }

  // 2. Check Supabase Auth JWT if Supabase client is configured
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (!error && user) {
        const metadataRole = user.user_metadata?.role as "manager" | "cashier" | "kitchen" | undefined;
        return {
          id: user.id,
          email: user.email || "staff@kova.cafe",
          role: metadataRole || "manager",
        };
      }
    } catch {
      // Fall through to null
    }
  }

  return null;
}

export async function requireAuth(request: NextRequest): Promise<AuthUser> {
  const user = await getAuthUser(request);
  if (!user) {
    throw new AuthError("Authentication required. Please authenticate via demo session or Supabase Auth.", 401, "UNAUTHORIZED");
  }
  return user;
}

export async function requireRole(
  request: NextRequest,
  allowedRoles: Array<"manager" | "cashier" | "kitchen">
): Promise<AuthUser> {
  const user = await requireAuth(request);
  if (!allowedRoles.includes(user.role)) {
    throw new AuthError(
      `Access denied: required role in [${allowedRoles.join(", ")}], current role: '${user.role}'`,
      403,
      "FORBIDDEN"
    );
  }
  return user;
}

export function verifyDemoAccessCode(code: string): { valid: boolean; token?: string; user?: AuthUser } {
  const expectedCode = process.env.DEMO_ACCESS_CODE;
  if (!expectedCode || !code) {
    return { valid: false };
  }

  // Constant-time comparison to prevent timing attacks
  const codeBuf = Buffer.from(code.trim());
  const expectedBuf = Buffer.from(expectedCode.trim());

  if (codeBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(codeBuf, expectedBuf)) {
    return { valid: false };
  }

  // Create a time-limited cryptographically signed session token
  const token = createSignedDemoSession("manager");
  return {
    valid: true,
    token,
    user: {
      id: "demo-user-session",
      email: "demo@kova.cafe",
      role: "manager",
    },
  };
}
