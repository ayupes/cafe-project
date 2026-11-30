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
  - `404 Not Found`: Target resource was not found.
  - `409 Conflict`: Insufficient stock or conflict.
  - `500 Internal Server Error`: Unhandled server exception.

---

## 2. Menu & Products API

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

---

## 6. Sales Overview Analytics

### `GET /api/analytics/overview`
Delivers real-time business performance metrics derived purely from verified completed payments in PostgreSQL.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "summary": {
      "netSalesPaise": 240000,
      "completedPaymentCount": 8,
      "totalOrders": 8,
      "paidOrdersCount": 7,
      "averageOrderValuePaise": 34286
    },
    "salesByDay": [
      {
        "date": "2026-11-30",
        "salesPaise": 240000,
        "paymentCount": 8
      }
    ],
    "bestsellingProducts": [
      {
        "productName": "Cappuccino",
        "totalQuantitySold": 12,
        "totalRevenuePaise": 288000
      },
      {
        "productName": "Ceremonial Matcha Latte",
        "totalQuantitySold": 5,
        "totalRevenuePaise": 155000
      }
    ]
  }
}
```
