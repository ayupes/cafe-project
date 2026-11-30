import { db } from "@/server/db";
import { ingredients, recipes, stockMovements, orderItems } from "@/server/db/schema";
import { eq, inArray, asc } from "drizzle-orm";
import { RestockInput } from "../types";

export class InsufficientStockError extends Error {
  public details: Array<{ ingredientName: string; required: number; available: number; unit: string }>;

  constructor(details: Array<{ ingredientName: string; required: number; available: number; unit: string }>) {
    const message = details
      .map((d) => `${d.ingredientName}: required ${d.required}${d.unit}, available ${d.available}${d.unit}`)
      .join("; ");
    super(`Insufficient stock for preparation: ${message}`);
    this.name = "InsufficientStockError";
    this.details = details;
  }
}

export async function getAllIngredients() {
  return await db
    .select({
      id: ingredients.id,
      name: ingredients.name,
      unit: ingredients.unit,
      currentStock: ingredients.currentStock,
      reorderThreshold: ingredients.reorderThreshold,
      costPerUnitPaise: ingredients.costPerUnitPaise,
      updatedAt: ingredients.updatedAt,
    })
    .from(ingredients)
    .orderBy(asc(ingredients.name));
}

export async function restockIngredient(input: RestockInput) {
  return await db.transaction(async (tx) => {
    // Check if ingredient exists
    const [ingredient] = await tx
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, input.ingredientId));

    if (!ingredient) {
      throw new Error("Ingredient not found");
    }

    const newStock = ingredient.currentStock + input.quantity;

    // Update ingredient stock
    const [updatedIngredient] = await tx
      .update(ingredients)
      .set({
        currentStock: newStock,
        updatedAt: new Date(),
      })
      .where(eq(ingredients.id, input.ingredientId))
      .returning();

    // Record stock movement
    const [movement] = await tx
      .insert(stockMovements)
      .values({
        ingredientId: input.ingredientId,
        movementType: "restock",
        quantity: input.quantity,
        resultingStock: newStock,
        idempotencyKey: input.idempotencyKey || null,
        reason: input.reason || "Manual restock",
      })
      .returning();

    return {
      ingredient: updatedIngredient,
      movement,
    };
  });
}

/**
 * Consumes required recipe ingredients for an order.
 * Must be called when order moves to 'in_prep'.
 * Re-entrant / idempotent: if consumption was already recorded for this order, skips deductions.
 */
export async function consumeIngredientsForOrder(
  orderId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
) {
  // 1. Check if stock movements already exist for this order
  const existingMovements = await tx
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.orderId, orderId));

  const hasConsumption = existingMovements.some((m) => m.movementType === "consumption");
  if (hasConsumption) {
    // Already consumed ingredients for this order. Prevent duplicate deduction.
    return { alreadyConsumed: true };
  }

  // 2. Fetch order items
  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  if (items.length === 0) {
    return { alreadyConsumed: false, movementsCount: 0 };
  }

  // 3. Extract unique product IDs
  const productIds = items
    .map((item) => item.productId)
    .filter((id): id is string => id !== null);

  if (productIds.length === 0) {
    return { alreadyConsumed: false, movementsCount: 0 };
  }

  // 4. Fetch all recipes for these products
  const productRecipes = await tx
    .select({
      productId: recipes.productId,
      ingredientId: recipes.ingredientId,
      quantityRequired: recipes.quantityRequired,
    })
    .from(recipes)
    .where(inArray(recipes.productId, productIds));

  // 5. Aggregate required ingredients across all items
  const requiredByIngredient: Record<string, number> = {};

  for (const item of items) {
    if (!item.productId) continue;
    const itemRecipes = productRecipes.filter((r) => r.productId === item.productId);

    for (const recipe of itemRecipes) {
      const totalForProduct = recipe.quantityRequired * item.quantity;
      requiredByIngredient[recipe.ingredientId] =
        (requiredByIngredient[recipe.ingredientId] || 0) + totalForProduct;
    }
  }

  const ingredientIds = Object.keys(requiredByIngredient);
  if (ingredientIds.length === 0) {
    return { alreadyConsumed: false, movementsCount: 0 };
  }

  // 6. Fetch current stock for required ingredients
  const currentIngredients = await tx
    .select()
    .from(ingredients)
    .where(inArray(ingredients.id, ingredientIds));

  // 7. Check stock availability for each required ingredient
  const deficits: Array<{ ingredientName: string; required: number; available: number; unit: string }> = [];

  for (const ing of currentIngredients) {
    const required = requiredByIngredient[ing.id];
    if (ing.currentStock < required) {
      deficits.push({
        ingredientName: ing.name,
        required,
        available: ing.currentStock,
        unit: ing.unit,
      });
    }
  }

  if (deficits.length > 0) {
    throw new InsufficientStockError(deficits);
  }

  // 8. Deduct stock and record stock movements atomically
  let movementsCount = 0;
  for (const ing of currentIngredients) {
    const required = requiredByIngredient[ing.id];
    const newStock = ing.currentStock - required;

    // Update stock
    await tx
      .update(ingredients)
      .set({
        currentStock: newStock,
        updatedAt: new Date(),
      })
      .where(eq(ingredients.id, ing.id));

    // Record movement with idempotency key
    await tx.insert(stockMovements).values({
      ingredientId: ing.id,
      movementType: "consumption",
      quantity: required,
      resultingStock: newStock,
      orderId,
      idempotencyKey: `prep-${orderId}-${ing.id}`,
      reason: `Preparation consumption for order ${orderId}`,
    });

    movementsCount++;
  }

  return { alreadyConsumed: false, movementsCount };
}
