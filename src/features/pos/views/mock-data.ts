export interface ProductCustomization {
  id: string;
  slug: string;
  name: string;
  type: "size" | "addon" | "substitution";
  priceAdjustmentPaise: number;
  isDefault?: boolean;
}

export interface ProductSize {
  id?: string;
  slug?: string;
  label: string;
  priceAdjustmentPaise?: number;
  priceMultiplier?: number;
  isDefault?: boolean;
}

export interface ProductAddon {
  id: string;
  slug?: string;
  name: string;
  type?: "addon" | "substitution";
  pricePaise?: number;
  priceAdjustmentPaise?: number;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  pricePaise: number;
  isAvailable: boolean;
  image: string;
  sizes?: ProductSize[];
  addons?: ProductAddon[];
  customizations?: ProductCustomization[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  products: Product[];
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unitPricePaise: number;
  quantity: number;
  subtotalPaise: number;
  selectedSize?: string;
  customizationsSummary?: string;
  customizations?: Array<{
    id: string;
    name: string;
    type: string;
    priceAdjustmentPaise: number;
  }>;
  notes?: string;
  size?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  orderType: "dine_in" | "takeaway" | "delivery";
  tableNumber?: string;
  customerName?: string;
  status: "pending" | "in_prep" | "ready" | "completed" | "cancelled";
  paymentStatus: "unpaid" | "partially_paid" | "paid" | "refunded";
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  notes?: string;
  prepStartedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  updatedAt?: string;
  createdAt: string;
  items: OrderItem[];
  payments?: Payment[];
}

export interface Payment {
  id: string;
  orderId: string;
  amountPaise: number;
  paymentMethod: "cash" | "card" | "upi";
  status: "completed" | "pending" | "failed";
  idempotencyKey?: string;
  transactionReference?: string;
  createdAt: string;
  notes?: string;
}

export interface Ingredient {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  reorderThreshold: number;
  costPerUnitPaise: number;
  updatedAt: string;
}

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: "cat-espresso",
    name: "Espresso & Coffee",
    slug: "espresso-coffee",
    description: "Artisanal espresso and handcrafted hot coffees",
    displayOrder: 1,
    products: [
      {
        id: "prod-cappuccino",
        categoryId: "cat-espresso",
        name: "Cappuccino",
        slug: "cappuccino",
        description: "Balanced double espresso topped with silky, micro-aerated whole milk foam.",
        pricePaise: 24000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1534778101976-62847782c213?auto=format&fit=crop&w=800&q=80",
        sizes: [
          { label: "Regular · 240 ml", priceMultiplier: 1.0, isDefault: true },
          { label: "Large · 350 ml", priceMultiplier: 1.0 },
        ],
        addons: [
          { id: "add-oat", name: "Barista Oat Milk", pricePaise: 3000 },
          { id: "add-shot", name: "Extra Espresso Shot", pricePaise: 5000 },
          { id: "add-vanilla", name: "Madagascar Vanilla", pricePaise: 3000 },
        ],
      },
      {
        id: "prod-double-espresso",
        categoryId: "cat-espresso",
        name: "Double Espresso",
        slug: "double-espresso",
        description: "Intense double shot of our single-origin house blend with golden crema.",
        pricePaise: 18000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=800&q=80",
        sizes: undefined,
        addons: [
          { id: "add-shot", name: "Extra Espresso Shot", pricePaise: 5000 },
        ],
      },
      {
        id: "prod-flat-white",
        categoryId: "cat-espresso",
        name: "Flat White",
        slug: "flat-white",
        description: "Velvety steamed whole milk poured expertly over double ristretto shots.",
        pricePaise: 25000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1577968897966-3d4325b36b61?auto=format&fit=crop&w=800&q=80",
        sizes: [
          { label: "Regular · 240 ml", priceMultiplier: 1.0, isDefault: true },
          { label: "Large · 350 ml", priceMultiplier: 1.0 },
        ],
        addons: [
          { id: "add-oat", name: "Barista Oat Milk", pricePaise: 3000 },
          { id: "add-shot", name: "Extra Espresso Shot", pricePaise: 5000 },
          { id: "add-vanilla", name: "Madagascar Vanilla", pricePaise: 3000 },
        ],
      },
    ],
  },
  {
    id: "cat-cold",
    name: "Cold & Iced Beverages",
    slug: "cold-iced",
    description: "Slow-steeped cold brews and chilled espresso signatures",
    displayOrder: 2,
    products: [
      {
        id: "prod-vanilla-latte",
        categoryId: "cat-cold",
        name: "Iced Vanilla Bean Latte",
        slug: "iced-vanilla-bean-latte",
        description: "Chilled espresso, whole milk, and real Madagascar bourbon vanilla over artisanal ice.",
        pricePaise: 29000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80",
        sizes: [
          { label: "Regular · 240 ml", priceMultiplier: 1.0, isDefault: true },
          { label: "Large · 350 ml", priceMultiplier: 1.0 },
        ],
        addons: [
          { id: "add-oat", name: "Barista Oat Milk", pricePaise: 3000 },
          { id: "add-shot", name: "Extra Espresso Shot", pricePaise: 5000 },
        ],
      },
      {
        id: "prod-cold-brew",
        categoryId: "cat-cold",
        name: "Single Origin Cold Brew",
        slug: "single-origin-cold-brew",
        description: "Slow-steeped for 18 hours in cold filtered water. Sweet chocolate and apricot finish.",
        pricePaise: 22000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=800&q=80",
        sizes: [
          { label: "Regular · 240 ml", priceMultiplier: 1.0, isDefault: true },
          { label: "Large · 350 ml", priceMultiplier: 1.0 },
        ],
        addons: [
          { id: "add-vanilla", name: "Madagascar Vanilla", pricePaise: 3000 },
        ],
      },
    ],
  },
  {
    id: "cat-teas",
    name: "Artisanal Teas & Matcha",
    slug: "teas",
    description: "Ceremonial grade matcha and single-origin botanical infusions",
    displayOrder: 3,
    products: [
      {
        id: "prod-matcha-latte",
        categoryId: "cat-teas",
        name: "Ceremonial Matcha Latte",
        slug: "ceremonial-matcha-latte",
        description: "First-harvest Uji matcha hand-whisked with steamed barista oat milk.",
        pricePaise: 31000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=800&q=80",
        sizes: [
          { label: "Regular · 240 ml", priceMultiplier: 1.0, isDefault: true },
          { label: "Large · 350 ml", priceMultiplier: 1.0 },
        ],
        addons: [
          { id: "add-vanilla", name: "Madagascar Vanilla", pricePaise: 3000 },
        ],
      },
    ],
  },
  {
    id: "cat-pastries",
    name: "Pastries & Viennoiserie",
    slug: "pastries",
    description: "Freshly baked artisan French viennoiserie made with pure Normandy butter",
    displayOrder: 4,
    products: [
      {
        id: "prod-croissant",
        categoryId: "cat-pastries",
        name: "Artisanal Butter Croissant",
        slug: "artisanal-butter-croissant",
        description: "Flaky, honeycomb interior with golden-brown crisp exterior. Baked every morning.",
        pricePaise: 19000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80",
      },
      {
        id: "prod-pain-au-chocolat",
        categoryId: "cat-pastries",
        name: "Pain au Chocolat",
        slug: "pain-au-chocolat",
        description: "Buttery laminated dough enfolding two rich batons of 64% Valrhona dark chocolate.",
        pricePaise: 23000,
        isAvailable: true,
        image: "https://images.unsplash.com/photo-1608198093002-ad4e005484ec?auto=format&fit=crop&w=800&q=80",
      },
    ],
  },
];

export const INITIAL_ORDERS: Order[] = [
  {
    id: "ord-101",
    orderNumber: "ORD-20261130-101",
    orderType: "dine_in",
    tableNumber: "T-02",
    customerName: "Aarav Sharma",
    status: "in_prep",
    paymentStatus: "paid",
    subtotalPaise: 48000,
    discountPaise: 0,
    taxPaise: 0,
    totalPaise: 48000,
    notes: "Oat milk requested on cappuccino",
    prepStartedAt: "2026-11-30T14:44:00.000Z",
    createdAt: "2026-11-30T14:42:00.000Z",
    items: [
      {
        id: "item-101-1",
        orderId: "ord-101",
        productId: "prod-cappuccino",
        productName: "Cappuccino",
        unitPricePaise: 24000,
        quantity: 2,
        subtotalPaise: 48000,
        notes: "Oat milk sub",
      },
    ],
    payments: [
      {
        id: "pay-101",
        orderId: "ord-101",
        amountPaise: 48000,
        paymentMethod: "upi",
        status: "completed",
        transactionReference: "UPI/89481920/AXIS",
        createdAt: "2026-11-30T14:43:00.000Z",
      },
    ],
  },
  {
    id: "ord-102",
    orderNumber: "ORD-20261130-102",
    orderType: "takeaway",
    customerName: "Priya Nair",
    status: "pending",
    paymentStatus: "paid",
    subtotalPaise: 50000,
    discountPaise: 0,
    taxPaise: 0,
    totalPaise: 50000,
    notes: "Warm croissant please",
    createdAt: "2026-11-30T14:47:00.000Z",
    items: [
      {
        id: "item-102-1",
        orderId: "ord-102",
        productId: "prod-matcha-latte",
        productName: "Ceremonial Matcha Latte",
        unitPricePaise: 31000,
        quantity: 1,
        subtotalPaise: 31000,
      },
      {
        id: "item-102-2",
        orderId: "ord-102",
        productId: "prod-croissant",
        productName: "Artisanal Butter Croissant",
        unitPricePaise: 19000,
        quantity: 1,
        subtotalPaise: 19000,
      },
    ],
    payments: [
      {
        id: "pay-102",
        orderId: "ord-102",
        amountPaise: 50000,
        paymentMethod: "card",
        status: "completed",
        transactionReference: "VISA-9941-APPROVED",
        createdAt: "2026-11-30T14:48:00.000Z",
      },
    ],
  },
  {
    id: "ord-103",
    orderNumber: "ORD-20261130-103",
    orderType: "dine_in",
    tableNumber: "T-05",
    customerName: "Vikram Mehta",
    status: "ready",
    paymentStatus: "paid",
    subtotalPaise: 47000,
    discountPaise: 0,
    taxPaise: 0,
    totalPaise: 47000,
    prepStartedAt: "2026-11-30T14:35:00.000Z",
    completedAt: null,
    createdAt: "2026-11-30T14:32:00.000Z",
    items: [
      {
        id: "item-103-1",
        orderId: "ord-103",
        productId: "prod-flat-white",
        productName: "Flat White",
        unitPricePaise: 25000,
        quantity: 1,
        subtotalPaise: 25000,
      },
      {
        id: "item-103-2",
        orderId: "ord-103",
        productId: "prod-cold-brew",
        productName: "Single Origin Cold Brew",
        unitPricePaise: 22000,
        quantity: 1,
        subtotalPaise: 22000,
      },
    ],
    payments: [
      {
        id: "pay-103",
        orderId: "ord-103",
        amountPaise: 47000,
        paymentMethod: "upi",
        status: "completed",
        transactionReference: "UPI/44129841/HDFC",
        createdAt: "2026-11-30T14:33:00.000Z",
      },
    ],
  },
];

export const INITIAL_INGREDIENTS: Ingredient[] = [
  {
    id: "ing-1",
    name: "Specialty Espresso Blend Beans",
    unit: "g",
    currentStock: 18450,
    reorderThreshold: 5000,
    costPerUnitPaise: 250,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-2",
    name: "Organic Whole Milk",
    unit: "ml",
    currentStock: 42000,
    reorderThreshold: 10000,
    costPerUnitPaise: 8,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-3",
    name: "Barista Oat Milk",
    unit: "ml",
    currentStock: 24500,
    reorderThreshold: 8000,
    costPerUnitPaise: 22,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-4",
    name: "Madagascar Vanilla Syrup",
    unit: "ml",
    currentStock: 3800,
    reorderThreshold: 1000,
    costPerUnitPaise: 80,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-5",
    name: "Ceremonial Uji Matcha Powder",
    unit: "g",
    currentStock: 820,
    reorderThreshold: 300,
    costPerUnitPaise: 950,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-6",
    name: "French Butter Croissant Dough",
    unit: "unit",
    currentStock: 48,
    reorderThreshold: 30,
    costPerUnitPaise: 4500,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
  {
    id: "ing-7",
    name: "Valrhona Dark Chocolate Batons",
    unit: "g",
    currentStock: 3400,
    reorderThreshold: 1000,
    costPerUnitPaise: 380,
    updatedAt: "2026-11-30T14:00:00.000Z",
  },
];
