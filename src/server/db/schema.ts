import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// ============================================================================
// 1. PRODUCTS & MENU CATEGORIES
// ============================================================================

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    displayOrder: integer("display_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("categories_slug_idx").on(table.slug),
    index("categories_display_order_idx").on(table.displayOrder),
  ]
);

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    pricePaise: integer("price_paise").notNull(),
    isAvailable: boolean("is_available").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("products_slug_idx").on(table.slug),
    index("products_category_id_idx").on(table.categoryId),
    check("products_price_non_negative", sql`${table.pricePaise} >= 0`),
  ]
);

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  recipes: many(recipes),
  orderItems: many(orderItems),
}));

// ============================================================================
// 2. INGREDIENTS & PRODUCT RECIPES
// ============================================================================

export const ingredients = pgTable(
  "ingredients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull().unique(),
    unit: text("unit").notNull(), // e.g., 'g', 'ml', 'unit'
    currentStock: integer("current_stock").notNull().default(0),
    reorderThreshold: integer("reorder_threshold").notNull().default(0),
    costPerUnitPaise: integer("cost_per_unit_paise").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ingredients_name_idx").on(table.name),
    check("ingredients_cost_non_negative", sql`${table.costPerUnitPaise} >= 0`),
    check("ingredients_reorder_threshold_non_negative", sql`${table.reorderThreshold} >= 0`),
  ]
);

export const ingredientsRelations = relations(ingredients, ({ many }) => ({
  recipes: many(recipes),
  stockMovements: many(stockMovements),
}));

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "restrict" }),
    quantityRequired: integer("quantity_required").notNull(), // In ingredient's base unit (g, ml, unit)
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("recipes_product_ingredient_idx").on(
      table.productId,
      table.ingredientId
    ),
    check("recipes_quantity_positive", sql`${table.quantityRequired} > 0`),
  ]
);

export const recipesRelations = relations(recipes, ({ one }) => ({
  product: one(products, {
    fields: [recipes.productId],
    references: [products.id],
  }),
  ingredient: one(ingredients, {
    fields: [recipes.ingredientId],
    references: [ingredients.id],
  }),
}));

// ============================================================================
// 3. ORDERS & ORDER ITEMS
// ============================================================================

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    orderType: text("order_type").notNull().default("dine_in"), // 'dine_in' | 'takeaway' | 'delivery'
    tableNumber: text("table_number"),
    customerName: text("customer_name"),
    status: text("status").notNull().default("pending"), // 'pending' | 'in_prep' | 'ready' | 'completed' | 'cancelled'
    paymentStatus: text("payment_status").notNull().default("unpaid"), // 'unpaid' | 'partially_paid' | 'paid' | 'refunded' | 'partially_refunded'
    subtotalPaise: integer("subtotal_paise").notNull().default(0),
    discountPaise: integer("discount_paise").notNull().default(0),
    taxPaise: integer("tax_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull().default(0),
    notes: text("notes"),
    prepStartedAt: timestamp("prep_started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_order_number_idx").on(table.orderNumber),
    index("orders_status_idx").on(table.status),
    index("orders_payment_status_idx").on(table.paymentStatus),
    index("orders_created_at_idx").on(table.createdAt),
    check(
      "orders_order_type_check",
      sql`${table.orderType} in ('dine_in', 'takeaway', 'delivery')`
    ),
    check(
      "orders_status_check",
      sql`${table.status} in ('pending', 'in_prep', 'ready', 'completed', 'cancelled')`
    ),
    check(
      "orders_payment_status_check",
      sql`${table.paymentStatus} in ('unpaid', 'partially_paid', 'paid', 'refunded', 'partially_refunded')`
    ),
    check("orders_subtotal_non_negative", sql`${table.subtotalPaise} >= 0`),
    check("orders_discount_non_negative", sql`${table.discountPaise} >= 0`),
    check("orders_tax_non_negative", sql`${table.taxPaise} >= 0`),
    check("orders_total_non_negative", sql`${table.totalPaise} >= 0`),
  ]
);

export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
  payments: many(payments),
  refunds: many(refunds),
  stockMovements: many(stockMovements),
}));

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    productName: text("product_name").notNull(), // Preserved historical product name
    unitPricePaise: integer("unit_price_paise").notNull(), // Preserved historical snapshot price
    quantity: integer("quantity").notNull(),
    subtotalPaise: integer("subtotal_paise").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId),
    index("order_items_product_id_idx").on(table.productId),
    check("order_items_quantity_positive", sql`${table.quantity} > 0`),
    check("order_items_unit_price_non_negative", sql`${table.unitPricePaise} >= 0`),
    check("order_items_subtotal_non_negative", sql`${table.subtotalPaise} >= 0`),
  ]
);

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

// ============================================================================
// 4. PAYMENTS & REFUNDS (SEPARATE LEDGER WITH IDEMPOTENCY)
// ============================================================================

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountPaise: integer("amount_paise").notNull(),
    paymentMethod: text("payment_method").notNull(), // 'cash' | 'card' | 'upi'
    status: text("status").notNull().default("completed"), // 'pending' | 'completed' | 'failed' | 'refunded'
    idempotencyKey: text("idempotency_key").unique(), // Idempotency key to prevent duplicate charges
    transactionReference: text("transaction_reference"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payments_order_id_idx").on(table.orderId),
    uniqueIndex("payments_idempotency_key_idx").on(table.idempotencyKey),
    check(
      "payments_method_check",
      sql`${table.paymentMethod} in ('cash', 'card', 'upi')`
    ),
    check(
      "payments_status_check",
      sql`${table.status} in ('pending', 'completed', 'failed', 'refunded')`
    ),
    check("payments_amount_positive", sql`${table.amountPaise} > 0`),
  ]
);

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
  refunds: many(refunds),
}));

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountPaise: integer("amount_paise").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("completed"), // 'pending' | 'completed' | 'failed'
    idempotencyKey: text("idempotency_key").unique(), // Idempotency key to prevent duplicate refunds
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("refunds_payment_id_idx").on(table.paymentId),
    index("refunds_order_id_idx").on(table.orderId),
    uniqueIndex("refunds_idempotency_key_idx").on(table.idempotencyKey),
    check("refunds_amount_positive", sql`${table.amountPaise} > 0`),
    check(
      "refunds_status_check",
      sql`${table.status} in ('pending', 'completed', 'failed')`
    ),
  ]
);

export const refundsRelations = relations(refunds, ({ one }) => ({
  payment: one(payments, {
    fields: [refunds.paymentId],
    references: [payments.id],
  }),
  order: one(orders, {
    fields: [refunds.orderId],
    references: [orders.id],
  }),
}));

// ============================================================================
// 5. INGREDIENT STOCK MOVEMENTS (IMMUTABLE AUDIT LEDGER)
// ============================================================================

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "restrict" }),
    movementType: text("movement_type").notNull(), // 'restock' | 'consumption' | 'wastage' | 'adjustment'
    quantity: integer("quantity").notNull(), // Positive integer in base units (g, ml, unit)
    resultingStock: integer("resulting_stock"), // Snapshot of current stock after movement
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }), // Associated order for consumption
    idempotencyKey: text("idempotency_key").unique(), // Idempotency key for preparation stock deductions
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("stock_movements_ingredient_id_idx").on(table.ingredientId),
    index("stock_movements_order_id_idx").on(table.orderId),
    index("stock_movements_movement_type_idx").on(table.movementType),
    uniqueIndex("stock_movements_idempotency_key_idx").on(table.idempotencyKey),
    check(
      "stock_movements_type_check",
      sql`${table.movementType} in ('restock', 'consumption', 'wastage', 'adjustment')`
    ),
    check("stock_movements_quantity_positive", sql`${table.quantity} > 0`),
  ]
);

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  ingredient: one(ingredients, {
    fields: [stockMovements.ingredientId],
    references: [ingredients.id],
  }),
  order: one(orders, {
    fields: [stockMovements.orderId],
    references: [orders.id],
  }),
}));
