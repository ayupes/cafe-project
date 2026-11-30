# KOVA Architecture & System Overview

KOVA is a premium café operations and sales intelligence web application built as a single, modular full-stack application.

---

## 1. Approved Modules

The system consists of four primary business domains:

1. **Point of Sale (POS) & Order Management**
   - Streamlined order capture, modification, and status workflow (e.g., pending, in preparation, ready, completed, cancelled).
   - Dynamic table and customer association.
   - Real-time kitchen dispatch and order routing.

2. **Transactions & Financial Records**
   - Payment processing across multiple payment methods (cash, card, UPI).
   - Strict segregation of payment ledger records from order lifecycle records.
   - Historical pricing preservation (snapshot order item prices preserved immutably).
   - Comprehensive refund and reconciliation handling.

3. **Recipe-Aware Inventory Management**
   - Direct mapping between menu items and raw ingredient recipes.
   - Automated inventory depletion triggered when order preparation begins in the kitchen.
   - Immutable stock movement ledger for audits and tracking.
   - Strict policy against automatic restocking of wasted/consumed ingredients on cancellations or refunds.

4. **Sales & Operational Analytics**
   - Verified real-time operational and business reporting.
   - Product sales velocity, revenue trends, and category performance.
   - Analytics computations derived purely from verified database records.

---

## 2. User Interfaces

KOVA provides three specialized, role-tailored user interfaces within the unified Next.js application:

- **Cashier / POS Interface:** Optimized for rapid in-person order entry, table selection, billing, and payment collection.
- **Kitchen Interface (Kitchen Display System):** Live display of active tickets with preparation status transitions and ingredient consumption triggers.
- **Manager Dashboard:** Comprehensive managerial view for real-time sales reporting, revenue analysis, inventory levels, recipe management, and operational audits.

All interfaces share the same underlying Next.js API routes / Server Actions, business logic, and database.

---

## 3. Technology Stack

- **Framework:** Next.js (App Router, React, TypeScript)
- **Styling & Components:** Tailwind CSS, shadcn/ui, Recharts (analytics charts), Motion (transitions)
- **Database & Backend Services:** PostgreSQL hosted via Supabase
- **ORM & Migrations:** Drizzle ORM
- **Authentication & Realtime:** Supabase Auth (role-based access control), Supabase Realtime (live order and ticket updates)
- **Deployment Platform:** Vercel

---

## 4. Frontend & Backend Responsibilities

The codebase enforces strict decoupling between presentation components and domain business logic:

### Backend Responsibilities
- Database schema definitions, Drizzle ORM models, relations, and migrations.
- Server-side authentication, role authorization, and session verification.
- REST API route handlers and server actions with strict input validation (e.g., Zod).
- Order lifecycle business logic, state machines, and status transitions.
- Idempotent payment processing, ledger entries, and refund management.
- Inventory depletion triggers, stock movement ledgering, and recipe calculation.
- Aggregation queries and verified financial/sales analytics calculations.

### Frontend Responsibilities
- Visual design, typography, spacing tokens, and color system.
- Component layouts, responsiveness, and view hierarchy.
- POS cashier interface UI and interactions.
- Kitchen display interface UI and ticket animations.
- Manager dashboard visualizations, metrics cards, and Recharts graphs.
- Client-side UX feedback, notifications, and form validation states.

---

## 5. Shared PostgreSQL Database

All application interfaces and business modules operate against a single, shared PostgreSQL database instance hosted on Supabase:
- **Relational Integrity:** Foreign keys enforce consistency between orders, order items, menu items, recipes, ingredients, and transactions.
- **Atomicity & Transactions:** Multi-step operations (e.g., placing an order and generating tickets, or recording payments and updating ledger states) execute within database transactions.
- **Data Precision:** All financial figures are stored as integer **paise** (1 INR = 100 paise) to eliminate floating-point rounding errors.
- **Real-Time Subscription:** PostgreSQL change events are selectively broadcast via Supabase Realtime to keep cashier and kitchen displays in continuous synchronization.
