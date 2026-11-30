import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { config } from "dotenv";
import * as schema from "../src/server/db/schema";
import { like, inArray } from "drizzle-orm";

config();

async function generateDemoData() {
  console.log("==================================================");
  console.log("   KOVA HISTORICAL DEMO DATA GENERATOR (60 DAYS)  ");
  console.log("==================================================");

  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("❌ DATABASE_URL is not configured.");
    process.exit(1);
  }

  const sql = postgres(connectionString, { max: 5 });
  const db = drizzle(sql, { schema });

  try {
    // 1. Fetch menu products, categories, ingredients, recipes
    const dbProducts = await db.select().from(schema.products);
    const dbIngredients = await db.select().from(schema.ingredients);
    const dbRecipes = await db.select().from(schema.recipes);

    if (dbProducts.length === 0 || dbIngredients.length === 0) {
      console.error("❌ No products or ingredients found. Run 'npm run db:seed' first.");
      process.exit(1);
    }

    const ingredientMap = new Map(dbIngredients.map((i) => [i.id, i]));

    // 2. Clean previous DEMO data to guarantee idempotency
    console.log("Checking and cleaning existing DEMO records...");
    const existingDemoOrders = await db
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(like(schema.orders.orderNumber, "DEMO-%"));

    if (existingDemoOrders.length > 0) {
      const demoOrderIds = existingDemoOrders.map((o) => o.id);
      // Chunked deletion to avoid parameter limits
      for (let i = 0; i < demoOrderIds.length; i += 200) {
        const chunk = demoOrderIds.slice(i, i + 200);
        await db.delete(schema.payments).where(inArray(schema.payments.orderId, chunk));
        await db.delete(schema.stockMovements).where(inArray(schema.stockMovements.orderId, chunk));
        await db.delete(schema.orderItems).where(inArray(schema.orderItems.orderId, chunk));
        await db.delete(schema.orders).where(inArray(schema.orders.id, chunk));
      }
      console.log(`✓ Cleaned ${existingDemoOrders.length} previous demo orders.`);
    }

    // Clean previous demo opening restock movements
    await db
      .delete(schema.stockMovements)
      .where(like(schema.stockMovements.idempotencyKey, "DEMO-OPENING-%"));

    // 3. Plan generation: 60 days
    const endDate = new Date(2026, 10, 30, 18, 0, 0); // Nov 30, 2026
    const totalDays = 60;
    const startDate = new Date(endDate);
    startDate.setDate(endDate.getDate() - totalDays);

    console.log(`Generating simulated orders from ${startDate.toISOString().slice(0, 10)} to ${endDate.toISOString().slice(0, 10)}...`);

    // Weighted product popularity (relative probabilities)
    const productWeights: Array<{ product: typeof schema.products.$inferSelect; weight: number }> = [
      { product: dbProducts.find((p) => p.slug === "cappuccino")!, weight: 25 },
      { product: dbProducts.find((p) => p.slug === "iced-vanilla-bean-latte")!, weight: 22 },
      { product: dbProducts.find((p) => p.slug === "flat-white")!, weight: 16 },
      { product: dbProducts.find((p) => p.slug === "double-espresso")!, weight: 12 },
      { product: dbProducts.find((p) => p.slug === "single-origin-cold-brew")!, weight: 10 },
      { product: dbProducts.find((p) => p.slug === "ceremonial-matcha-latte")!, weight: 8 },
      { product: dbProducts.find((p) => p.slug === "artisanal-butter-croissant")!, weight: 18 },
      { product: dbProducts.find((p) => p.slug === "pain-au-chocolat")!, weight: 14 },
    ].filter((w) => !!w.product);

    const totalWeight = productWeights.reduce((sum, w) => sum + w.weight, 0);

    function pickRandomProduct() {
      let rand = Math.random() * totalWeight;
      for (const item of productWeights) {
        if (rand < item.weight) return item.product;
        rand -= item.weight;
      }
      return productWeights[0].product;
    }

    // Random customer names for realism
    const customerNames = [
      "Aarav Sharma", "Ananya Iyer", "Aditya Patel", "Diya Nair", "Ishaan Verma",
      "Kavya Reddy", "Rohan Mehta", "Sara Joshi", "Vihaan Gupta", "Pooja Malhotra",
      "Kabir Sen", "Meera Pillai", "Arjun Kapoor", "Tanvi Bhat", "Siddharth Rao",
      "Neha Kulkarni", "Karan Das", "Riya Singhal", "Dev Menon", "Shruti Desai"
    ];

    const paymentWeights = [0.55, 0.30, 0.15]; // 55% UPI, 30% Card, 15% Cash

    function pickPaymentMethod(): "upi" | "card" | "cash" {
      const r = Math.random();
      if (r < paymentWeights[0]) return "upi";
      if (r < paymentWeights[0] + paymentWeights[1]) return "card";
      return "cash";
    }

    // Accumulators for batch insertions
    const ordersToInsert: Array<typeof schema.orders.$inferInsert> = [];
    const itemsToInsert: Array<typeof schema.orderItems.$inferInsert> = [];
    const paymentsToInsert: Array<typeof schema.payments.$inferInsert> = [];
    const stockMovementsToInsert: Array<typeof schema.stockMovements.$inferInsert> = [];

    // Track total ingredient consumption for opening stock balancing
    const totalConsumedByIngredient: Record<string, number> = {};

    let orderCounter = 1000;

    for (let dayOffset = 0; dayOffset <= totalDays; dayOffset++) {
      const currentDay = new Date(startDate);
      currentDay.setDate(startDate.getDate() + dayOffset);
      const dayOfWeek = currentDay.getDay(); // 0 is Sunday, 6 is Saturday
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      // Weekdays: 14-20 orders, Weekends: 22-30 orders
      const orderCountForDay = isWeekend
        ? Math.floor(22 + Math.random() * 9)
        : Math.floor(14 + Math.random() * 7);

      for (let o = 0; o < orderCountForDay; o++) {
        orderCounter++;
        const orderId = crypto.randomUUID();

        // Realistic hourly distribution (Café open 7:30 AM to 8:00 PM)
        // Peaks: 8:00 - 10:30 AM (morning) and 2:00 - 4:30 PM (afternoon)
        let hour: number;
        const timeRoll = Math.random();
        if (timeRoll < 0.40) {
          // Morning peak (8:00 - 10:59)
          hour = 8 + Math.floor(Math.random() * 3);
        } else if (timeRoll < 0.75) {
          // Afternoon peak (14:00 - 16:59)
          hour = 14 + Math.floor(Math.random() * 3);
        } else if (timeRoll < 0.90) {
          // Mid-day (11:00 - 13:59)
          hour = 11 + Math.floor(Math.random() * 3);
        } else {
          // Evening (17:00 - 19:59)
          hour = 17 + Math.floor(Math.random() * 3);
        }

        const minute = Math.floor(Math.random() * 60);
        const second = Math.floor(Math.random() * 60);

        const orderTime = new Date(currentDay);
        orderTime.setHours(hour, minute, second, 0);

        const isCancelled = Math.random() < 0.035; // 3.5% cancellation rate
        const status: "completed" | "cancelled" = isCancelled ? "cancelled" : "completed";
        const paymentStatus: "paid" | "unpaid" = isCancelled ? "unpaid" : "paid";

        // Operational lifecycle timestamps
        const prepMinutes = Math.floor(1 + Math.random() * 2);
        const prepStartTime = new Date(orderTime.getTime() + prepMinutes * 60 * 1000);

        const durationMinutes = Math.floor(3 + Math.random() * 5); // 3 to 7 mins prep
        const completedTime = new Date(prepStartTime.getTime() + durationMinutes * 60 * 1000);

        const cancelledTime = isCancelled
          ? new Date(orderTime.getTime() + Math.floor(2 + Math.random() * 4) * 60 * 1000)
          : null;

        const orderType = Math.random() < 0.70 ? "dine_in" : "takeaway";
        const tableNumber = orderType === "dine_in" ? `T-${Math.floor(1 + Math.random() * 14)}` : null;
        const customerName = customerNames[Math.floor(Math.random() * customerNames.length)];

        // Order items (1 to 3 items per order)
        const itemCount = Math.random() < 0.55 ? 1 : Math.random() < 0.85 ? 2 : 3;
        let subtotalPaise = 0;

        const dateCode = orderTime.toISOString().slice(0, 10).replace(/-/g, "");
        const orderNumber = `DEMO-${dateCode}-${orderCounter}`;

        const orderIngredientsNeeded: Record<string, number> = {};

        for (let it = 0; it < itemCount; it++) {
          const product = pickRandomProduct();
          const quantity = Math.random() < 0.85 ? 1 : 2;
          const itemSubtotal = product.pricePaise * quantity;
          subtotalPaise += itemSubtotal;

          itemsToInsert.push({
            id: crypto.randomUUID(),
            orderId,
            productId: product.id,
            productName: product.name,
            unitPricePaise: product.pricePaise,
            quantity,
            subtotalPaise: itemSubtotal,
            createdAt: orderTime,
          });

          // Aggregate required ingredients for this order
          if (!isCancelled) {
            const productRecipes = dbRecipes.filter((r) => r.productId === product.id);
            for (const rec of productRecipes) {
              const needed = rec.quantityRequired * quantity;
              orderIngredientsNeeded[rec.ingredientId] =
                (orderIngredientsNeeded[rec.ingredientId] || 0) + needed;
              totalConsumedByIngredient[rec.ingredientId] =
                (totalConsumedByIngredient[rec.ingredientId] || 0) + needed;
            }
          }
        }

        // Create consolidated stock movements per ingredient for this order
        if (!isCancelled) {
          for (const [ingredientId, needed] of Object.entries(orderIngredientsNeeded)) {
            stockMovementsToInsert.push({
              id: crypto.randomUUID(),
              ingredientId,
              movementType: "consumption",
              quantity: needed,
              resultingStock: null,
              orderId,
              idempotencyKey: `DEMO-PREP-${orderId}-${ingredientId}`,
              reason: `[DEMO] Simulated prep consumption`,
              createdAt: prepStartTime,
            });
          }
        }

        const discountPaise = 0;
        const taxPaise = 0;
        const totalPaise = subtotalPaise;

        ordersToInsert.push({
          id: orderId,
          orderNumber,
          orderType,
          tableNumber,
          customerName,
          status,
          paymentStatus,
          subtotalPaise,
          discountPaise,
          taxPaise,
          totalPaise,
          notes: "[DEMO] Historical simulation",
          prepStartedAt: isCancelled ? null : prepStartTime,
          completedAt: isCancelled ? null : completedTime,
          cancelledAt: cancelledTime,
          cancellationReason: isCancelled ? "Customer changed mind before prep" : null,
          createdAt: orderTime,
          updatedAt: isCancelled ? cancelledTime! : completedTime,
        });

        // If completed, record completed payment
        if (!isCancelled) {
          const method = pickPaymentMethod();
          paymentsToInsert.push({
            id: crypto.randomUUID(),
            orderId,
            amountPaise: totalPaise,
            paymentMethod: method,
            status: "completed",
            idempotencyKey: `DEMO-PAY-${orderId}`,
            transactionReference: `SIM-${method.toUpperCase()}-${orderCounter}`,
            notes: "[DEMO] Settled in full",
            createdAt: orderTime,
          });
        }
      }
    }

    console.log(`Generated ${ordersToInsert.length} demo orders with ${itemsToInsert.length} order items and ${paymentsToInsert.length} payments.`);

    // 4. Record opening demo restock movements to preserve clean stock balances
    console.log("Balancing simulated ingredient consumption...");
    for (const [ingredientId, consumed] of Object.entries(totalConsumedByIngredient)) {
      const ing = ingredientMap.get(ingredientId);
      if (!ing) continue;
      // Buffer opening balance by adding 1.25x the consumed amount
      const openingStockAdd = Math.round(consumed * 1.2);
      stockMovementsToInsert.push({
        id: crypto.randomUUID(),
        ingredientId,
        movementType: "restock",
        quantity: openingStockAdd,
        resultingStock: ing.currentStock + openingStockAdd,
        orderId: null,
        idempotencyKey: `DEMO-OPENING-RESTOCK-${ingredientId}`,
        reason: `[DEMO] Historical 60-day opening stock inventory`,
        createdAt: startDate,
      });
    }

    // 5. Batch insert into database
    console.log("Saving records into Supabase PostgreSQL in batches...");

    // Orders in chunks of 100
    for (let i = 0; i < ordersToInsert.length; i += 100) {
      await db.insert(schema.orders).values(ordersToInsert.slice(i, i + 100));
    }
    console.log(`✓ Inserted ${ordersToInsert.length} orders.`);

    // Order items in chunks of 150
    for (let i = 0; i < itemsToInsert.length; i += 150) {
      await db.insert(schema.orderItems).values(itemsToInsert.slice(i, i + 150));
    }
    console.log(`✓ Inserted ${itemsToInsert.length} order items.`);

    // Payments in chunks of 100
    for (let i = 0; i < paymentsToInsert.length; i += 100) {
      await db.insert(schema.payments).values(paymentsToInsert.slice(i, i + 100));
    }
    console.log(`✓ Inserted ${paymentsToInsert.length} payment records.`);

    // Stock movements in chunks of 200
    for (let i = 0; i < stockMovementsToInsert.length; i += 200) {
      await db.insert(schema.stockMovements).values(stockMovementsToInsert.slice(i, i + 200));
    }
    console.log(`✓ Inserted ${stockMovementsToInsert.length} stock movement records.`);

    console.log("==================================================");
    console.log("✅ DEMO DATA GENERATION COMPLETED SUCCESSFULLY!");
    console.log("==================================================");

    await sql.end();
    process.exit(0);
  } catch (err) {
    console.error("❌ Demo data generation failed:", err);
    await sql.end({ timeout: 1 }).catch(() => {});
    process.exit(1);
  }
}

generateDemoData();
