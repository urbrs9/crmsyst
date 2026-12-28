import type { Customer, PaymentMethod, PaymentPart, Product, ProductVariant, Sale } from '../types/store';
import { findByBarcode, normalizeBarcode } from './barcode';
import { lineDiscount } from './sales';

/* ======================================================================
 * Cart of the sale being entered (kept for the browser session)
 * ==================================================================== */

export interface CartLine {
  productId: string;
  variantId: string;
  quantity: number;
}

/** One payment method for the whole sale, or a combined payment split into parts. */
export type PaymentMode = 'cash' | 'card' | 'qr' | 'combined';

/** A part of a combined payment as typed in the form. */
export interface DraftPart {
  id: string;
  method: PaymentMethod;
  /** Text of the amount input. */
  amount: string;
  /** Certificate number typed for a «Сертифікат» part. */
  certificateNo?: string;
}

export interface CartDraft {
  lines: CartLine[];
  customerId: string;
  payment: PaymentMode;
  parts: DraftPart[];
}

const CART_KEY = 'crm_sale_draft';
let partSeq = 0;
export const newPart = (method: PaymentMethod, amount = ''): DraftPart => ({ id: `p${Date.now().toString(36)}${(partSeq++).toString(36)}`, method, amount });
export const defaultParts = (): DraftPart[] => [newPart('cash'), newPart('card')];
export const emptyCart = (payment: PaymentMode = 'cash'): CartDraft => ({ lines: [], customerId: '', payment, parts: defaultParts() });

export const parseAmount = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/** Payment parts for the sale from the form (single mode → the whole total in one part). */
export function draftPayments(c: Pick<CartDraft, 'payment' | 'parts'>, total: number): PaymentPart[] {
  if (c.payment !== 'combined') return [{ method: c.payment, amount: total }];
  // Parts left empty (e.g. the default «Готівка» / «Картка» rows) are simply not used.
  return c.parts.filter(p => p.method !== 'certificate').map(p => ({ method: p.method, amount: parseAmount(p.amount) || 0 })).filter(p => p.amount > 0);
}

/** Money methods a combined part can use (certificate parts have their own row). */
export const PART_METHODS: PaymentMethod[] = ['cash', 'card', 'qr'];

/** Amount still to distribute among the combined parts, in cents (negative = more than due). */
export function remainingCents(parts: DraftPart[], total: number, amountOf: (p: DraftPart) => number = p => parseAmount(p.amount) || 0) {
  return Math.round(total * 100) - parts.reduce((acc, p) => acc + Math.round((amountOf(p) || 0) * 100), 0);
}

const isMode = (v: unknown): v is PaymentMode => v === 'cash' || v === 'card' || v === 'qr' || v === 'combined';
const isMethod = (v: unknown): v is PaymentMethod => v === 'cash' || v === 'card' || v === 'qr' || v === 'certificate';

/** Session storage: survives switching sections and the lock screen, not closing the browser. */
export function loadCart(): CartDraft {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CART_KEY) ?? 'null') as Partial<CartDraft> | null;
    if (!raw || typeof raw !== 'object') return emptyCart();
    const old = raw as { paymentType?: string };
    const lines = Array.isArray(raw.lines)
      ? raw.lines.filter(l => l && typeof l.productId === 'string' && typeof l.variantId === 'string' && Number(l.quantity) > 0)
      : [];
    return {
      lines: lines.map(l => ({ productId: l.productId, variantId: l.variantId, quantity: Math.floor(Number(l.quantity)) })),
      customerId: typeof raw.customerId === 'string' ? raw.customerId : '',
      // Drafts of an older version kept `paymentType`; its 'mixed' is today's combined payment.
      payment: isMode(raw.payment) ? raw.payment : old.paymentType === 'card' ? 'card' : old.paymentType === 'mixed' ? 'combined' : 'cash',
      parts: Array.isArray(raw.parts) && raw.parts.length
        ? raw.parts.filter(p => p && isMethod(p.method)).map(p => ({ ...newPart(p.method, typeof p.amount === 'string' ? p.amount : ''), ...(typeof p.certificateNo === 'string' ? { certificateNo: p.certificateNo } : {}) }))
        : defaultParts(),
    };
  } catch {
    return emptyCart();
  }
}

export function saveCart(c: CartDraft) {
  try {
    sessionStorage.setItem(CART_KEY, JSON.stringify(c));
  } catch {
    /* storage unavailable — the cart lives in memory only */
  }
}

export interface CartRow {
  line: CartLine;
  product: Product;
  variant: ProductVariant;
  retail: number;
  discount: number;
  unitPrice: number;
  total: number;
  stock: number;
}

/** Cart rows with prices as the sale will record them. Lines whose product/variant was deleted are dropped. */
export function cartRows(lines: CartLine[], products: Product[], customer?: Customer): CartRow[] {
  const rows: CartRow[] = [];
  for (const line of lines) {
    const product = products.find(p => p.id === line.productId);
    const variant = product?.variants.find(v => v.id === line.variantId);
    if (!product || !variant) continue;
    const retail = Math.max(0, Number(product.retailPrice) || 0);
    const discount = lineDiscount(product.discountPercent, customer?.discountPercent);
    const unitPrice = Math.round(retail * (1 - discount / 100) * 100) / 100;
    rows.push({ line, product, variant, retail, discount, unitPrice, total: Math.round(unitPrice * line.quantity * 100) / 100, stock: Math.max(0, variant.quantity) });
  }
  return rows;
}

/** Adds one unit (or `qty`) of a variant, never above what is in stock. Returns the new lines and whether it was capped. */
export function addToCart(lines: CartLine[], product: Product, variant: ProductVariant, qty = 1): { lines: CartLine[]; capped: boolean } {
  const existing = lines.find(l => l.variantId === variant.id);
  const want = (existing?.quantity ?? 0) + qty;
  const capped = want > variant.quantity;
  const quantity = Math.min(want, Math.max(0, variant.quantity));
  if (quantity <= 0) return { lines, capped: true };
  return {
    lines: existing ? lines.map(l => (l.variantId === variant.id ? { ...l, quantity } : l)) : [...lines, { productId: product.id, variantId: variant.id, quantity }],
    capped,
  };
}

/* ======================================================================
 * Product search for the sale form
 * ==================================================================== */

export interface VariantMatch {
  product: Product;
  variant: ProductVariant;
}

/** Variants matching all words of the query (name, SKU, brand, size, colour, barcode). In-stock first. */
export function searchVariants(products: Product[], query: string, limit = 8): VariantMatch[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: VariantMatch[] = [];
  for (const product of products)
    for (const variant of product.variants) {
      const hay = [product.name, product.sku, product.brand, variant.size, variant.color, variant.barcode ?? ''].join(' ').toLowerCase();
      if (words.every(w => hay.includes(w))) out.push({ product, variant });
    }
  return out.sort((a, b) => Number(b.variant.quantity > 0) - Number(a.variant.quantity > 0)).slice(0, limit);
}

/** A full scanned code → exactly that variant (Enter adds it to the cart). */
export const scanBarcode = (products: Product[], raw: string) => (normalizeBarcode(raw).length >= 4 ? findByBarcode(products, raw) : null);

/* ======================================================================
 * Sales history helpers
 * ==================================================================== */

/** Money actually kept from a sale: paid minus refunded units. */
export function saleNetTotal(s: Sale): number {
  let sum = 0;
  for (const it of s.items) {
    const qty = Math.max(0, it.quantity);
    const refunded = s.status === 'refunded' ? qty : s.status === 'partial_refund' ? Math.min(qty, Math.max(0, it.refundedQuantity ?? 0)) : 0;
    sum += it.price * (1 - Math.min(100, Math.max(0, it.discount)) / 100) * (qty - refunded);
  }
  return Math.round(sum * 100) / 100;
}

export const saleUnits = (s: Sale) => s.items.reduce((a, i) => a + i.quantity, 0);

/** "Кеди Canvas (42) ×2, Худі (L)" */
export const saleSummary = (s: Sale) => s.items.map(i => `${i.name}${i.size ? ` (${i.size})` : ''}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(', ');

/* ---------------- <input type="datetime-local"> ↔ timestamp (local time) ---------------- */

export function toLocalInput(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocalInput(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}
