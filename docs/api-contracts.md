# API Contracts & Service Conventions

This document specifies the communication standards, status lifecycle conventions, and provisional endpoint inventory for the KOVA platform.

> [!IMPORTANT]
> **Status: PROVISIONAL**
> All endpoint paths, parameters, and payload structures listed in this document represent the initial planned surface area for frontend/backend coordination. Final request and response schemas will be formally locked once the backend database schema and Drizzle models are approved.

---

## 1. General API & Protocol Conventions

### 1.1 Communication Patterns
- **Next.js App Router Route Handlers:** RESTful JSON endpoints located under `src/app/api/v1/*`.
- **Server Actions:** Used for direct form submissions and mutations within React Server Components where appropriate.
- **Supabase Realtime:** WebSocket subscriptions for live event broadcasts (e.g., new kitchen tickets, order status updates).

### 1.2 Data Standards & Types
- **Monetary Values:** All prices, sub-totals, discounts, taxes, and transaction amounts MUST be represented as **integer paise** (`1 INR = 100 paise`). No floating-point currencies.
- **Timestamps:** Standard ISO-8601 UTC strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- **Identifiers:** UUIDv4 strings for entities (`id: string`).
- **Response Format:**
  ```json
  {
    "data": { ... } | [ ... ],
    "error": null | { "code": "STRING_CODE", "message": "Human readable message" }
  }
  ```

---

## 2. Provisional Endpoint Inventory

### 2.1 Products & Menu (`/api/v1/products`)
*Manages menu categories, product catalog, recipes, and real-time item availability.*

| Method | Endpoint | Purpose | Access Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | Retrieve active menu items grouped by category with pricing | Cashier, Manager |
| `GET` | `/api/v1/products/:id` | Retrieve single product details including recipe references | Manager |
| `POST` | `/api/v1/products` | Create a new menu item | Manager |
| `PATCH` | `/api/v1/products/:id` | Update product details, price, or active status | Manager |
| `PATCH` | `/api/v1/products/:id/availability` | Quick toggle for out-of-stock / available status | Cashier, Kitchen, Manager |

---

### 2.2 Orders & Order Lifecycle (`/api/v1/orders`)
*Handles order creation, ticket dispatching, table associations, and kitchen status transitions.*

| Method | Endpoint | Purpose | Access Role |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/orders` | Create a new order with snapshot item prices and dispatch ticket | Cashier |
| `GET` | `/api/v1/orders` | Query orders with status, date, or table filters | Cashier, Manager |
| `GET` | `/api/v1/orders/active` | Query active orders for POS and Kitchen displays | Cashier, Kitchen |
| `GET` | `/api/v1/orders/:id` | Retrieve full order details including items and payment status | Cashier, Kitchen, Manager |
| `PATCH` | `/api/v1/orders/:id/status` | Advance status (`pending` -> `in_prep` -> `ready` -> `completed` -> `cancelled`) | Kitchen, Cashier |
| `POST` | `/api/v1/orders/:id/cancel` | Cancel order with reason (does NOT automatically restore stock) | Manager, Cashier |

> **Inventory Depletion Trigger:** When an order's status transitions to `in_prep` (Preparation Started), the backend triggers recipe-based ingredient stock consumption.

---

### 2.3 Payments & Transactions (`/api/v1/payments`)
*Manages transaction records, payment methods, and refunds in an isolated ledger.*

| Method | Endpoint | Purpose | Access Role |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payments` | Record a payment transaction for an order (cash, card, UPI) with idempotency key | Cashier |
| `GET` | `/api/v1/payments/:id` | Retrieve transaction details and receipt info | Cashier, Manager |
| `POST` | `/api/v1/payments/:id/refund` | Process full or partial refund against a recorded payment | Manager |
| `GET` | `/api/v1/orders/:orderId/payments` | List all payment attempts and transactions associated with an order | Cashier, Manager |

---

### 2.4 Ingredients & Inventory (`/api/v1/inventory`)
*Manages raw ingredient master catalog, stock levels, stock movement logs, and recipe mappings.*

| Method | Endpoint | Purpose | Access Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/inventory/ingredients` | List all ingredients with current stock levels and unit of measure | Manager, Kitchen |
| `POST` | `/api/v1/inventory/restock` | Record stock receipt / manual restock entry | Manager |
| `POST` | `/api/v1/inventory/wastage` | Record recorded wastage or spoilage | Manager, Kitchen |
| `GET` | `/api/v1/inventory/ledger` | Audit log of stock movements (depletions, restocks, adjustments) | Manager |
| `GET` | `/api/v1/inventory/recipes/:productId` | Retrieve recipe ingredient proportions for a product | Manager |
| `PUT` | `/api/v1/inventory/recipes/:productId` | Define or update recipe ingredient mapping for a product | Manager |

---

### 2.5 Sales & Operational Analytics (`/api/v1/analytics`)
*Delivers verified reporting derived directly from PostgreSQL aggregations.*

| Method | Endpoint | Purpose | Access Role |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/summary` | Today's KPI metrics (gross sales in paise, net sales, order count, AOV) | Manager |
| `GET` | `/api/v1/analytics/revenue` | Time-series revenue data across dates/hours for Recharts visualizations | Manager |
| `GET` | `/api/v1/analytics/top-products` | Product sales velocity ranking by volume and revenue | Manager |
| `GET` | `/api/v1/analytics/hourly-load` | Order distribution by hour of day for staffing and prep forecasting | Manager |
| `GET` | `/api/v1/analytics/inventory-health` | Low-stock alerts, reorder thresholds, and depletion velocity | Manager |

---

## 3. Realtime Events (Supabase Realtime Channels)

- `channel: kitchen_tickets`
  - Event `order_created`: Dispatched when cashier registers a new kitchen order.
  - Event `order_status_updated`: Dispatched when prep status advances.
- `channel: pos_updates`
  - Event `order_ready`: Notifies cashiers when orders are ready for collection.
  - Event `stock_depleted`: Alerts cashiers if an item becomes 86'd (unavailable).
