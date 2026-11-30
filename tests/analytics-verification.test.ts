import {
  getSalesOverview,
  getSalesTrends,
  getProductPerformance,
  getTimeAnalytics,
  getOperationsAndInventoryAnalytics,
} from "../src/features/analytics/services/analytics.service";
import { db } from "../src/server/db";
import { payments, orders, orderItems } from "../src/server/db/schema";
import { eq, sql } from "drizzle-orm";
import { config } from "dotenv";

config();

async function runAnalyticsVerification() {
  console.log("==================================================");
  console.log("    KOVA ADVANCED ANALYTICS VERIFICATION SUITE   ");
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

  // 1. Direct database check: Sum of all completed payments
  const [totalCompletedPayments] = await db
    .select({
      sumPaise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::int`,
      count: sql<number>`count(${payments.id})::int`,
    })
    .from(payments)
    .where(eq(payments.status, "completed"));

  console.log(`   Database Total Completed Payments: ₹${(totalCompletedPayments.sumPaise / 100).toFixed(2)} (${totalCompletedPayments.count} records)`);
  assert(totalCompletedPayments.count > 1000, `Found ${totalCompletedPayments.count} completed demo payments (> 1000)`);

  // 2. Overview Analytics Check (all days)
  console.log("\n--- Verification 1: Overview Analytics Reconciliation ---");
  const overviewAll = await getSalesOverview({ days: "all" });
  assert(
    overviewAll.summary.netSalesPaise === totalCompletedPayments.sumPaise,
    `Overview net sales (${overviewAll.summary.netSalesPaise} paise) reconciles exactly with sum of completed payments (${totalCompletedPayments.sumPaise} paise)`
  );
  assert(
    overviewAll.summary.completedPaymentCount === totalCompletedPayments.count,
    `Overview payment count (${overviewAll.summary.completedPaymentCount}) reconciles exactly with database count (${totalCompletedPayments.count})`
  );
  assert(overviewAll.summary.totalOrders > 1000, `Total orders counted: ${overviewAll.summary.totalOrders}`);
  assert(overviewAll.summary.cancellationRatePct > 0 && overviewAll.summary.cancellationRatePct < 10, `Realistic cancellation rate: ${overviewAll.summary.cancellationRatePct}%`);
  assert(overviewAll.summary.averagePrepTimeMinutes > 2 && overviewAll.summary.averagePrepTimeMinutes < 10, `Realistic average prep time: ${overviewAll.summary.averagePrepTimeMinutes} minutes`);
  assert(overviewAll.summary.estimatedGrossMarginPct > 50, `Healthy café gross margin: ${overviewAll.summary.estimatedGrossMarginPct}%`);

  // 3. Date Filtering Check (Last 7 Days vs Last 30 Days vs All)
  console.log("\n--- Verification 2: Date Filtering Accuracy ---");
  const overview7d = await getSalesOverview({ days: 7 });
  const overview30d = await getSalesOverview({ days: 30 });

  assert(overview7d.summary.netSalesPaise > 0, "7-day net sales is positive");
  assert(overview30d.summary.netSalesPaise > overview7d.summary.netSalesPaise, "30-day net sales is strictly greater than 7-day net sales");
  assert(overviewAll.summary.netSalesPaise >= overview30d.summary.netSalesPaise, "All-time net sales is greater than or equal to 30-day net sales");

  // Specific ISO range check
  const customRange = await getSalesOverview({ from: "2026-10-15", to: "2026-10-31" });
  assert(customRange.summary.netSalesPaise > 0, "Custom date range (Oct 15 - Oct 31) filtered successfully");
  assert(customRange.period.from === "2026-10-15", "Period 'from' matches input");
  assert(customRange.period.to === "2026-10-31", "Period 'to' matches input");

  // 4. Product Performance & Profitability Check
  console.log("\n--- Verification 3: Product Profitability & Recipe Costs ---");
  const productAnalytics = await getProductPerformance({ days: "all" });
  assert(productAnalytics.productPerformance.length === 8, `Evaluated all 8 menu products, got ${productAnalytics.productPerformance.length}`);
  assert(productAnalytics.categoryBreakdown.length === 4, `Evaluated all 4 categories, got ${productAnalytics.categoryBreakdown.length}`);

  // Direct check: Sum of item subtotals for paid orders
  const [itemsTotal] = await db
    .select({
      sumSubtotal: sql<number>`coalesce(sum(${orderItems.subtotalPaise}), 0)::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(eq(orders.paymentStatus, "paid"));

  const productPerfRevenueTotal = productAnalytics.productPerformance.reduce((sum, p) => sum + p.revenuePaise, 0);
  assert(
    productPerfRevenueTotal === itemsTotal.sumSubtotal,
    `Product performance revenue (₹${(productPerfRevenueTotal / 100).toFixed(2)}) reconciles with paid order items sum (₹${(itemsTotal.sumSubtotal / 100).toFixed(2)})`
  );

  // Verify recipe unit costs
  for (const prod of productAnalytics.productPerformance) {
    assert(prod.unitCostPaise > 0, `${prod.productName} has non-zero recipe cost (${prod.unitCostPaise} paise)`);
    assert(prod.unitCostPaise < prod.unitPricePaise, `${prod.productName} unit cost is less than price (positive unit margin)`);
    assert(prod.grossMarginPct > 35, `${prod.productName} gross margin is robust (${prod.grossMarginPct}%)`);
  }

  // 5. Time Analysis Check
  console.log("\n--- Verification 4: Hourly & Weekday Time Analysis ---");
  const timeAnalytics = await getTimeAnalytics({ days: "all" });
  assert(timeAnalytics.hourlyDistribution.length > 0, `Hourly distribution generated: ${timeAnalytics.hourlyDistribution.length} active hours`);
  assert(timeAnalytics.peakHours.length === 3, `Identified top 3 peak hours: ${timeAnalytics.peakHours.map((p) => p.displayTime).join(", ")}`);
  assert(timeAnalytics.weekdayPerformance.length === 7, `Analyzed all 7 days of the week`);

  // 6. Operations & Inventory Health Check
  console.log("\n--- Verification 5: Operations & Inventory Health ---");
  const opsAnalytics = await getOperationsAndInventoryAnalytics({ days: "all" });
  assert(opsAnalytics.orderTypes.length === 2, "Both 'dine_in' and 'takeaway' order types present");
  assert(opsAnalytics.ingredientHealth.length === 9, `All 9 ingredients tracked for consumption and health`);
  assert(opsAnalytics.ingredientHealth.every((i) => i.currentStock >= 0), "No negative stock levels detected in inventory");

  // 7. Trends Check
  console.log("\n--- Verification 6: Daily & Weekly Trends ---");
  const trends = await getSalesTrends({ days: 60 });
  assert(trends.dailyTrends.length >= 50, `Generated ${trends.dailyTrends.length} daily time series points`);
  assert(trends.weeklyTrends.length >= 8, `Generated ${trends.weeklyTrends.length} weekly trend points`);

  console.log("\n==================================================");
  console.log(`   ALL ANALYTICS VERIFICATIONS PASSED: ${passed}/${passed + failed}`);
  console.log("==================================================");
  await db.$client.end();
}

runAnalyticsVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Verification failed:", err);
    process.exit(1);
  });
