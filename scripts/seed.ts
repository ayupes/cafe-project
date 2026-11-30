import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { config } from "dotenv";
import * as schema from "../src/server/db/schema";

config();

async function runSeed() {
  console.log("=== KOVA Database Seed Script ===");

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.warn("⚠️  [PENDING] DATABASE_URL is not set.");
    console.warn("ℹ️  Seed script aborted safely. Ready to seed once Supabase credentials are configured.");
    process.exit(0);
  }

  const sql = postgres(connectionString, { max: 1 });
  const db = drizzle(sql, { schema });

  try {
    console.log("Seeding café categories...");
    const categoryData = [
      {
        name: "Espresso & Coffee",
        slug: "espresso-coffee",
        description: "Artisanal espresso and handcrafted hot coffees",
        displayOrder: 1,
      },
      {
        name: "Cold & Iced Beverages",
        slug: "cold-iced",
        description: "Refreshing cold brews, iced lattes, and signatures",
        displayOrder: 2,
      },
      {
        name: "Artisanal Teas",
        slug: "teas",
        description: "Ceremonial grade matcha and specialty single-origin infusions",
        displayOrder: 3,
      },
      {
        name: "Pastries & Bakery",
        slug: "pastries",
        description: "Freshly baked artisan viennoiserie and delicacies",
        displayOrder: 4,
      },
    ];

    const insertedCategories: Record<string, string> = {};
    for (const cat of categoryData) {
      const [record] = await db
        .insert(schema.categories)
        .values(cat)
        .onConflictDoUpdate({
          target: schema.categories.slug,
          set: {
            name: cat.name,
            description: cat.description,
            displayOrder: cat.displayOrder,
            updatedAt: new Date(),
          },
        })
        .returning();
      insertedCategories[cat.slug] = record.id;
    }
    console.log(`✓ Seeded ${Object.keys(insertedCategories).length} categories.`);

    console.log("Seeding ingredients and stock balances...");
    const ingredientData = [
      {
        name: "Specialty Espresso Blend Beans",
        unit: "g",
        currentStock: 25000, // 25 kg
        reorderThreshold: 5000, // 5 kg
        costPerUnitPaise: 250, // ₹2.50 per gram
      },
      {
        name: "Organic Whole Milk",
        unit: "ml",
        currentStock: 50000, // 50 Liters
        reorderThreshold: 10000, // 10 Liters
        costPerUnitPaise: 8, // ₹0.08 per ml
      },
      {
        name: "Barista Oat Milk",
        unit: "ml",
        currentStock: 30000, // 30 Liters
        reorderThreshold: 8000, // 8 Liters
        costPerUnitPaise: 22, // ₹0.22 per ml
      },
      {
        name: "Madagascar Vanilla Syrup",
        unit: "ml",
        currentStock: 5000, // 5 Liters
        reorderThreshold: 1000, // 1 Liter
        costPerUnitPaise: 80, // ₹0.80 per ml
      },
      {
        name: "Salted Caramel Sauce",
        unit: "ml",
        currentStock: 4000,
        reorderThreshold: 800,
        costPerUnitPaise: 95,
      },
      {
        name: "Ceremonial Uji Matcha Powder",
        unit: "g",
        currentStock: 1500, // 1.5 kg
        reorderThreshold: 300,
        costPerUnitPaise: 950, // ₹9.50 per gram
      },
      {
        name: "French Butter Croissant Dough",
        unit: "unit",
        currentStock: 120, // 120 pieces
        reorderThreshold: 30,
        costPerUnitPaise: 4500, // ₹45.00 per piece
      },
      {
        name: "Valrhona Dark Chocolate Batons",
        unit: "g",
        currentStock: 5000,
        reorderThreshold: 1000,
        costPerUnitPaise: 380, // ₹3.80 per gram
      },
      {
        name: "Purified Filter Water",
        unit: "ml",
        currentStock: 100000,
        reorderThreshold: 10000,
        costPerUnitPaise: 1,
      },
    ];

    const insertedIngredients: Record<string, string> = {};
    for (const ing of ingredientData) {
      const [record] = await db
        .insert(schema.ingredients)
        .values(ing)
        .onConflictDoUpdate({
          target: schema.ingredients.name,
          set: {
            unit: ing.unit,
            currentStock: ing.currentStock,
            reorderThreshold: ing.reorderThreshold,
            costPerUnitPaise: ing.costPerUnitPaise,
            updatedAt: new Date(),
          },
        })
        .returning();
      insertedIngredients[ing.name] = record.id;
    }
    console.log(`✓ Seeded ${Object.keys(insertedIngredients).length} ingredients.`);

    console.log("Seeding menu products...");
    const productData = [
      {
        categorySlug: "espresso-coffee",
        name: "Double Espresso",
        slug: "double-espresso",
        description: "Intense double shot of our house blend with rich crema",
        pricePaise: 18000, // ₹180.00
      },
      {
        categorySlug: "espresso-coffee",
        name: "Cappuccino",
        slug: "cappuccino",
        description: "Balanced espresso topped with silky, aerated whole milk foam",
        pricePaise: 24000, // ₹240.00
      },
      {
        categorySlug: "espresso-coffee",
        name: "Flat White",
        slug: "flat-white",
        description: "Velvety steamed whole milk poured over double ristretto",
        pricePaise: 25000, // ₹250.00
      },
      {
        categorySlug: "cold-iced",
        name: "Iced Vanilla Bean Latte",
        slug: "iced-vanilla-bean-latte",
        description: "Chilled espresso, whole milk, and real Madagascar vanilla over ice",
        pricePaise: 29000, // ₹290.00
      },
      {
        categorySlug: "cold-iced",
        name: "Single Origin Cold Brew",
        slug: "single-origin-cold-brew",
        description: "Slow-steeped for 18 hours for a sweet, chocolate-forward finish",
        pricePaise: 22000, // ₹220.00
      },
      {
        categorySlug: "teas",
        name: "Ceremonial Matcha Latte",
        slug: "ceremonial-matcha-latte",
        description: "Stone-ground Japanese Uji matcha whisked with oat milk",
        pricePaise: 31000, // ₹310.00
      },
      {
        categorySlug: "pastries",
        name: "Artisanal Butter Croissant",
        slug: "artisanal-butter-croissant",
        description: "Flaky, golden-brown laminated pastry baked fresh daily",
        pricePaise: 19000, // ₹190.00
      },
      {
        categorySlug: "pastries",
        name: "Pain au Chocolat",
        slug: "pain-au-chocolat",
        description: "Buttery croissant pastry wrapped around two batons of dark chocolate",
        pricePaise: 23000, // ₹230.00
      },
    ];

    const insertedProducts: Record<string, string> = {};
    for (const prod of productData) {
      const categoryId = insertedCategories[prod.categorySlug];
      const [record] = await db
        .insert(schema.products)
        .values({
          categoryId,
          name: prod.name,
          slug: prod.slug,
          description: prod.description,
          pricePaise: prod.pricePaise,
        })
        .onConflictDoUpdate({
          target: schema.products.slug,
          set: {
            categoryId,
            name: prod.name,
            description: prod.description,
            pricePaise: prod.pricePaise,
            updatedAt: new Date(),
          },
        })
        .returning();
      insertedProducts[prod.slug] = record.id;
    }
    console.log(`✓ Seeded ${Object.keys(insertedProducts).length} menu products.`);

    console.log("Seeding recipe-ingredient mappings...");
    const recipeMappings: Array<{
      productSlug: string;
      ingredientName: string;
      quantityRequired: number;
    }> = [
      // Double Espresso: 18g beans, 60ml water
      { productSlug: "double-espresso", ingredientName: "Specialty Espresso Blend Beans", quantityRequired: 18 },
      { productSlug: "double-espresso", ingredientName: "Purified Filter Water", quantityRequired: 60 },

      // Cappuccino: 18g beans, 150ml whole milk
      { productSlug: "cappuccino", ingredientName: "Specialty Espresso Blend Beans", quantityRequired: 18 },
      { productSlug: "cappuccino", ingredientName: "Organic Whole Milk", quantityRequired: 150 },

      // Flat White: 18g beans, 130ml whole milk
      { productSlug: "flat-white", ingredientName: "Specialty Espresso Blend Beans", quantityRequired: 18 },
      { productSlug: "flat-white", ingredientName: "Organic Whole Milk", quantityRequired: 130 },

      // Iced Vanilla Latte: 18g beans, 180ml whole milk, 30ml vanilla syrup
      { productSlug: "iced-vanilla-bean-latte", ingredientName: "Specialty Espresso Blend Beans", quantityRequired: 18 },
      { productSlug: "iced-vanilla-bean-latte", ingredientName: "Organic Whole Milk", quantityRequired: 180 },
      { productSlug: "iced-vanilla-bean-latte", ingredientName: "Madagascar Vanilla Syrup", quantityRequired: 30 },

      // Cold Brew: 25g beans, 250ml water
      { productSlug: "single-origin-cold-brew", ingredientName: "Specialty Espresso Blend Beans", quantityRequired: 25 },
      { productSlug: "single-origin-cold-brew", ingredientName: "Purified Filter Water", quantityRequired: 250 },

      // Matcha Latte: 5g matcha, 200ml oat milk
      { productSlug: "ceremonial-matcha-latte", ingredientName: "Ceremonial Uji Matcha Powder", quantityRequired: 5 },
      { productSlug: "ceremonial-matcha-latte", ingredientName: "Barista Oat Milk", quantityRequired: 200 },

      // Croissant: 1 croissant dough unit
      { productSlug: "artisanal-butter-croissant", ingredientName: "French Butter Croissant Dough", quantityRequired: 1 },

      // Pain au Chocolat: 1 croissant dough unit, 25g chocolate
      { productSlug: "pain-au-chocolat", ingredientName: "French Butter Croissant Dough", quantityRequired: 1 },
      { productSlug: "pain-au-chocolat", ingredientName: "Valrhona Dark Chocolate Batons", quantityRequired: 25 },
    ];

    let recipeCount = 0;
    for (const mapping of recipeMappings) {
      const productId = insertedProducts[mapping.productSlug];
      const ingredientId = insertedIngredients[mapping.ingredientName];

      if (!productId || !ingredientId) {
        console.warn(`Could not map recipe for ${mapping.productSlug} -> ${mapping.ingredientName}`);
        continue;
      }

      await db
        .insert(schema.recipes)
        .values({
          productId,
          ingredientId,
          quantityRequired: mapping.quantityRequired,
        })
        .onConflictDoUpdate({
          target: [schema.recipes.productId, schema.recipes.ingredientId],
          set: {
            quantityRequired: mapping.quantityRequired,
          },
        });
      recipeCount++;
    }
    console.log(`✓ Seeded ${recipeCount} recipe-ingredient proportions.`);

    console.log("Seeding product customization options & recipes...");
    const customizationData = [
      {
        slug: "size-regular",
        name: "Regular · 240 ml",
        type: "size",
        priceAdjustmentPaise: 0,
        displayOrder: 1,
      },
      {
        slug: "size-large",
        name: "Large · 350 ml",
        type: "size",
        priceAdjustmentPaise: 4000, // ₹40.00
        displayOrder: 2,
      },
      {
        slug: "addon-oat-milk",
        name: "Barista Oat Milk",
        type: "substitution",
        priceAdjustmentPaise: 3000, // ₹30.00
        displayOrder: 3,
      },
      {
        slug: "addon-extra-shot",
        name: "Extra Espresso Shot",
        type: "addon",
        priceAdjustmentPaise: 5000, // ₹50.00
        displayOrder: 4,
      },
      {
        slug: "addon-vanilla",
        name: "Madagascar Vanilla",
        type: "addon",
        priceAdjustmentPaise: 3000, // ₹30.00
        displayOrder: 5,
      },
    ];

    const insertedOptions: Record<string, string> = {};
    for (const opt of customizationData) {
      const [record] = await db
        .insert(schema.customizationOptions)
        .values(opt)
        .onConflictDoUpdate({
          target: schema.customizationOptions.slug,
          set: {
            name: opt.name,
            type: opt.type,
            priceAdjustmentPaise: opt.priceAdjustmentPaise,
            displayOrder: opt.displayOrder,
            updatedAt: new Date(),
          },
        })
        .returning();
      insertedOptions[opt.slug] = record.id;
    }
    console.log(`✓ Seeded ${Object.keys(insertedOptions).length} customization options.`);

    // Mapping applicable customizations to products
    const productCustomizationLinks: Array<{
      productSlug: string;
      optionSlug: string;
      isDefault?: boolean;
      displayOrder?: number;
    }> = [
      // Double Espresso: No drink sizes (standard 60ml double shot), can add extra shot
      { productSlug: "double-espresso", optionSlug: "addon-extra-shot", displayOrder: 1 },

      // Cappuccino: Regular (default), Large (+₹40); Oat Milk (+₹30), Extra Shot (+₹50), Vanilla (+₹30)
      { productSlug: "cappuccino", optionSlug: "size-regular", isDefault: true, displayOrder: 1 },
      { productSlug: "cappuccino", optionSlug: "size-large", displayOrder: 2 },
      { productSlug: "cappuccino", optionSlug: "addon-oat-milk", displayOrder: 3 },
      { productSlug: "cappuccino", optionSlug: "addon-extra-shot", displayOrder: 4 },
      { productSlug: "cappuccino", optionSlug: "addon-vanilla", displayOrder: 5 },

      // Flat White: Regular (default), Large (+₹40); Oat Milk (+₹30), Extra Shot (+₹50), Vanilla (+₹30)
      { productSlug: "flat-white", optionSlug: "size-regular", isDefault: true, displayOrder: 1 },
      { productSlug: "flat-white", optionSlug: "size-large", displayOrder: 2 },
      { productSlug: "flat-white", optionSlug: "addon-oat-milk", displayOrder: 3 },
      { productSlug: "flat-white", optionSlug: "addon-extra-shot", displayOrder: 4 },
      { productSlug: "flat-white", optionSlug: "addon-vanilla", displayOrder: 5 },

      // Iced Vanilla Bean Latte: Regular (default), Large (+₹40); Oat Milk (+₹30), Extra Shot (+₹50) (already has vanilla)
      { productSlug: "iced-vanilla-bean-latte", optionSlug: "size-regular", isDefault: true, displayOrder: 1 },
      { productSlug: "iced-vanilla-bean-latte", optionSlug: "size-large", displayOrder: 2 },
      { productSlug: "iced-vanilla-bean-latte", optionSlug: "addon-oat-milk", displayOrder: 3 },
      { productSlug: "iced-vanilla-bean-latte", optionSlug: "addon-extra-shot", displayOrder: 4 },

      // Single Origin Cold Brew: Regular (default), Large (+₹40); Vanilla (+₹30)
      { productSlug: "single-origin-cold-brew", optionSlug: "size-regular", isDefault: true, displayOrder: 1 },
      { productSlug: "single-origin-cold-brew", optionSlug: "size-large", displayOrder: 2 },
      { productSlug: "single-origin-cold-brew", optionSlug: "addon-vanilla", displayOrder: 3 },

      // Ceremonial Matcha Latte: Regular (default), Large (+₹40); Vanilla (+₹30) (already uses oat milk, no espresso)
      { productSlug: "ceremonial-matcha-latte", optionSlug: "size-regular", isDefault: true, displayOrder: 1 },
      { productSlug: "ceremonial-matcha-latte", optionSlug: "size-large", displayOrder: 2 },
      { productSlug: "ceremonial-matcha-latte", optionSlug: "addon-vanilla", displayOrder: 3 },

      // Artisanal Butter Croissant & Pain au Chocolat: No beverage sizes, no beverage add-ons
    ];

    let linkCount = 0;
    for (const link of productCustomizationLinks) {
      const productId = insertedProducts[link.productSlug];
      const customizationOptionId = insertedOptions[link.optionSlug];
      if (!productId || !customizationOptionId) continue;

      await db
        .insert(schema.productCustomizations)
        .values({
          productId,
          customizationOptionId,
          isDefault: link.isDefault || false,
          displayOrder: link.displayOrder || 0,
        })
        .onConflictDoUpdate({
          target: [schema.productCustomizations.productId, schema.productCustomizations.customizationOptionId],
          set: {
            isDefault: link.isDefault || false,
            displayOrder: link.displayOrder || 0,
          },
        });
      linkCount++;
    }
    console.log(`✓ Seeded ${linkCount} product-customization mappings.`);

    // Seed ingredient deltas for customizations
    // Clear previous deltas to keep seed idempotent
    await db.delete(schema.customizationIngredientDeltas);

    const deltaData = [
      // 1. Extra Espresso Shot (applies universally to any coffee product): +9g Specialty Espresso Blend Beans
      {
        customizationOptionSlug: "addon-extra-shot",
        productSlug: null,
        ingredientName: "Specialty Espresso Blend Beans",
        deltaQuantity: 9,
        replacesIngredientName: null,
      },
      // 2. Madagascar Vanilla (applies universally): +20ml Madagascar Vanilla Syrup
      {
        customizationOptionSlug: "addon-vanilla",
        productSlug: null,
        ingredientName: "Madagascar Vanilla Syrup",
        deltaQuantity: 20,
        replacesIngredientName: null,
      },
      // 3. Barista Oat Milk substitution: Replaces Organic Whole Milk with Barista Oat Milk (1:1)
      {
        customizationOptionSlug: "addon-oat-milk",
        productSlug: null,
        ingredientName: "Barista Oat Milk",
        deltaQuantity: 0,
        replacesIngredientName: "Organic Whole Milk",
      },
      // 4. Large size deltas per product:
      // Cappuccino Large (350ml): +70ml Organic Whole Milk
      {
        customizationOptionSlug: "size-large",
        productSlug: "cappuccino",
        ingredientName: "Organic Whole Milk",
        deltaQuantity: 70,
        replacesIngredientName: null,
      },
      // Flat White Large (350ml): +70ml Organic Whole Milk
      {
        customizationOptionSlug: "size-large",
        productSlug: "flat-white",
        ingredientName: "Organic Whole Milk",
        deltaQuantity: 70,
        replacesIngredientName: null,
      },
      // Iced Vanilla Latte Large (350ml): +70ml Organic Whole Milk
      {
        customizationOptionSlug: "size-large",
        productSlug: "iced-vanilla-bean-latte",
        ingredientName: "Organic Whole Milk",
        deltaQuantity: 70,
        replacesIngredientName: null,
      },
      // Cold Brew Large (350ml): +10g Espresso Beans, +100ml Purified Water
      {
        customizationOptionSlug: "size-large",
        productSlug: "single-origin-cold-brew",
        ingredientName: "Specialty Espresso Blend Beans",
        deltaQuantity: 10,
        replacesIngredientName: null,
      },
      {
        customizationOptionSlug: "size-large",
        productSlug: "single-origin-cold-brew",
        ingredientName: "Purified Filter Water",
        deltaQuantity: 100,
        replacesIngredientName: null,
      },
      // Ceremonial Matcha Latte Large (350ml): +2g Matcha Powder, +70ml Oat Milk
      {
        customizationOptionSlug: "size-large",
        productSlug: "ceremonial-matcha-latte",
        ingredientName: "Ceremonial Uji Matcha Powder",
        deltaQuantity: 2,
        replacesIngredientName: null,
      },
      {
        customizationOptionSlug: "size-large",
        productSlug: "ceremonial-matcha-latte",
        ingredientName: "Barista Oat Milk",
        deltaQuantity: 70,
        replacesIngredientName: null,
      },
    ];

    let deltaCount = 0;
    for (const d of deltaData) {
      const customizationOptionId = insertedOptions[d.customizationOptionSlug];
      const ingredientId = insertedIngredients[d.ingredientName];
      const replacesIngredientId = d.replacesIngredientName ? insertedIngredients[d.replacesIngredientName] : null;
      const productId = d.productSlug ? insertedProducts[d.productSlug] : null;

      if (!customizationOptionId || !ingredientId) continue;

      await db.insert(schema.customizationIngredientDeltas).values({
        customizationOptionId,
        productId,
        ingredientId,
        deltaQuantity: d.deltaQuantity,
        replacesIngredientId,
      });
      deltaCount++;
    }
    console.log(`✓ Seeded ${deltaCount} customization recipe ingredient deltas.`);

    console.log("✅ Seed completed successfully.");
    await sql.end();
    process.exit(0);
  } catch (err) {
    console.error("❌ Seed error:", err);
    await sql.end({ timeout: 1 }).catch(() => {});
    process.exit(1);
  }
}

runSeed();
