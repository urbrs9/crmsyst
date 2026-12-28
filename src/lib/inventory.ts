import type { Category, Product, ProductVariant } from '../types/store';
import { generateId } from './utils';

export const MAX_PHOTOS = 5;
export const LOW_STOCK_THRESHOLD = 5;
export const LOW_MARGIN_THRESHOLD = 20; // %

export const CATEGORIES: Category[] = ['Одяг', 'Взуття', 'Аксесуари'];

export const SIZE_PRESETS: Record<Category, string[]> = {
  'Одяг': ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  'Взуття': ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
  'Аксесуари': ['One size'],
};

/* ---------- Subcategories ---------- */

/**
 * Kinds of items per category. A category with a non-empty list requires a subcategory on new and edited
 * products. To add subcategories for footwear or accessories later, just fill their lists.
 */
export const SUBCATEGORIES: Record<Category, string[]> = {
  'Одяг': ['Піджаки', 'Штани', 'Спідниці', 'Шорти', 'Джинси', 'Топи', 'Сукні', 'Верхній одяг', 'Светри', 'Сорочки', 'Футболки'],
  'Взуття': [],
  'Аксесуари': [],
};

/** Shown for products of a category with subcategories that don't have one yet (saved before they existed). */
export const NO_SUBCATEGORY = 'Без підкатегорії';

export const hasSubcategories = (c: Category) => SUBCATEGORIES[c].length > 0;

/** The product's subcategory, or null when it has none or it isn't in the list. */
export const validSubcategory = (p: Pick<Product, 'category' | 'subcategory'>) =>
  p.subcategory && SUBCATEGORIES[p.category]?.includes(p.subcategory) ? p.subcategory : null;

/** A clothing item saved before subcategories existed: highlighted on the stock page until it gets one. */
export const needsSubcategory = (p: Pick<Product, 'category' | 'subcategory'>) => hasSubcategories(p.category) && !validSubcategory(p);

/** Label for tables and reports: the subcategory, «Без підкатегорії», or '' for categories without subcategories. */
export const subcategoryLabel = (p: Pick<Product, 'category' | 'subcategory'>) =>
  validSubcategory(p) ?? (hasSubcategories(p.category) ? NO_SUBCATEGORY : '');

/**
 * One select for category + subcategory:
 * 'all' · 'cat:<Категорія>' · 'sub:<Категорія>/<Підкатегорія>' · 'needs-sub' (products missing a subcategory).
 */
export type CategoryFilter = string;
export const NEEDS_SUB_FILTER = 'needs-sub';

export function matchesCategoryFilter(p: Pick<Product, 'category' | 'subcategory'>, f: CategoryFilter): boolean {
  if (!f || f === 'all') return true;
  if (f === NEEDS_SUB_FILTER) return needsSubcategory(p);
  if (f.startsWith('cat:')) return p.category === f.slice(4);
  if (f.startsWith('sub:')) {
    const [cat, sub] = f.slice(4).split('/');
    return p.category === cat && validSubcategory(p) === sub;
  }
  return true;
}

/* ---------- Stock ---------- */

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  in_stock: 'В наявності',
  low_stock: 'Закінчується',
  out_of_stock: 'Немає в наявності',
};

export const STOCK_STATUS_CLASS: Record<StockStatus, string> = {
  in_stock: 'bg-status-olive/25 text-green-800',
  low_stock: 'bg-orange-100 text-orange-700',
  out_of_stock: 'bg-red-100 text-red-600',
};

export function getTotalStock(variants: ProductVariant[]): number {
  return variants.reduce((sum, v) => sum + (Number.isFinite(v.quantity) ? Math.max(0, v.quantity) : 0), 0);
}

export function getStockStatus(variants: ProductVariant[]): StockStatus {
  const total = getTotalStock(variants);
  if (total <= 0) return 'out_of_stock';
  if (total <= LOW_STOCK_THRESHOLD) return 'low_stock';
  return 'in_stock';
}

export function createVariant(partial: Partial<ProductVariant> = {}): ProductVariant {
  return { id: generateId(), size: '', color: '', quantity: 0, ...partial };
}

/** Normalised key used to detect duplicate size+color combinations. */
export function variantKey(v: Pick<ProductVariant, 'size' | 'color'>): string {
  return `${v.size.trim().toLowerCase()}|${v.color.trim().toLowerCase()}`;
}

/* ---------- Pricing ---------- */

export type MarginLevel = 'negative' | 'low' | 'ok';

export interface PricingResult {
  finalPrice: number;
  discountAmount: number;
  profit: number;
  marginPercent: number;
  markupPercent: number;
  level: MarginLevel;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Parses a user-typed number ("12,5" or "12.5"); empty/invalid → 0. */
export function parsePrice(s: string): number {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export function clampDiscount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function calcPricing(costPrice: number, retailPrice: number, discountPercent: number): PricingResult {
  const cost = Math.max(0, Number(costPrice) || 0);
  const retail = Math.max(0, Number(retailPrice) || 0);
  const discount = clampDiscount(Number(discountPercent) || 0);

  const finalPrice = round2(retail * (1 - discount / 100));
  const profit = round2(finalPrice - cost);
  const marginPercent = finalPrice > 0 ? (profit / finalPrice) * 100 : cost > 0 ? -100 : 0;
  const markupPercent = cost > 0 ? (profit / cost) * 100 : 0;

  let level: MarginLevel = 'ok';
  if (profit < 0 || (finalPrice === 0 && cost > 0)) level = 'negative';
  else if (marginPercent < LOW_MARGIN_THRESHOLD) level = 'low';

  return { finalPrice, discountAmount: round2(retail - finalPrice), profit, marginPercent, markupPercent, level };
}

export function productPricing(p: Product): PricingResult {
  return calcPricing(p.costPrice, p.retailPrice, p.discountPercent);
}

export const MARGIN_TEXT_CLASS: Record<MarginLevel, string> = {
  negative: 'text-red-600',
  low: 'text-orange-600',
  ok: 'text-green-700',
};

export const MARGIN_BADGE_CLASS: Record<MarginLevel, string> = {
  negative: 'bg-red-100 text-red-600',
  low: 'bg-orange-100 text-orange-700',
  ok: 'bg-status-olive/25 text-green-800',
};

/** Filters other pages can pre-apply when navigating to the inventory (e.g. from the dashboard). */
export interface InventoryPreset {
  search?: string;
  category?: CategoryFilter;
  stock?: StockStatus;
  margin?: 'problem' | MarginLevel;
}

/* ---------- Persistence helpers ---------- */

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Repairs products loaded from localStorage (older shapes, missing fields, bad numbers). */
export function normalizeProduct(raw: unknown): Product | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<Product>;
  if (!p.name && !p.sku) return null;

  const category: Category = CATEGORIES.includes(p.category as Category) ? (p.category as Category) : 'Одяг';
  const variants = Array.isArray(p.variants)
    ? p.variants
        .filter(v => v && typeof v === 'object')
        .map(v => ({
          id: typeof v.id === 'string' && v.id ? v.id : generateId(),
          size: String(v.size ?? ''),
          color: String(v.color ?? ''),
          quantity: Math.max(0, Math.floor(num(v.quantity))),
          ...(typeof v.barcode === 'string' && v.barcode.trim() ? { barcode: v.barcode.replace(/\s+/g, '') } : {}),
        }))
    : [];

  return {
    id: typeof p.id === 'string' && p.id ? p.id : generateId(),
    sku: String(p.sku ?? ''),
    name: String(p.name ?? ''),
    category,
    // Unknown values are dropped; clothing without one shows as «Без підкатегорії».
    ...(validSubcategory({ category, subcategory: p.subcategory }) ? { subcategory: p.subcategory } : {}),
    brand: String(p.brand ?? ''),
    costPrice: Math.max(0, num(p.costPrice)),
    retailPrice: Math.max(0, num(p.retailPrice)),
    discountPercent: clampDiscount(num(p.discountPercent)),
    photos: Array.isArray(p.photos) ? p.photos.filter(x => typeof x === 'string' && x).slice(0, MAX_PHOTOS) : [],
    variants,
    createdAt: num(p.createdAt, Date.now()),
  };
}
