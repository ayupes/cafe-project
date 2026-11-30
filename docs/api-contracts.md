# KOVA API Contracts & Service Specifications

This document defines the actual request and response structures, status codes, and payload contracts for all implemented backend endpoints in Milestone 3.

---

## 1. General Conventions

- **Base URL:** `/api/*`
- **Monetary Units:** All prices, sub-totals, discounts, taxes, and payment amounts are represented strictly as **integer paise** (`1 INR = 100 paise`).
- **Standard Success Response Format:**
  ```json
  {
    "success": true,
    "data": { ... } | [ ... ]
  }
  ```
- **Standard Error Response Format:**
  ```json
  {
    "success": false,
    "error": {
      "message": "Human-readable description of error",
      "code": "ERROR_CODE"
    }
  }
  ```
- **HTTP Status Codes:**
  - `200 OK`: Request succeeded.
  - `201 Created`: Resource successfully created.
  - `400 Bad Request`: Validation failure or invalid lifecycle transition.
  - `401 Unauthorized`: Missing or invalid authentication token.
  - `403 Forbidden`: Insufficient role permissions.
  - `404 Not Found`: Target resource was not found.
  - `409 Conflict`: Insufficient stock or conflict.
  - `500 Internal Server Error`: Unhandled server exception.

### 1.1 Authentication & Security Conventions
- **Browser Sessions (Recommended):** Browser applications authenticate via secure, `HttpOnly`, `SameSite=Lax` cookies (`kova-demo-token`) issued automatically by `POST /api/auth/demo-login`. **Do not store tokens in `localStorage` or `sessionStorage`.**
- **Direct API Clients:** Direct HTTP clients (cURL, mobile apps, or backend scripts) can supply standard `Authorization: Bearer <signed_session_token>`.
- **CSRF Protection:** State-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) authenticated via browser cookies enforce server-side Origin verification.
- **Brute-Force Throttling:** The demo login endpoint implements IP-based rate limiting (max 5 failed attempts per 15-minute window; returns `429 Too Many Requests`).
- **Zero Server-Secret Exposure:** Session tokens returned to clients are time-limited cryptographically signed payloads. Server secrets (`DEMO_ACCESS_CODE`, `DEMO_SESSION_SECRET`) are never sent to the browser.
- **Public Endpoints:** `GET /api/products` (accessible anonymously for menu browsing).
- **Protected Endpoints:** All `/api/orders/*`, `/api/payments/*`, `/api/inventory/*`, and `/api/analytics/*` require valid authentication.
- **Demo Access for Evaluators / Professors:**
  Use the preconfigured demo login endpoint `POST /api/auth/demo-login` with `{ "accessCode": "<CONFIGURED_DEMO_ACCESS_CODE>" }`.

---

## 2. Authentication APIs

### `POST /api/auth/demo-login`
Authenticates an evaluator or staff member using a configured demo access code without requiring individual registration. Sets a secure `HttpOnly` cookie and returns signed session metadata.

**Request Body:**
```json
{
  "accessCode": "<CONFIGURED_DEMO_ACCESS_CODE>"
}
```

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "message": "Demo session established successfully",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...signed_session_token",
    "user": {
      "id": "demo-user-session",
      "email": "demo@kova.cafe",
      "role": "manager"
    }
  }
}
```

---

### `GET /api/auth/me`
Retrieves the profile and role of the currently authenticated user.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "demo-manager-id",
      "email": "demo@kova.cafe",
      "role": "manager"
    }
  }
}
```

### `POST /api/auth/logout`
Server-side logout that clears the `kova-demo-token` `HttpOnly` session cookie with matching security attributes (`Max-Age=0`). Includes Origin-based CSRF protection.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully"
  }
}
```

---

## 3. Menu & Products API

### `GET /api/products`
Returns all active menu categories and available products, grouped for frontend navigation.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "categories": [
      {
        "id": "e4b7b252-870f-4886-9040-023a1a36423c",
        "name": "Espresso & Coffee",
        "slug": "espresso-coffee",
        "description": "Artisanal espresso and handcrafted hot coffees",
        "displayOrder": 1,
        "products": [
          {
            "id": "97e64fe2-efb4-4b47-ba21-17180556da87",
            "categoryId": "e4b7b252-870f-4886-9040-023a1a36423c",
            "name": "Cappuccino",
            "slug": "cappuccino",
            "description": "Balanced espresso topped with silky, aerated whole milk foam",
            "pricePaise": 24000,
            "isAvailable": true
          }
        ]
      }
    ],
    "allProducts": [
      {
        "id": "97e64fe2-efb4-4b47-ba21-17180556da87",
        "categoryId": "e4b7b252-870f-4886-9040-023a1a36423c",
        "name": "Cappuccino",
        "slug": "cappuccino",
        "description": "Balanced espresso topped with silky, aerated whole milk foam",
        "pricePaise": 24000,
        "isAvailable": true
      }
    ]
  }
}
```

---

## 3. Order APIs & Lifecycle

### `POST /api/orders`
Creates a new order. Totals are calculated server-side from authoritative database prices.

**Request Body:**
```json
{
  "orderType": "dine_in",
  "tableNumber": "T-04",
  "customerName": "Rohan",
  "notes": "Extra hot",
  "items": [
    {
      "productId": "97e64fe2-efb4-4b47-ba21-17180556da87",
      "quantity": 2,
      "notes": "Oat milk sub if available"
    }
  ]
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "id": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
    "orderNumber": "ORD-20261130-4921",
    "orderType": "dine_in",
    "tableNumber": "T-04",
    "customerName": "Rohan",
    "status": "pending",
    "paymentStatus": "unpaid",
    "subtotalPaise": 48000,
    "discountPaise": 0,
    "taxPaise": 0,
    "totalPaise": 48000,
    "notes": "Extra hot",
    "prepStartedAt": null,
    "completedAt": null,
    "cancelledAt": null,
    "cancellationReason": null,
    "createdAt": "2026-11-30T14:50:00.000Z",
    "items": [
      {
        "id": "31b0e9df-dc61-464a-9128-4e55e3a89047",
        "orderId": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
        "productId": "97e64fe2-efb4-4b47-ba21-17180556da87",
        "productName": "Cappuccino",
        "unitPricePaise": 24000,
        "quantity": 2,
        "subtotalPaise": 48000,
        "notes": "Oat milk sub if available"
      }
    ]
  }
}
```

---

### `GET /api/orders`
Retrieves a list of orders. Supports optional status filtering.

**Query Parameters:**
- `status`: Comma-separated list of statuses, e.g. `?status=pending,in_prep` or `?status=all`.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
      "orderNumber": "ORD-20261130-4921",
      "status": "pending",
      "paymentStatus": "unpaid",
      "totalPaise": 48000,
      "items": [ ... ]
    }
  ]
}
```

---

### `GET /api/orders/[id]`
Retrieves full details of a specific order, including its items and payment transaction records.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "id": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
    "orderNumber": "ORD-20261130-4921",
    "status": "in_prep",
    "paymentStatus": "partially_paid",
    "totalPaise": 48000,
    "items": [ ... ],
    "payments": [ ... ]
  }
}
```

---

### `PATCH /api/orders/[id]/status`
Advances an order's lifecycle status.

**Allowed State Transitions:**
- `pending` -> `in_prep`, `cancelled`
- `in_prep` -> `ready`, `cancelled`
- `ready` -> `completed`, `cancelled`
- `completed` (terminal)
- `cancelled` (terminal)

> **Important Inventory Rule:** Transitioning to `in_prep` triggers automatic recipe-based inventory consumption. If stock is insufficient, the call fails with `409 Conflict`. Cancelling an order after preparation never restores consumed ingredients automatically.

**Request Body:**
```json
{
  "status": "in_prep"
}
```

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "id": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
    "status": "in_prep",
    "prepStartedAt": "2026-11-30T14:52:00.000Z"
  }
}
```

**Error Response `409 Conflict` (Insufficient Stock):**
```json
{
  "success": false,
  "error": {
    "message": "Insufficient stock for preparation: Specialty Espresso Blend Beans: required 36g, available 10g",
    "code": "INSUFFICIENT_STOCK"
  }
}
```

---

## 4. Inventory APIs

### `GET /api/inventory`
Returns all tracked ingredients, current stock levels, base units, and reorder thresholds.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "3b1cbff2-d6f7-4144-8ea0-3f4066929944",
      "name": "Specialty Espresso Blend Beans",
      "unit": "g",
      "currentStock": 25000,
      "reorderThreshold": 5000,
      "costPerUnitPaise": 250,
      "updatedAt": "2026-11-30T14:48:00.000Z"
    }
  ]
}
```

---

### `POST /api/inventory/restock`
Records a manual restock or shipment arrival. Updates stock and inserts a `stock_movements` record atomically.

**Request Body:**
```json
{
  "ingredientId": "3b1cbff2-d6f7-4144-8ea0-3f4066929944",
  "quantity": 5000,
  "reason": "Shipment #104 arrival",
  "idempotencyKey": "restock-shipment-104-beans"
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "ingredient": {
      "id": "3b1cbff2-d6f7-4144-8ea0-3f4066929944",
      "currentStock": 30000
    },
    "movement": {
      "id": "b182cb6a-72ef-4e3a-9e12-c244b7d526a1",
      "movementType": "restock",
      "quantity": 5000,
      "resultingStock": 30000
    }
  }
}
```

---

## 5. Payment API

### `POST /api/payments`
Records a payment for an order. Supports partial payments, enforces idempotency, prevents overpayment, and updates order `paymentStatus` atomically.

**Request Body:**
```json
{
  "orderId": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
  "amountPaise": 24000,
  "paymentMethod": "upi",
  "idempotencyKey": "pay_tx_9128391283",
  "transactionReference": "UPI/239102931/OKAXIS",
  "notes": "Paid via QR code"
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "data": {
    "payment": {
      "id": "a17f2231-c0e4-4fa9-8392-f018e382b610",
      "orderId": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
      "amountPaise": 24000,
      "paymentMethod": "upi",
      "status": "completed",
      "idempotencyKey": "pay_tx_9128391283",
      "transactionReference": "UPI/239102931/OKAXIS",
      "createdAt": "2026-11-30T14:55:00.000Z"
    },
    "order": {
      "id": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
      "paymentStatus": "partially_paid"
    },
    "isDuplicate": false
  }
}
```

**Idempotent Retry Response `200 OK`:**
When submitting an identical `idempotencyKey`, the existing payment record is returned with `"isDuplicate": true`.

**Error Response `400 Bad Request` (Overpayment):**
```json
{
  "success": false,
  "error": {
    "message": "Overpayment rejected: payment amount (50000 paise) exceeds remaining balance (24000 paise)",
    "code": "PAYMENT_ERROR"
  }
}
```

### `GET /api/payments`
Retrieves paginated payment ledger records from PostgreSQL joined with order numbers and metadata, accompanied by total settled volume and tender method mix statistics.

**Headers:** `Cookie: kova-demo-token=...` or `Authorization: Bearer <token>`

**Query Parameters:**
- `limit` (optional, integer, default: 50, max: 100)
- `offset` (optional, integer, default: 0)
- `status` (optional, string: `completed` | `pending` | `failed` | `refunded` | `all`)
- `paymentMethod` (optional, string: `cash` | `card` | `upi` | `all`)

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "payments": [
      {
        "id": "e4a77df3-678c-4c7b-b530-84cf909d9412",
        "orderId": "7bf3f345-2d64-44b2-a4e1-eb128147d332",
        "orderNumber": "ORD-20261130-1842",
        "orderType": "dine_in",
        "customerName": "Aditya",
        "orderTotalPaise: 48000,
        "amountPaise": 48000,
        "paymentMethod": "upi",
        "status": "completed",
        "idempotencyKey": "pos-pay-7bf3f345-1764512900",
        "transactionReference": "UPI-829142",
        "createdAt": "2026-11-30T14:55:00.000Z"
      }
    ],
    "pagination": {
      "limit": 50,
      "offset": 0,
      "total": 1174
    },
    "summary": {
      "totalSettledVolumePaise": 32845000,
      "totalTransactionsCount": 1174,
      "methodMix": {
        "upiCount": 798,
        "upiPaise": 22334600,
        "upiSharePct": 68,
        "cardCount": 282,
        "cardPaise": 7882800,
        "cardSharePct": 24,
        "cashCount": 94,
        "cashPaise": 2627600,
        "cashSharePct": 8
      }
    }
  }
}
```

---

## 6. Advanced Sales & Operations Analytics

All analytics endpoints support standard date range query parameters:
- `?days=7` | `?days=30` | `?days=60` | `?days=all` (Default: `days=30`)
- `?from=YYYY-MM-DD&to=YYYY-MM-DD` (Explicit ISO calendar dates)

All monetary calculations use verified completed payments in integer **paise**. Profitability metrics dynamically factor theoretical ingredient costs from recipe mappings.

---

### `GET /api/analytics/overview`
Delivers high-level KPI summary cards for manager dashboards, daily sales breakdowns, and top seller lists.

**Query Parameters:** `?days=30` or `?from=2026-10-01&to=2026-11-30`

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "period": {
      "from": "2026-10-31",
      "to": "2026-11-30"
    },
    "summary": {
      "netSalesPaise": 24890000,
      "completedPaymentCount": 591,
      "totalOrders": 614,
      "paidOrdersCount": 591,
      "cancelledOrdersCount": 23,
      "cancellationRatePct": 3.7,
      "averageOrderValuePaise": 42115,
      "totalIngredientCostPaise": 7367440,
      "estimatedGrossProfitPaise": 17522560,
      "estimatedGrossMarginPct": 70.4,
      "averagePrepTimeMinutes": 5.0
    },
    "salesByDay": [
      {
        "date": "2026-11-30",
        "salesPaise": 820000,
        "paymentCount": 19
      }
    ],
    "bestsellingProducts": [
      {
        "productName": "Cappuccino",
        "totalQuantitySold": 154,
        "totalRevenuePaise": 3696000
      }
    ]
  }
}
```

---

### `GET /api/analytics/trends`
Provides daily time series and weekly comparative aggregation for Recharts line and bar graphs.

**Query Parameters:** `?days=60`

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "period": {
      "from": "2026-10-01",
      "to": "2026-11-30"
    },
    "dailyTrends": [
      {
        "date": "2026-10-01",
        "revenuePaise": 768000,
        "orderCount": 18,
        "aovPaise": 42667
      }
    ],
    "weeklyTrends": [
      {
        "weekNumber": 40,
        "weekStart": "2026-09-28",
        "revenuePaise": 5420000,
        "orderCount": 128
      }
    ]
  }
}
```

---

### `GET /api/analytics/products`
Delivers product-by-product profitability, recipe ingredient costs, gross margin percentages, and category revenue distribution.

**Query Parameters:** `?days=30`

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "totalRevenuePaise": 24890000,
    "productPerformance": [
      {
        "productId": "97e64fe2-efb4-4b47-ba21-17180556da87",
        "productName": "Cappuccino",
        "categoryName": "Espresso & Coffee",
        "unitPricePaise": 24000,
        "unitCostPaise": 5700,
        "quantitySold": 154,
        "revenuePaise": 3696000,
        "totalCostPaise": 877800,
        "grossProfitPaise": 2818200,
        "grossMarginPct": 76.3,
        "revenueSharePct": 14.9
      }
    ],
    "categoryBreakdown": [
      {
        "categoryName": "Espresso & Coffee",
        "revenuePaise": 11520000,
        "quantitySold": 512,
        "sharePct": 46.3
      }
    ]
  }
}
```

---

### `GET /api/analytics/time`
Delivers 24-hour load curves, peak business hours, and weekday performance patterns.

**Query Parameters:** `?days=30`

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "hourlyDistribution": [
      {
        "hour": 8,
        "displayTime": "8:00",
        "orderCount": 68,
        "revenuePaise": 2856000,
        "avgOrderValuePaise": 42000
      }
    ],
    "peakHours": [
      {
        "hour": 15,
        "displayTime": "15:00 - 16:00",
        "revenuePaise": 4210000,
        "orderCount": 98
      }
    ],
    "weekdayPerformance": [
      {
        "dayOfWeek": "Sunday",
        "dayIndex": 0,
        "orderCount": 112,
        "revenuePaise": 4720000,
        "avgOrderValuePaise": 42143
      }
    ]
  }
}
```

---

### `GET /api/analytics/operations`
Delivers operational throughput, order format breakdown (dine-in vs. takeaway), and ingredient stock health.

**Query Parameters:** `?days=30`

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "orderTypes": [
      {
        "orderType": "dine_in",
        "orderCount": 428,
        "revenuePaise": 17920000
      },
      {
        "orderType": "takeaway",
        "orderCount": 163,
        "revenuePaise": 6970000
      }
    ],
    "ingredientHealth": [
      {
        "ingredientId": "3b1cbff2-d6f7-4144-8ea0-3f4066929944",
        "name": "Specialty Espresso Blend Beans",
        "unit": "g",
        "currentStock": 25000,
        "reorderThreshold": 5000,
        "isLowStock": false,
        "consumedQuantity": 16420,
        "costOfGoodsConsumedPaise": 4105000
      }
    ],
    "lowStockCount": 0
  }
}
```
