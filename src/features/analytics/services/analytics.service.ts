import { db } from "@/server/db";
import { orders, payments, orderItems, products, categories, recipes, ingredients, stockMovements } from "@/server/db/schema";
import { eq, sql, desc, asc, and, gte, lte } from "drizzle-orm";

export interface DateFilterOptions {
  from?: string; // YYYY-MM-DD
  to?: string;   // YYYY-MM-DD
  days?: number | string; // e.g. 7, 30, 60, or "all"
}

export function formatDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDateBounds(options?: DateFilterOptions) {
  let startDate: Date;
  const endDate: Date = new Date();
  endDate.setHours(23, 59, 59, 999);

  if (options?.from && options?.to) {
    const [fromY, fromM, fromD] = options.from.split("-").map(Number);
    startDate = new Date(fromY, fromM - 1, fromD, 0, 0, 0, 0);

    const [toY, toM, toD] = options.to.split("-").map(Number);
    const toDate = new Date(toY, toM - 1, toD, 23, 59, 59, 999);
    return { startDate, endDate: toDate };
  } else if (options?.days === "all") {
    startDate = new Date(2020, 0, 1, 0, 0, 0, 0);
  } else {
    const numDays = typeof options?.days === "number" ? options.days : parseInt(options?.days || "30", 10) || 30;
    startDate = new Date();
    startDate.setDate(startDate.getDate() - numDays);
    startDate.setHours(0, 0, 0, 0);
  }

  return { startDate, endDate };
}

/**
 * Calculates theoretical unit cost in paise for all products from their recipes and ingredient unit costs.
 */
async function getProductCostMap(): Promise<Map<string, number>> {
  const allRecipes = await db
    .select({
      productId: recipes.productId,
      quantityRequired: recipes.quantityRequired,
      costPerUnitPaise: ingredients.costPerUnitPaise,
    })
    .from(recipes)
    .innerJoin(ingredients, eq(recipes.ingredientId, ingredients.id));

  const costMap = new Map<string, number>();
  for (const r of allRecipes) {
    const lineCost = r.quantityRequired * r.costPerUnitPaise;
    costMap.set(r.productId, (costMap.get(r.productId) || 0) + lineCost);
  }
  return costMap;
}

// ============================================================================
// 1. SALES OVERVIEW (CORE DASHBOARD CARDS)
// ============================================================================

export async function getSalesOverview(filter?: DateFilterOptions) {
  const { startDate, endDate } = getDateBounds(filter);

  // 1. Net sales & completed payments count
  const [paymentStats] = await db
    .select({
      netSalesPaise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::int`,
      completedPaymentCount: sql<number>`count(${payments.id})::int`,
    })
    .from(payments)
    .where(
      and(
        eq(payments.status, "completed"),
        gte(payments.createdAt, startDate),
        lte(payments.createdAt, endDate)
      )
    );

  const netSalesPaise = paymentStats?.netSalesPaise ?? 0;
  const completedPaymentCount = paymentStats?.completedPaymentCount ?? 0;

  // 2. Order statistics and preparation times
  const orderStats = await db
    .select({
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      totalOrders: sql<number>`count(${orders.id})::int`,
      avgPrepSeconds: sql<number>`coalesce(avg(case when ${orders.prepStartedAt} is not null and ${orders.completedAt} is not null then extract(epoch from (${orders.completedAt} - ${orders.prepStartedAt})) else null end), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    )
    .groupBy(orders.status, orders.paymentStatus);

  const totalOrders = orderStats.reduce((sum, stat) => sum + stat.totalOrders, 0);
  const paidOrdersCount = orderStats
    .filter((stat) => stat.paymentStatus === "paid")
    .reduce((sum, stat) => sum + stat.totalOrders, 0);
  const cancelledOrdersCount = orderStats
    .filter((stat) => stat.status === "cancelled")
    .reduce((sum, stat) => sum + stat.totalOrders, 0);

  const cancellationRatePct =
    totalOrders > 0 ? parseFloat(((cancelledOrdersCount / totalOrders) * 100).toFixed(1)) : 0;

  const averageOrderValuePaise =
    paidOrdersCount > 0 ? Math.round(netSalesPaise / paidOrdersCount) : 0;

  // Weighted average prep time in minutes
  const totalPrepSeconds = orderStats.reduce((sum, stat) => sum + (stat.avgPrepSeconds * stat.totalOrders), 0);
  const prepEligibleOrders = orderStats.filter((s) => s.avgPrepSeconds > 0).reduce((sum, s) => sum + s.totalOrders, 0);
  const averagePrepTimeMinutes = prepEligibleOrders > 0
    ? parseFloat((totalPrepSeconds / prepEligibleOrders / 60).toFixed(1))
    : 0;

  // 3. Profitability calculation from items sold
  const costMap = await getProductCostMap();
  const soldItems = await db
    .select({
      productId: orderItems.productId,
      quantity: orderItems.quantity,
      subtotalPaise: orderItems.subtotalPaise,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orders.paymentStatus, "paid"),
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    );

  let totalIngredientCostPaise = 0;
  for (const item of soldItems) {
    if (item.productId && costMap.has(item.productId)) {
      totalIngredientCostPaise += (costMap.get(item.productId)! * item.quantity);
    }
  }

  const estimatedGrossProfitPaise = netSalesPaise - totalIngredientCostPaise;
  const estimatedGrossMarginPct =
    netSalesPaise > 0 ? parseFloat(((estimatedGrossProfitPaise / netSalesPaise) * 100).toFixed(1)) : 0;

  // 4. Daily sales series
  const salesByDay = await db
    .select({
      date: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM-DD')`,
      salesPaise: sql<number>`sum(${payments.amountPaise})::int`,
      paymentCount: sql<number>`count(${payments.id})::int`,
    })
    .from(payments)
    .where(
      and(
        eq(payments.status, "completed"),
        gte(payments.createdAt, startDate),
        lte(payments.createdAt, endDate)
      )
    )
    .groupBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD')`)
    .orderBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD') desc`);

  // 5. Bestselling products
  const bestsellingProducts = await db
    .select({
      productName: orderItems.productName,
      totalQuantitySold: sql<number>`sum(${orderItems.quantity})::int`,
      totalRevenuePaise: sql<number>`sum(${orderItems.subtotalPaise})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orders.paymentStatus, "paid"),
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    )
    .groupBy(orderItems.productName)
    .orderBy(desc(sql`sum(${orderItems.quantity})`))
    .limit(10);

  return {
    period: {
      from: formatDateString(startDate),
      to: formatDateString(endDate),
    },
    summary: {
      netSalesPaise,
      completedPaymentCount,
      totalOrders,
      paidOrdersCount,
      cancelledOrdersCount,
      cancellationRatePct,
      averageOrderValuePaise,
      totalIngredientCostPaise,
      estimatedGrossProfitPaise,
      estimatedGrossMarginPct,
      averagePrepTimeMinutes,
    },
    salesByDay,
    bestsellingProducts,
  };
}

// ============================================================================
// 2. SALES TRENDS & WEEKLY COMPARISONS
// ============================================================================

export async function getSalesTrends(filter?: DateFilterOptions) {
  const { startDate, endDate } = getDateBounds(filter);

  // Daily revenue time series (chronological order for Recharts line/bar)
  const dailySeries = await db
    .select({
      date: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM-DD')`,
      revenuePaise: sql<number>`sum(${payments.amountPaise})::int`,
      orderCount: sql<number>`count(distinct ${payments.orderId})::int`,
    })
    .from(payments)
    .where(
      and(
        eq(payments.status, "completed"),
        gte(payments.createdAt, startDate),
        lte(payments.createdAt, endDate)
      )
    )
    .groupBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD')`)
    .orderBy(asc(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD')`));

  const dailyTrends = dailySeries.map((d) => ({
    ...d,
    aovPaise: d.orderCount > 0 ? Math.round(d.revenuePaise / d.orderCount) : 0,
  }));

  // Weekly breakdown
  const weeklyTrends = await db
    .select({
      weekNumber: sql<number>`extract(week from ${payments.createdAt})::int`,
      weekStart: sql<string>`to_char(date_trunc('week', ${payments.createdAt}), 'YYYY-MM-DD')`,
      revenuePaise: sql<number>`sum(${payments.amountPaise})::int`,
      orderCount: sql<number>`count(distinct ${payments.orderId})::int`,
    })
    .from(payments)
    .where(
      and(
        eq(payments.status, "completed"),
        gte(payments.createdAt, startDate),
        lte(payments.createdAt, endDate)
      )
    )
    .groupBy(
      sql`extract(week from ${payments.createdAt})`,
      sql`date_trunc('week', ${payments.createdAt})`
    )
    .orderBy(asc(sql`date_trunc('week', ${payments.createdAt})`));

  return {
    period: {
      from: formatDateString(startDate),
      to: formatDateString(endDate),
    },
    dailyTrends,
    weeklyTrends,
  };
}

// ============================================================================
// 3. PRODUCT & CATEGORY PERFORMANCE & MARGINS
// ============================================================================

export async function getProductPerformance(filter?: DateFilterOptions) {
  const { startDate, endDate } = getDateBounds(filter);
  const costMap = await getProductCostMap();

  // Product sales with category joins
  const productRows = await db
    .select({
      productId: products.id,
      productName: products.name,
      categoryName: categories.name,
      unitPricePaise: products.pricePaise,
      quantitySold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
      revenuePaise: sql<number>`coalesce(sum(${orderItems.subtotalPaise}), 0)::int`,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(
      orderItems,
      and(
        eq(products.id, orderItems.productId),
        gte(orderItems.createdAt, startDate),
        lte(orderItems.createdAt, endDate)
      )
    )
    .leftJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      sql`${orders.paymentStatus} = 'paid' or ${orders.id} is null`
    )
    .groupBy(products.id, products.name, categories.name, products.pricePaise)
    .orderBy(desc(sql`coalesce(sum(${orderItems.subtotalPaise}), 0)`));

  const totalPeriodRevenue = productRows.reduce((sum, r) => sum + r.revenuePaise, 0);

  const productPerformance = productRows.map((r) => {
    const unitCostPaise = costMap.get(r.productId) || 0;
    const totalCostPaise = unitCostPaise * r.quantitySold;
    const grossProfitPaise = r.revenuePaise - totalCostPaise;
    const grossMarginPct =
      r.revenuePaise > 0 ? parseFloat(((grossProfitPaise / r.revenuePaise) * 100).toFixed(1)) : 0;
    const revenueSharePct =
      totalPeriodRevenue > 0 ? parseFloat(((r.revenuePaise / totalPeriodRevenue) * 100).toFixed(1)) : 0;

    return {
      productId: r.productId,
      productName: r.productName,
      categoryName: r.categoryName,
      unitPricePaise: r.unitPricePaise,
      unitCostPaise,
      quantitySold: r.quantitySold,
      revenuePaise: r.revenuePaise,
      totalCostPaise,
      grossProfitPaise,
      grossMarginPct,
      revenueSharePct,
    };
  });

  // Group by category
  const categoryMap = new Map<string, { categoryName: string; revenuePaise: number; quantitySold: number }>();
  for (const item of productPerformance) {
    const existing = categoryMap.get(item.categoryName) || {
      categoryName: item.categoryName,
      revenuePaise: 0,
      quantitySold: 0,
    };
    existing.revenuePaise += item.revenuePaise;
    existing.quantitySold += item.quantitySold;
    categoryMap.set(item.categoryName, existing);
  }

  const categoryBreakdown = Array.from(categoryMap.values()).map((c) => ({
    ...c,
    sharePct: totalPeriodRevenue > 0 ? parseFloat(((c.revenuePaise / totalPeriodRevenue) * 100).toFixed(1)) : 0,
  }));

  return {
    totalRevenuePaise: totalPeriodRevenue,
    productPerformance,
    categoryBreakdown,
  };
}

// ============================================================================
// 4. TIME & HOURLY LOAD ANALYSIS
// ============================================================================

export async function getTimeAnalytics(filter?: DateFilterOptions) {
  const { startDate, endDate } = getDateBounds(filter);

  // Hourly distribution (0 to 23)
  const hourlyRows = await db
    .select({
      hour: sql<number>`extract(hour from ${orders.createdAt})::int`,
      orderCount: sql<number>`count(${orders.id})::int`,
      revenuePaise: sql<number>`coalesce(sum(${orders.totalPaise}), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.paymentStatus, "paid"),
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    )
    .groupBy(sql`extract(hour from ${orders.createdAt})`)
    .orderBy(asc(sql`extract(hour from ${orders.createdAt})`));

  // Day of week analysis (0=Sunday ... 6=Saturday)
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const weekdayRows = await db
    .select({
      dayIndex: sql<number>`extract(dow from ${orders.createdAt})::int`,
      orderCount: sql<number>`count(${orders.id})::int`,
      revenuePaise: sql<number>`coalesce(sum(${orders.totalPaise}), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.paymentStatus, "paid"),
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    )
    .groupBy(sql`extract(dow from ${orders.createdAt})`)
    .orderBy(asc(sql`extract(dow from ${orders.createdAt})`));

  const weekdayPerformance = weekdayRows.map((w) => ({
    dayOfWeek: dayNames[w.dayIndex] || `Day ${w.dayIndex}`,
    dayIndex: w.dayIndex,
    orderCount: w.orderCount,
    revenuePaise: w.revenuePaise,
    avgOrderValuePaise: w.orderCount > 0 ? Math.round(w.revenuePaise / w.orderCount) : 0,
  }));

  // Identify peak hours
  const sortedByRevenue = [...hourlyRows].sort((a, b) => b.revenuePaise - a.revenuePaise);
  const peakHours = sortedByRevenue.slice(0, 3).map((h) => ({
    hour: h.hour,
    displayTime: `${h.hour}:00 - ${h.hour + 1}:00`,
    revenuePaise: h.revenuePaise,
    orderCount: h.orderCount,
  }));

  return {
    hourlyDistribution: hourlyRows.map((h) => ({
      hour: h.hour,
      displayTime: `${h.hour}:00`,
      orderCount: h.orderCount,
      revenuePaise: h.revenuePaise,
      avgOrderValuePaise: h.orderCount > 0 ? Math.round(h.revenuePaise / h.orderCount) : 0,
    })),
    peakHours,
    weekdayPerformance,
  };
}

// ============================================================================
// 5. OPERATIONS & INVENTORY HEALTH
// ============================================================================

export async function getOperationsAndInventoryAnalytics(filter?: DateFilterOptions) {
  const { startDate, endDate } = getDateBounds(filter);

  // Ingredient consumption summary over date range
  const consumptionRows = await db
    .select({
      ingredientId: ingredients.id,
      ingredientName: ingredients.name,
      unit: ingredients.unit,
      currentStock: ingredients.currentStock,
      reorderThreshold: ingredients.reorderThreshold,
      costPerUnitPaise: ingredients.costPerUnitPaise,
      consumedQuantity: sql<number>`coalesce(sum(${stockMovements.quantity}), 0)::int`,
    })
    .from(ingredients)
    .leftJoin(
      stockMovements,
      and(
        eq(ingredients.id, stockMovements.ingredientId),
        eq(stockMovements.movementType, "consumption"),
        gte(stockMovements.createdAt, startDate),
        lte(stockMovements.createdAt, endDate)
      )
    )
    .groupBy(
      ingredients.id,
      ingredients.name,
      ingredients.unit,
      ingredients.currentStock,
      ingredients.reorderThreshold,
      ingredients.costPerUnitPaise
    )
    .orderBy(desc(sql`coalesce(sum(${stockMovements.quantity}), 0)`));

  const ingredientHealth = consumptionRows.map((i) => ({
    ingredientId: i.ingredientId,
    name: i.ingredientName,
    unit: i.unit,
    currentStock: i.currentStock,
    reorderThreshold: i.reorderThreshold,
    isLowStock: i.currentStock <= i.reorderThreshold,
    consumedQuantity: i.consumedQuantity,
    costOfGoodsConsumedPaise: i.consumedQuantity * i.costPerUnitPaise,
  }));

  // Order types breakdown (dine_in vs takeaway)
  const orderTypes = await db
    .select({
      orderType: orders.orderType,
      orderCount: sql<number>`count(${orders.id})::int`,
      revenuePaise: sql<number>`coalesce(sum(${orders.totalPaise}), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.paymentStatus, "paid"),
        gte(orders.createdAt, startDate),
        lte(orders.createdAt, endDate)
      )
    )
    .groupBy(orders.orderType);

  return {
    orderTypes,
    ingredientHealth,
    lowStockCount: ingredientHealth.filter((i) => i.isLowStock).length,
  };
}
