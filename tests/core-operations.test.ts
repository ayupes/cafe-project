import { db } from "../src/server/db";
import { products, ingredients, orders, orderItems, payments, stockMovements } from "../src/server/db/schema";
import { eq, inArray } from "drizzle-orm";
import { createOrder, updateOrderStatus, OrderTransitionError } from "../src/features/pos/services/order.service";
import { restockIngredient } from "../src/features/inventory/services/inventory.service";
import { recordPayment, PaymentValidationError } from "../src/features/transactions/services/payment.service";
import { getSalesOverview } from "../src/features/analytics/services/analytics.service";
import { config } from "dotenv";

config();

async function runTests() {
  console.log("==================================================");
  console.log("   KOVA CORE OPERATIONS INTEGRATION TEST SUITE    ");
  console.log("==================================================");

  let passedTests = 0;
  let failedTests = 0;

  function assert(condition: boolean, message: string) {
    if (!condition) {
      console.error(`❌ FAILED: ${message}`);
      failedTests++;
      throw new Error(`Assertion failed: ${message}`);
    } else {
      console.log(`✅ PASSED: ${message}`);
      passedTests++;
    }
  }

  // Tracking test entities for safe cleanup
  const createdOrderIds: string[] = [];

  try {
    // ----------------------------------------------------
    // SETUP: Fetch sample product (Cappuccino: 18g beans, 150ml milk, 24000 paise)
    // ----------------------------------------------------
    const [cappuccino] = await db
      .select()
      .from(products)
      .where(eq(products.slug, "cappuccino"));
    assert(!!cappuccino, "Setup: Found 'Cappuccino' menu product");

    const [beans] = await db
      .select()
      .from(ingredients)
      .where(eq(ingredients.name, "Specialty Espresso Blend Beans"));
    assert(!!beans, "Setup: Found 'Specialty Espresso Blend Beans' ingredient");

    const [milk] = await db
      .select()
      .from(ingredients)
      .where(eq(ingredients.name, "Organic Whole Milk"));
    assert(!!milk, "Setup: Found 'Organic Whole Milk' ingredient");

    const initialBeansStock = beans.currentStock;
    const initialMilkStock = milk.currentStock;
    console.log(`   Initial stock: Beans=${initialBeansStock}g, Milk=${initialMilkStock}ml`);

    // ----------------------------------------------------
    // TEST 1: Order Creation & Server-side Total Calculation
    // ----------------------------------------------------
    console.log("\n--- TEST 1: Order Creation ---");
    const testOrder = await createOrder({
      orderType: "dine_in",
      tableNumber: "T-99",
      customerName: "Integration Test User",
      items: [
        {
          productId: cappuccino.id,
          quantity: 2,
          notes: "Extra hot",
        },
      ],
    });
    createdOrderIds.push(testOrder.id);

    assert(testOrder.status === "pending", "Order initial status is 'pending'");
    assert(testOrder.paymentStatus === "unpaid", "Order initial payment status is 'unpaid'");
    assert(testOrder.totalPaise === 48000, `Order total calculated correctly: 48000 paise (2 * 24000), got ${testOrder.totalPaise}`);
    assert(testOrder.items.length === 1, "Order has 1 line item");
    assert(testOrder.items[0].productName === cappuccino.name, "Historical product name snapshot is preserved");
    assert(testOrder.items[0].unitPricePaise === cappuccino.pricePaise, "Historical unit price snapshot is preserved");

    // ----------------------------------------------------
    // TEST 2: Invalid Order Transitions
    // ----------------------------------------------------
    console.log("\n--- TEST 2: Invalid Status Transitions ---");
    let caughtTransitionError = false;
    try {
      await updateOrderStatus(testOrder.id, "completed");
    } catch (err) {
      if (err instanceof OrderTransitionError) {
        caughtTransitionError = true;
      }
    }
    assert(caughtTransitionError, "Direct transition from 'pending' to 'completed' was rejected");

    let caughtJumpToReady = false;
    try {
      await updateOrderStatus(testOrder.id, "ready");
    } catch (err) {
      if (err instanceof OrderTransitionError) {
        caughtJumpToReady = true;
      }
    }
    assert(caughtJumpToReady, "Direct transition from 'pending' to 'ready' was rejected");

    // ----------------------------------------------------
    // TEST 3: Preparation-Triggered Inventory Deduction
    // ----------------------------------------------------
    console.log("\n--- TEST 3: Preparation-Triggered Inventory Deduction ---");
    const updatedToPrep = await updateOrderStatus(testOrder.id, "in_prep");
    assert(updatedToPrep.status === "in_prep", "Order status successfully transitioned to 'in_prep'");
    assert(!!updatedToPrep.prepStartedAt, "Order prepStartedAt timestamp recorded");

    // 2 cappuccinos = 2 * 18g beans = 36g beans, 2 * 150ml milk = 300ml milk
    const [beansAfterPrep] = await db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, beans.id));
    const [milkAfterPrep] = await db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, milk.id));

    assert(
      beansAfterPrep.currentStock === initialBeansStock - 36,
      `Beans deducted accurately: expected ${initialBeansStock - 36}g, got ${beansAfterPrep.currentStock}g`
    );
    assert(
      milkAfterPrep.currentStock === initialMilkStock - 300,
      `Milk deducted accurately: expected ${initialMilkStock - 300}ml, got ${milkAfterPrep.currentStock}ml`
    );

    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.orderId, testOrder.id));
    assert(movements.length === 2, `Recorded 2 stock movement entries for order items, got ${movements.length}`);
    assert(movements.every((m) => m.movementType === "consumption"), "All movements have type 'consumption'");

    // ----------------------------------------------------
    // TEST 4: Duplicate Preparation Prevention (Idempotency)
    // ----------------------------------------------------
    console.log("\n--- TEST 4: Duplicate Preparation Deduction Prevention ---");
    // Verify that moving to 'ready' and retry doesn't deduct stock again
    const updatedToReady = await updateOrderStatus(testOrder.id, "ready");
    assert(updatedToReady.status === "ready", "Order transitioned to 'ready'");

    const [beansAfterReady] = await db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, beans.id));
    assert(
      beansAfterReady.currentStock === initialBeansStock - 36,
      "Stock was NOT deducted again upon subsequent transitions"
    );

    // ----------------------------------------------------
    // TEST 5: Payment Processing & Order Payment Status
    // ----------------------------------------------------
    console.log("\n--- TEST 5: Payment Recording & Status Lifecycle ---");
    // Partial payment: 20000 paise out of 48000
    const partialPayment = await recordPayment({
      orderId: testOrder.id,
      amountPaise: 20000,
      paymentMethod: "cash",
      notes: "Cash partial payment",
    });
    assert(partialPayment.order?.paymentStatus === "partially_paid", "Order payment status is 'partially_paid' after partial tender");

    // Full remaining payment: 28000 paise
    const finalPayment = await recordPayment({
      orderId: testOrder.id,
      amountPaise: 28000,
      paymentMethod: "upi",
      idempotencyKey: `pay-test-${testOrder.id}-final`,
      notes: "UPI remaining payment",
    });
    assert(finalPayment.order?.paymentStatus === "paid", "Order payment status is 'paid' after settling full balance");

    // ----------------------------------------------------
    // TEST 6: Idempotent Payment & Overpayment Prevention
    // ----------------------------------------------------
    console.log("\n--- TEST 6: Payment Idempotency & Overpayment Prevention ---");
    // Retry same payment with same idempotency key
    const duplicatePayment = await recordPayment({
      orderId: testOrder.id,
      amountPaise: 28000,
      paymentMethod: "upi",
      idempotencyKey: `pay-test-${testOrder.id}-final`,
    });
    assert(duplicatePayment.isDuplicate === true, "Duplicate payment request was handled idempotently");
    assert(duplicatePayment.payment.id === finalPayment.payment.id, "Returned original payment record without creating duplicate charge");

    // Overpayment attempt
    let caughtOverpayment = false;
    try {
      await recordPayment({
        orderId: testOrder.id,
        amountPaise: 5000,
        paymentMethod: "cash",
      });
    } catch (err) {
      if (err instanceof PaymentValidationError) {
        caughtOverpayment = true;
      }
    }
    assert(caughtOverpayment, "Overpayment attempt on fully settled order was rejected");

    // ----------------------------------------------------
    // TEST 7: Complete Order & Sales Overview Analytics
    // ----------------------------------------------------
    console.log("\n--- TEST 7: Order Completion & Sales Analytics ---");
    const completedOrder = await updateOrderStatus(testOrder.id, "completed");
    assert(completedOrder.status === "completed", "Order marked 'completed'");
    assert(!!completedOrder.completedAt, "Order completedAt timestamp recorded");

    const analytics = await getSalesOverview();
    assert(analytics.summary.netSalesPaise >= 48000, `Analytics net sales includes test order payment: ${analytics.summary.netSalesPaise} paise`);
    assert(analytics.summary.completedPaymentCount >= 2, `Analytics payment count updated: ${analytics.summary.completedPaymentCount}`);
    assert(analytics.bestsellingProducts.length > 0, "Bestselling products list populated from verified completed orders");

    // ----------------------------------------------------
    // TEST 8: Restocking API
    // ----------------------------------------------------
    console.log("\n--- TEST 8: Restocking Flow ---");
    const restockResult = await restockIngredient({
      ingredientId: beans.id,
      quantity: 500,
      reason: "Weekly batch restock",
      idempotencyKey: `restock-test-${Date.now()}`,
    });
    assert(
      restockResult.ingredient.currentStock === beansAfterPrep.currentStock + 500,
      `Restocked beans by 500g: new stock = ${restockResult.ingredient.currentStock}g`
    );

    console.log("\n==================================================");
    console.log(`   ALL TESTS COMPLETED: ${passedTests} passed, ${failedTests} failed`);
    console.log("==================================================");
  } finally {
    // ----------------------------------------------------
    // TEARDOWN: Safely clean up test records & restore ingredient stock
    // ----------------------------------------------------
    console.log("\nCleaning up test records...");
    if (createdOrderIds.length > 0) {
      // 1. Delete test payments
      await db.delete(payments).where(inArray(payments.orderId, createdOrderIds));
      // 2. Delete test stock movements
      await db.delete(stockMovements).where(inArray(stockMovements.orderId, createdOrderIds));
      // 3. Delete test order items
      await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
      // 4. Delete test orders
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
      console.log(`✓ Cleaned up ${createdOrderIds.length} test orders and associated ledger records.`);
    }

    // Restore the 36g beans and 300ml milk (and remove the 500g test restock)
    // To restore original seed values cleanly:
    await db.update(ingredients).set({ currentStock: 25000 }).where(eq(ingredients.name, "Specialty Espresso Blend Beans"));
    await db.update(ingredients).set({ currentStock: 50000 }).where(eq(ingredients.name, "Organic Whole Milk"));
    // Delete any restock test movements
    await db.delete(stockMovements).where(eq(stockMovements.reason, "Weekly batch restock"));
    console.log("✓ Restored ingredients to clean seed balances (Beans: 25000g, Milk: 50000ml).");
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  });
