import { NextRequest } from "next/server";
import { POST as demoLoginHandler } from "../src/app/api/auth/demo-login/route";
import { GET as meHandler } from "../src/app/api/auth/me/route";
import { GET as productsHandler } from "../src/app/api/products/route";
import { GET as ordersHandler } from "../src/app/api/orders/route";
import { GET as inventoryHandler } from "../src/app/api/inventory/route";
import { GET as analyticsOverviewHandler } from "../src/app/api/analytics/overview/route";
import { POST as paymentsHandler } from "../src/app/api/payments/route";
import { createSignedDemoSession, resetLoginRateLimit } from "../src/server/auth";
import { config } from "dotenv";

config();

async function runAuthSecurityTests() {
  console.log("==================================================");
  console.log("     KOVA AUTHENTICATION & SECURITY TEST SUITE    ");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, message: string) {
    if (!condition) {
      console.error(`❌ FAILED: ${message}`);
      failed++;
      throw new Error(message);
    } else {
      console.log(`✅ PASSED: ${message}`);
      passed++;
    }
  }

  // Helper to create simulated requests
  function makeRequest(
    url: string,
    method = "GET",
    body?: unknown,
    token?: string,
    cookie?: string,
    origin?: string
  ) {
    const headers = new Headers();
    headers.set("Host", "localhost:3000");

    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (cookie) {
      headers.set("Cookie", `kova-demo-token=${cookie}`);
    }
    if (origin) {
      headers.set("Origin", origin);
    }
    if (body) {
      headers.set("Content-Type", "application/json");
    }

    return new NextRequest(new URL(url, "http://localhost:3000"), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  // 1. Public Menu Access
  console.log("\n--- Test 1: Public Menu Access ---");
  const menuRes = await productsHandler();
  assert(menuRes.status === 200, "Public menu browsing succeeds without credentials (200 OK)");

  // 2. Anonymous Access Restrictions
  console.log("\n--- Test 2: Anonymous Access Restrictions ---");
  const anonOrdersGet = makeRequest("/api/orders");
  const anonOrdersRes = await ordersHandler(anonOrdersGet);
  assert(anonOrdersRes.status === 401, "Anonymous GET /api/orders rejected (401 Unauthorized)");

  const anonInvGet = makeRequest("/api/inventory");
  const anonInvRes = await inventoryHandler(anonInvGet);
  assert(anonInvRes.status === 401, "Anonymous GET /api/inventory rejected (401 Unauthorized)");

  const anonAnalytics = makeRequest("/api/analytics/overview");
  const anonAnalyticsRes = await analyticsOverviewHandler(anonAnalytics);
  assert(anonAnalyticsRes.status === 401, "Anonymous GET /api/analytics/overview rejected (401 Unauthorized)");

  // 3. Demo Login Flow & Brute-Force Rate Limiting
  console.log("\n--- Test 3: Demo Login Flow & Rate Limiting ---");
  const testIp = "192.168.1.100";
  resetLoginRateLimit(testIp);

  // 5 failed attempts
  for (let i = 1; i <= 5; i++) {
    const failedReq = makeRequest("/api/auth/demo-login", "POST", { accessCode: "wrong-code" });
    failedReq.headers.set("x-forwarded-for", testIp);
    const failedRes = await demoLoginHandler(failedReq);
    assert(failedRes.status === 401, `Failed attempt #${i} returned 401`);
  }

  // 6th failed attempt should trigger 429 Too Many Requests
  const throttledReq = makeRequest("/api/auth/demo-login", "POST", { accessCode: "wrong-code" });
  throttledReq.headers.set("x-forwarded-for", testIp);
  const throttledRes = await demoLoginHandler(throttledReq);
  assert(throttledRes.status === 429, "6th failed attempt triggered 429 Rate Limit Exceeded");

  // Reset rate limit for test IP
  resetLoginRateLimit(testIp);

  // Valid login
  const validCode = process.env.DEMO_ACCESS_CODE || "kova2026";
  const validReq = makeRequest("/api/auth/demo-login", "POST", { accessCode: validCode });
  validReq.headers.set("x-forwarded-for", testIp);
  const validRes = await demoLoginHandler(validReq);
  const validBody = await validRes.json();

  assert(validRes.status === 200, "Valid demo login succeeds (200 OK)");
  assert(!!validBody.data.token, "Login returned signed session token");
  assert(validBody.data.token !== process.env.DEMO_ACCESS_TOKEN, "Session token is signed HMAC, NOT raw server secret");

  // Check HttpOnly Cookie
  const setCookie = validRes.headers.get("set-cookie");
  assert(!!setCookie && setCookie.includes("kova-demo-token="), "Sets 'kova-demo-token' cookie");
  assert(!!setCookie && setCookie.toLowerCase().includes("httponly"), "Cookie has 'HttpOnly' flag");
  assert(!!setCookie && setCookie.toLowerCase().includes("samesite=lax"), "Cookie has 'SameSite=Lax' flag");

  // 4. Authenticated API Access via Signed Bearer Token
  console.log("\n--- Test 4: Authenticated Access with Signed Token ---");
  const signedToken = createSignedDemoSession("manager");

  const meReq = makeRequest("/api/auth/me", "GET", null, signedToken);
  const meRes = await meHandler(meReq);
  const meBody = await meRes.json();
  assert(meRes.status === 200, "Signed session token accepted (200 OK)");
  assert(meBody.data.user.role === "manager", "User has manager role from signed session");

  const authAnalytics = makeRequest("/api/analytics/overview?days=30", "GET", null, signedToken);
  const authAnalyticsRes = await analyticsOverviewHandler(authAnalytics);
  assert(authAnalyticsRes.status === 200, "Authenticated GET /api/analytics/overview succeeds");

  // 5. CSRF Protection for Cookie-Authenticated Requests
  console.log("\n--- Test 5: CSRF Protection for Cookie Sessions ---");

  // State-changing POST with cookie from malicious cross-origin site
  const crossOriginReq = makeRequest(
    "/api/payments",
    "POST",
    { amountPaise: 1000 },
    undefined,
    signedToken, // via cookie
    "https://malicious-site.com" // Cross-origin Origin header
  );
  const csrfRes = await paymentsHandler(crossOriginReq);
  assert(csrfRes.status === 403, "Cross-origin cookie POST rejected with 403 CSRF Error");

  // State-changing POST with cookie from legitimate same-origin
  // (Will pass CSRF check and reach validation)
  const sameOriginReq = makeRequest(
    "/api/payments",
    "POST",
    { amountPaise: 1000, orderId: "invalid-uuid", paymentMethod: "cash" },
    undefined,
    signedToken, // via cookie
    "http://localhost:3000" // Same-origin Origin header
  );
  const sameOriginRes = await paymentsHandler(sameOriginReq);
  assert(sameOriginRes.status !== 403, "Same-origin cookie POST passed CSRF check");

  console.log("\n==================================================");
  console.log(`   ALL AUTH SECURITY TESTS PASSED: ${passed}/${passed + failed}`);
  console.log("==================================================");
}

runAuthSecurityTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Auth security tests failed:", err);
    process.exit(1);
  });
