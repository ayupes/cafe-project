import { db } from "@/server/db";
import {
  ingredients,
  recipes,
  stockMovements,
  orderItems,
  customizationIngredientDeltas,
} from "@/server/db/schema";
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

  // Extract all customization option IDs present in the items' snapshot
  const allOptionIds: string[] = [];
  for (const item of items) {
    if (Array.isArray(item.customizations)) {
      for (const c of item.customizations as Array<{ id: string }>) {
        if (c.id && !allOptionIds.includes(c.id)) {
          allOptionIds.push(c.id);
        }
      }
    }
  }

  // Fetch recipe ingredient deltas for active customization options
  let customizationDeltas: Array<{
    customizationOptionId: string;
    productId: string | null;
    ingredientId: string;
    deltaQuantity: number;
    replacesIngredientId: string | null;
  }> = [];

  if (allOptionIds.length > 0) {
    customizationDeltas = await tx
      .select({
        customizationOptionId: customizationIngredientDeltas.customizationOptionId,
        productId: customizationIngredientDeltas.productId,
        ingredientId: customizationIngredientDeltas.ingredientId,
        deltaQuantity: customizationIngredientDeltas.deltaQuantity,
        replacesIngredientId: customizationIngredientDeltas.replacesIngredientId,
      })
      .from(customizationIngredientDeltas)
      .where(inArray(customizationIngredientDeltas.customizationOptionId, allOptionIds));
  }

  // 5. Aggregate required ingredients across all items with customization adjustments
  const requiredByIngredient: Record<string, number> = {};

  for (const item of items) {
    if (!item.productId) continue;

    // A. Start with base recipe requirements for 1 unit of this product
    const unitIngredients: Record<string, number> = {};
    const itemRecipes = productRecipes.filter((r) => r.productId === item.productId);
    for (const recipe of itemRecipes) {
      unitIngredients[recipe.ingredientId] = recipe.quantityRequired;
    }

    // B. Apply customization ingredient adjustments
    const itemCustomizations = Array.isArray(item.customizations)
      ? (item.customizations as Array<{ id: string; type: string }>)
      : [];
    const itemOptionIds = itemCustomizations.map((c) => c.id);

    const relevantDeltas = customizationDeltas.filter(
      (d) =>
        itemOptionIds.includes(d.customizationOptionId) &&
        (d.productId === item.productId || d.productId === null)
    );

    // B.1 Apply additive deltas (e.g., extra shot, vanilla, large size milk/beans/water)
    for (const delta of relevantDeltas) {
      if (delta.deltaQuantity > 0 && !delta.replacesIngredientId) {
        unitIngredients[delta.ingredientId] =
          (unitIngredients[delta.ingredientId] || 0) + delta.deltaQuantity;
      }
    }

    // B.2 Apply ingredient substitutions (e.g., oat milk substituting 100% of whole milk)
    for (const delta of relevantDeltas) {
      if (delta.replacesIngredientId) {
        const originalQty = unitIngredients[delta.replacesIngredientId] || 0;
        if (originalQty > 0) {
          // Transfer entire required volume to substituting ingredient
          unitIngredients[delta.ingredientId] =
            (unitIngredients[delta.ingredientId] || 0) + originalQty;
          unitIngredients[delta.replacesIngredientId] = 0;
        }
      }
    }

    // C. Multiply by item quantity and aggregate
    for (const [ingId, qty] of Object.entries(unitIngredients)) {
      if (qty > 0) {
        requiredByIngredient[ingId] =
          (requiredByIngredient[ingId] || 0) + qty * item.quantity;
      }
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
