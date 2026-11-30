import { db } from "@/server/db";
import { categories, products } from "@/server/db/schema";
import { eq, asc } from "drizzle-orm";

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
  const allProducts = await db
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
