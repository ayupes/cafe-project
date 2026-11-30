import { db } from "@/server/db";
import { orders, payments, orderItems } from "@/server/db/schema";
import { eq, sql, desc } from "drizzle-orm";

export async function getSalesOverview() {
  // 1. Net sales & completed payment count (strictly from verified completed payments)
  const [paymentStats] = await db
    .select({
      netSalesPaise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::int`,
      completedPaymentCount: sql<number>`count(${payments.id})::int`,
    })
    .from(payments)
    .where(eq(payments.status, "completed"));

  const netSalesPaise = paymentStats?.netSalesPaise ?? 0;
  const completedPaymentCount = paymentStats?.completedPaymentCount ?? 0;

  // 2. Order counts breakdown
  const orderStats = await db
    .select({
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      count: sql<number>`count(${orders.id})::int`,
    })
    .from(orders)
    .groupBy(orders.status, orders.paymentStatus);

  const totalOrders = orderStats.reduce((sum, stat) => sum + stat.count, 0);
  const paidOrdersCount = orderStats
    .filter((stat) => stat.paymentStatus === "paid")
    .reduce((sum, stat) => sum + stat.count, 0);

  // 3. Average Order Value (AOV) in paise
  const averageOrderValuePaise =
    paidOrdersCount > 0 ? Math.round(netSalesPaise / paidOrdersCount) : 0;

  // 4. Sales by day (grouped by payment date)
  const salesByDay = await db
    .select({
      date: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM-DD')`,
      salesPaise: sql<number>`sum(${payments.amountPaise})::int`,
      paymentCount: sql<number>`count(${payments.id})::int`,
    })
    .from(payments)
    .where(eq(payments.status, "completed"))
    .groupBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD')`)
    .orderBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD') desc`)
    .limit(30);

  // 5. Bestselling products (from order items of paid or partially_paid orders)
  const bestsellingProducts = await db
    .select({
      productName: orderItems.productName,
      totalQuantitySold: sql<number>`sum(${orderItems.quantity})::int`,
      totalRevenuePaise: sql<number>`sum(${orderItems.subtotalPaise})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      sql`${orders.paymentStatus} in ('paid', 'partially_paid') and ${orders.status} != 'cancelled'`
    )
    .groupBy(orderItems.productName)
    .orderBy(desc(sql`sum(${orderItems.quantity})`))
    .limit(10);

  return {
    summary: {
      netSalesPaise,
      completedPaymentCount,
      totalOrders,
      paidOrdersCount,
      averageOrderValuePaise,
    },
    salesByDay,
    bestsellingProducts,
  };
}
