import { NextRequest } from "next/server";
import { POST as logoutHandler } from "../src/app/api/auth/logout/route";
import { GET as ordersHandler, POST as createOrderHandler } from "../src/app/api/orders/route";
import { PATCH as updateStatusHandler } from "../src/app/api/orders/[id]/status/route";
import { GET as getPaymentsHandler, POST as createPaymentHandler } from "../src/app/api/payments/route";
import { GET as analyticsOverviewHandler } from "../src/app/api/analytics/overview/route";
import { createSignedDemoSession } from "../src/server/auth";
import { db } from "../src/server/db";
import { products, stockMovements } from "../src/server/db/schema";
import { eq } from "drizzle-orm";
import { config } from "dotenv";

config();

async function runMilestone6Verification() {
  console.log("==================================================");
  console.log("  KOVA MILESTONE 6: INTEGRATION REPAIR TEST SUITE ");
  console.log("==================================================");

  let passed = 0;

  function assert(condition: boolean, message: string) {
    if (!condition) {
      console.error(`❌ FAILED: ${message}`);
      throw new Error(message);
    } else {
      console.log(`✅ PASSED: ${message}`);
      passed++;
    }
  }

  function makeRequest(
    url: string,
    options: {
      method?: string;
      body?: unknown;
      cookieToken?: string;
      headers?: Record<string, string>;
    } = {}
  ): NextRequest {
    const headers = new Headers(options.headers || {});
    headers.set("Host", "localhost:3000");
    headers.set("Origin", "http://localhost:3000");

    if (options.body) {
      headers.set("Content-Type", "application/json");
    }
    if (options.cookieToken) {
      headers.set("Cookie", `kova-demo-token=${options.cookieToken}`);
    }

    return new NextRequest(new URL(url, "http://localhost:3000"), {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  }

  // Pre-generate a valid authenticated demo session token
  const validToken = createSignedDemoSession();

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Anonymous access to GET /api/payments is rejected (401)
    // ------------------------------------------------------------------------
    console.log("\n[Test 1] Verifying anonymous access to GET /api/payments is rejected...");
    const anonPayReq = makeRequest("http://localhost:3000/api/payments");
    const anonPayRes = await getPaymentsHandler(anonPayReq);
    assert(anonPayRes.status === 401, "Anonymous GET /api/payments rejected with 401 Unauthorized");
    const anonPayJson = await anonPayRes.json();
    assert(anonPayJson.success === false, "Anonymous response has success: false");

    // ------------------------------------------------------------------------
    // TEST 2: Authenticated GET /api/payments returns real PostgreSQL payments
    // ------------------------------------------------------------------------
    console.log("\n[Test 2] Verifying authenticated GET /api/payments returns genuine payment ledger records...");
    const authPayReq = makeRequest("http://localhost:3000/api/payments?limit=10", {
      cookieToken: validToken,
    });
    const authPayRes = await getPaymentsHandler(authPayReq);
    assert(authPayRes.status === 200, "Authenticated GET /api/payments returned 200 OK");
    const authPayJson = await authPayRes.json();
    assert(authPayJson.success === true, "Response reports success: true");
    assert(Array.isArray(authPayJson.data.payments), "Returns payments array");
    assert(authPayJson.data.payments.length > 0, "Contains real payment records from database");
    assert(typeof authPayJson.data.summary.totalSettledVolumePaise === "number", "Returns real settled volume in paise");
    assert(authPayJson.data.summary.totalTransactionsCount > 0, "Reports genuine transaction count from DB");
    assert(typeof authPayJson.data.summary.methodMix.upiSharePct === "number", "Reports genuine UPI mix percentage");
    assert(typeof authPayJson.data.summary.methodMix.cardSharePct === "number", "Reports genuine Card mix percentage");

    // ------------------------------------------------------------------------
    // TEST 3: POST /api/auth/logout clears HttpOnly session cookie
    // ------------------------------------------------------------------------
    console.log("\n[Test 3] Verifying POST /api/auth/logout clears demo session cookie...");
    const logoutReq = makeRequest("http://localhost:3000/api/auth/logout", {
      method: "POST",
      cookieToken: validToken,
    });
    const logoutRes = await logoutHandler(logoutReq);
    assert(logoutRes.status === 200, "POST /api/auth/logout returned 200 OK");
    const setCookie = logoutRes.headers.get("set-cookie") || "";
    assert(setCookie.includes("kova-demo-token="), "Set-Cookie header targets kova-demo-token");
    assert(setCookie.includes("Max-Age=0") || setCookie.includes("max-age=0") || setCookie.includes("expires="), "Cookie is cleared via Max-Age=0 / expired");

    // ------------------------------------------------------------------------
    // TEST 4: Authoritative Order Pricing & 0 Tax Agreement
    // ------------------------------------------------------------------------
    console.log("\n[Test 4] Verifying order pricing: catalog price authoritative, taxPaise = 0, total = subtotal...");
    const [cappuccino] = await db.select().from(products).where(eq(products.slug, "cappuccino"));
    assert(!!cappuccino, "Found cappuccino in database catalogue");

    const orderReq = makeRequest("http://localhost:3000/api/orders", {
      method: "POST",
      cookieToken: validToken,
      body: {
        orderType: "dine_in",
        tableNumber: "T-99",
        customerName: "Integration Test User",
        items: [
          {
            productId: cappuccino.id,
            quantity: 2,
            notes: "Size: Large 12oz; Addons: Barista Oat Milk",
          },
        ],
      },
    });

    const orderRes = await createOrderHandler(orderReq);
    const orderJson = await orderRes.json();
    if (orderRes.status !== 201) {
      console.error("Order creation failed with status:", orderRes.status, orderJson);
    }
    assert(orderRes.status === 201, "Order created with 201 Created");
    const createdOrder = orderJson.data;

    // Verify: Unit price is authoritative (cappuccino.pricePaise)
    assert(createdOrder.items[0].unitPricePaise === cappuccino.pricePaise, "Line item unit price is strictly catalog price");
    const expectedSubtotal = cappuccino.pricePaise * 2;
    assert(createdOrder.subtotalPaise === expectedSubtotal, "Subtotal is exact product price * quantity");
    assert(createdOrder.taxPaise === 0, "Backend taxPaise is strictly 0 (inclusive tax policy)");
    assert(createdOrder.totalPaise === expectedSubtotal, "Total due strictly equals subtotal (no extra client 5% GST)");

    // ------------------------------------------------------------------------
    // TEST 5: Payment Amount equals recorded ledger amount
    // ------------------------------------------------------------------------
    console.log("\n[Test 5] Verifying payment records exact order total...");
    const payReq = makeRequest("http://localhost:3000/api/payments", {
      method: "POST",
      cookieToken: validToken,
      body: {
        orderId: createdOrder.id,
        amountPaise: createdOrder.totalPaise,
        paymentMethod: "upi",
        idempotencyKey: `test-m6-pay-${createdOrder.id}`,
        transactionReference: "UPI-TEST-99999",
      },
    });

    const payRes = await createPaymentHandler(payReq);
    assert(payRes.status === 201, "Payment created with 201 Created");
    const payJson = await payRes.json();
    assert(payJson.data.payment.amountPaise === createdOrder.totalPaise, "Payment amount strictly matches order total");
    assert(payJson.data.order.paymentStatus === "paid", "Order status successfully updated to 'paid'");

    // ------------------------------------------------------------------------
    // TEST 6: GET /api/orders includes populated payments
    // ------------------------------------------------------------------------
    console.log("\n[Test 6] Verifying GET /api/orders returns orders with payments array...");
    const ordersReq = makeRequest("http://localhost:3000/api/orders", {
      cookieToken: validToken,
    });
    const ordersRes = await ordersHandler(ordersReq);
    assert(ordersRes.status === 200, "GET /api/orders returned 200 OK");
    const ordersJson = await ordersRes.json();
    const retrievedOrder = ordersJson.data.find((o: { id: string }) => o.id === createdOrder.id);
    assert(!!retrievedOrder, "Created order found in GET /api/orders");
    assert(Array.isArray(retrievedOrder.payments), "Order contains payments array");
    assert(retrievedOrder.payments.length === 1, "Order has exactly 1 recorded payment");
    assert(retrievedOrder.payments[0].amountPaise === createdOrder.totalPaise, "Payment in orders list matches order amount");

    // ------------------------------------------------------------------------
    // TEST 7: Analytics Overview returns genuine database numbers
    // ------------------------------------------------------------------------
    console.log("\n[Test 7] Verifying GET /api/analytics/overview returns real PostgreSQL aggregations...");
    const analyticsReq = makeRequest("http://localhost:3000/api/analytics/overview?days=30", {
      cookieToken: validToken,
    });
    const analyticsRes = await analyticsOverviewHandler(analyticsReq);
    assert(analyticsRes.status === 200, "GET /api/analytics/overview returned 200 OK");
    const analyticsJson = await analyticsRes.json();
    assert(analyticsJson.data.summary.netSalesPaise > 0, "Real net sales in paise > 0");
    assert(analyticsJson.data.summary.paidOrdersCount > 0, "Real paid orders count > 0");
    assert(analyticsJson.data.summary.averageOrderValuePaise > 0, "Real AOV in paise > 0");
    assert(Array.isArray(analyticsJson.data.bestsellingProducts), "Returns bestselling products list");
    assert(analyticsJson.data.bestsellingProducts.length > 0, "Bestselling products list is populated from DB");

    // ------------------------------------------------------------------------
    // TEST 8: Kitchen preparation deducts recipe inventory
    // ------------------------------------------------------------------------
    console.log("\n[Test 8] Verifying kitchen status update to 'in_prep' deducts recipe ingredients...");
    const statusReq = makeRequest(`http://localhost:3000/api/orders/${createdOrder.id}/status`, {
      method: "PATCH",
      cookieToken: validToken,
      body: {
        status: "in_prep",
      },
    });

    const statusRes = await updateStatusHandler(statusReq, {
      params: Promise.resolve({ id: createdOrder.id }),
    });
    assert(statusRes.status === 200, "PATCH order status to 'in_prep' returned 200 OK");

    // Verify stock movements were recorded for this order
    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.orderId, createdOrder.id));
    assert(movements.length > 0, "Recipe ingredient consumption records created in stockMovements");
    assert(movements.every((m) => m.movementType === "consumption" && m.quantity > 0), "Stock movements are positive consumption quantities of type 'consumption'");

    // ------------------------------------------------------------------------
    // TEST 9: Failed operations reject fake success
    // ------------------------------------------------------------------------
    console.log("\n[Test 9] Verifying invalid status transition is rejected with 400 error...");
    const invalidStatusReq = makeRequest(`http://localhost:3000/api/orders/${createdOrder.id}/status`, {
      method: "PATCH",
      cookieToken: validToken,
      body: {
        status: "pending", // Invalid backward transition from in_prep
      },
    });

    const invalidStatusRes = await updateStatusHandler(invalidStatusReq, {
      params: Promise.resolve({ id: createdOrder.id }),
    });
    assert(invalidStatusRes.status === 400, "Invalid backward transition rejected with 400 Bad Request");
    const invalidStatusJson = await invalidStatusRes.json();
    assert(invalidStatusJson.success === false, "Response reports success: false (no fake success)");

    console.log("\n==================================================");
    console.log(`  ALL ${passed} INTEGRATION REPAIR TESTS PASSED!`);
    console.log("==================================================");
  } catch (err) {
    console.error("Test execution aborted on failure:", err);
    process.exit(1);
  }
}

runMilestone6Verification()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
