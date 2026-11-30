# Frontend Collaboration & Handoff Guide

Welcome to the KOVA frontend development workflow. This document outlines project architecture, directory ownership, branch conventions, and guidelines for developing user interfaces in parallel with backend development.

---

## 1. Project Purpose & Approved Features

KOVA is a premium café operations and sales intelligence web application designed to streamline in-store operations and deliver verified business intelligence.

The project encompasses four approved core modules:
1. **Point of Sale & Order Management:** Order entry, table/customer assignment, real-time ticket dispatch, and status lifecycle.
2. **Transactions & Financial Records:** Multi-method payment collection, segregated payment records, historical price preservation, and refunds.
3. **Recipe-Aware Inventory Management:** Recipe-ingredient mapping, preparation-triggered stock deductions, immutable stock movement ledger.
4. **Sales & Operational Analytics:** Real-time business metrics, revenue and product velocity reporting derived strictly from database queries.

---

## 2. The Three Interfaces

All three interfaces belong to the same full-stack Next.js application:

- **Cashier / POS Interface (`src/app/(workspace)/pos` or similar):**
  - High-velocity order creation, category/item browsing, seat/table assignment, rapid billing, and split/tender handling.
- **Kitchen Display System (KDS) (`src/app/(workspace)/kitchen` or similar):**
  - Live kitchen tickets, ticket elapsed timers, prep status updates (pending -> preparing -> ready -> served), and triggering ingredient depletion upon prep initiation.
- **Manager Dashboard (`src/app/(workspace)/dashboard` or similar):**
  - Operational analytics, revenue cards, sales trends, inventory monitoring, low-stock alerts, and recipe configurations.

---

## 3. Directory Ownership & Boundaries

To ensure clean parallel development without merge conflicts, directory boundaries are strictly defined:

### Frontend Ownership (Safe to edit freely on `frontend` branch)
- `src/app/(auth)/` — Authentication pages (login, password reset).
- `src/app/(workspace)/` — Route groups and page layouts for POS, Kitchen, and Dashboard.
- `src/components/` — Shared UI component library (shadcn/ui primitives, buttons, dialogs, dropdowns).
- `src/features/*/components/` — Domain-specific UI components (e.g. `src/features/pos/components/`).
- `src/features/*/hooks/` — Client-side UI hooks, form state hooks, and client filters.
- `src/features/*/views/` — Main screen views composing components and layout.

### Backend Ownership (Do NOT modify without backend coordination)
- `src/app/api/` — Route handlers and API endpoints.
- `src/server/` — Server-only database clients, Supabase admin, authentication guards.
- `src/features/*/server/` — Server actions and backend route controllers.
- `src/features/*/services/` — Business logic services (order lifecycle, inventory calculations, payment reconciliation).
- `drizzle/` — Drizzle ORM schema, migrations, and seeds.
- `scripts/` — Administrative, migration, and data scripts.
- `tests/` — Backend integration and unit tests.

### Shared Ownership (Requires explicit coordination)
- `src/types/` & `src/features/*/types/` — Shared TypeScript data models, API contract types, and DTOs.
- `src/lib/` — Shared cross-cutting utility functions (e.g. currency formatting `formatPaiseToInr`, cn helper).
- `src/app/layout.tsx` & `src/app/globals.css` — Global styling and root providers.
- `docs/` — Architectural and API documentation.
- `package.json` & `package-lock.json` — Dependency management.
- Next.js and TypeScript configurations (`tsconfig.json`, `next.config.ts`, `eslint.config.mjs`).

---

## 4. Git Branch Conventions

- `main`: Protected stable integration branch. No direct commits.
- `frontend`: Active development branch for all UI, layout, styling, and client component tasks.
- `backend`: Active development branch for all schemas, migrations, APIs, and business services.

When implementing frontend features:
1. Ensure your local branch is `frontend`.
2. Keep your changes isolated to frontend-owned directories.
3. Coordinate any updates to shared types or dependencies before merging into `main`.

---

## 5. Local Setup & Running the Application

### Prerequisites
- Node.js `v20+` (v26 supported)
- npm `v10+`

### Installation & Run
```bash
# Clone and checkout frontend branch
git checkout frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the development server.

---

## 6. Developing with Mock Data

While the backend database schemas and API endpoints are being implemented:
- Create strongly-typed mock fixtures inside `src/features/*/views/` or local mock files (e.g. `mock-menu.ts`, `mock-tickets.ts`).
- Reference shared interfaces defined in `docs/api-contracts.md` and `src/features/*/types/`.
- Ensure all monetary amounts in mock data represent integer **paise** (`100 paise = 1 INR`), matching the backend standard.
- Use React state or client hooks to simulate status transitions (e.g., ticket moving from `pending` to `in_preparation`).
- Once backend endpoints are live, mock providers can be cleanly replaced with server actions or client fetchers without refactoring UI components.

---

## 7. Visual Direction & Design Standards

- **Aesthetic:** Premium, warm, café-inspired aesthetic. Think artisanal espresso, subtle earth tones, warm neutrals, deep slate/espresso accents, and refined typography.
- **Component Primitives:** Use shadcn/ui patterns with Tailwind CSS v4 styling.
- **Responsiveness & Ergonomics:**
  - **POS:** Optimized for touch interfaces and fast mouse interactions; high-contrast item cards and quick-tap numerical inputs.
  - **Kitchen:** Large, high-visibility ticket headers, glanceable status color coding, legible from a distance.
  - **Dashboard:** Clean metric cards, refined Recharts data visualizations, concise tabular layouts.
- **Performance:** Maintain low bundle sizes, utilize Next.js server components where appropriate, and ensure zero layout shifts (CLS).
