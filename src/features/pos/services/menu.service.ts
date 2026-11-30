import { db } from "@/server/db";
import {
  categories,
  products,
  productCustomizations,
  customizationOptions,
} from "@/server/db/schema";
import { eq, asc, sql } from "drizzle-orm";

export async function getMenuCategoriesAndProducts() {
  // Query active categories ordered by displayOrder
  const allCategories = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
      displayOrder: categories.displayOrder,
    })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.displayOrder));

  // Query active products
  const dbProducts = await db
    .select({
      id: products.id,
      categoryId: products.categoryId,
      name: products.name,
      slug: products.slug,
      description: products.description,
      pricePaise: products.pricePaise,
      isAvailable: products.isAvailable,
    })
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.name));

  // Query all active product customizations
  const allCustomizations = await db
    .select({
      productId: productCustomizations.productId,
      optionId: customizationOptions.id,
      slug: customizationOptions.slug,
      name: customizationOptions.name,
      type: customizationOptions.type,
      priceAdjustmentPaise: sql<number>`COALESCE(${productCustomizations.priceAdjustmentPaise}, ${customizationOptions.priceAdjustmentPaise})`,
      isDefault: productCustomizations.isDefault,
      displayOrder: customizationOptions.displayOrder,
    })
    .from(productCustomizations)
    .innerJoin(
      customizationOptions,
      eq(productCustomizations.customizationOptionId, customizationOptions.id)
    )
    .where(eq(customizationOptions.isActive, true))
    .orderBy(asc(customizationOptions.displayOrder));

  // Map customizations to products
  const allProducts = dbProducts.map((prod) => {
    const prodCustomizations = allCustomizations.filter(
      (c) => c.productId === prod.id
    );

    const sizes = prodCustomizations
      .filter((c) => c.type === "size")
      .map((c) => ({
        id: c.optionId,
        slug: c.slug,
        label: c.name,
        priceAdjustmentPaise: Number(c.priceAdjustmentPaise),
        isDefault: c.isDefault,
      }));

    const addons = prodCustomizations
      .filter((c) => c.type === "addon" || c.type === "substitution")
      .map((c) => ({
        id: c.optionId,
        slug: c.slug,
        name: c.name,
        type: c.type,
        priceAdjustmentPaise: Number(c.priceAdjustmentPaise),
      }));

    return {
      ...prod,
      sizes: sizes.length > 0 ? sizes : undefined,
      addons: addons.length > 0 ? addons : undefined,
      customizations: prodCustomizations.map((c) => ({
        id: c.optionId,
        slug: c.slug,
        name: c.name,
        type: c.type,
        priceAdjustmentPaise: Number(c.priceAdjustmentPaise),
        isDefault: c.isDefault,
      })),
    };
  });

  // Group products under categories
  const categoryMap = allCategories.map((category) => ({
    ...category,
    products: allProducts.filter((product) => product.categoryId === category.id),
  }));

  return {
    categories: categoryMap,
    allProducts,
  };
}
