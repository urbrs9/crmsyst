import type { AppData, PaymentPart, Sale, SaleItem } from '../types/store';
import { normalizePayments, paymentTypeOf, validatePayments } from './payments';
import { checkCertificateParts, markCertificatesUsed, reactivateCertificates } from './certificates';
import { generateId } from './utils';

export interface NewSaleLine {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface RefundLine {
  variantId: string;
  quantity: number;
}

export type SaleResult = { ok: true; sale: Sale; data: AppData } | { ok: false; error: string };
export type RefundResult = { ok: true; sale: Sale; data: AppData } | { ok: false; error: string };

/**
 * Pure: records a sale on top of `data`. Snapshots the current retail price, discount and cost
 * into the sale (so later price changes don't rewrite history) and decrements variant stock.
 */
/** The product's discount or the customer's personal discount — whichever is bigger (they don't add up). */
export function lineDiscount(productDiscount: number, customerDiscount = 0): number {
  const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);
  return Math.max(clamp(productDiscount), clamp(customerDiscount));
}

export interface SaleOptions {
  /** Keep the id/number decided by a dry run (StoreContext validates first, then commits). */
  id?: string;
  orderNumber?: string;
}

export function applySale(data: AppData, lines: NewSaleLine[], payments: PaymentPart[], now: number, customerId?: string, opts: SaleOptions = {}): SaleResult {
  const customer = customerId ? data.customers.find(c => c.id === customerId) : undefined;
  if (customerId && !customer) return { ok: false, error: 'Клієнта не знайдено' };
  const merged = new Map<string, NewSaleLine>();
  for (const l of lines) {
    const q = Math.floor(Number(l.quantity));
    if (!Number.isFinite(q) || q <= 0) continue;
    const prev = merged.get(l.variantId);
    merged.set(l.variantId, { ...l, quantity: (prev?.quantity ?? 0) + q });
  }
  if (merged.size === 0) return { ok: false, error: 'Чек порожній' };

  const items: SaleItem[] = [];
  for (const l of merged.values()) {
    const product = data.products.find(p => p.id === l.productId);
    const variant = product?.variants.find(v => v.id === l.variantId);
    if (!product || !variant) return { ok: false, error: 'Товар або варіант не знайдено на складі' };
    if (variant.quantity < l.quantity) {
      const what = `${product.name} (${variant.size}${variant.color ? ', ' + variant.color : ''})`;
      return { ok: false, error: `Недостатньо на складі: ${what} — є ${variant.quantity} шт.` };
    }
    items.push({
      productId: product.id, variantId: variant.id, name: product.name, size: variant.size, color: variant.color,
      quantity: l.quantity, price: product.retailPrice, discount: lineDiscount(product.discountPercent, customer?.discountPercent), costPrice: product.costPrice,
    });
  }

  const maxNo = data.sales.reduce((m, s) => Math.max(m, Number(String(s.orderNumber).replace(/\D/g, '')) || 0), 1000);
  const totalAmount = Math.round(items.reduce((a, i) => a + i.price * (1 - i.discount / 100) * i.quantity, 0) * 100) / 100;
  const parts = normalizePayments(payments) ?? [];
  const payError = validatePayments(parts, totalAmount) ?? checkCertificateParts(data.certificates, parts);
  if (payError) return { ok: false, error: payError };
  const sale: Sale = {
    id: opts.id ?? generateId(),
    items,
    totalAmount,
    paymentType: paymentTypeOf(parts),
    payments: parts,
    userId: data.currentUser?.id,
    customerId,
    timestamp: now,
    status: 'completed',
    orderNumber: opts.orderNumber ?? `#${maxNo + 1}`,
  };
  const take = new Map(items.map(i => [i.variantId, i.quantity]));
  return {
    ok: true,
    sale,
    data: {
      ...data,
      sales: [...data.sales, sale],
      certificates: markCertificatesUsed(data.certificates, sale),
      products: data.products.map(p =>
        p.variants.some(v => take.has(v.id))
          ? { ...p, variants: p.variants.map(v => (take.has(v.id) ? { ...v, quantity: Math.max(0, v.quantity - take.get(v.id)!) } : v)) }
          : p
      ),
    },
  };
}

/** Pure: refunds a sale fully (no `lines`) or partially; returned units go back to stock (if the variant still exists). */
export function applyRefund(data: AppData, saleId: string, lines: RefundLine[] | undefined, now: number): RefundResult {
  const sale = data.sales.find(s => s.id === saleId);
  if (!sale) return { ok: false, error: 'Чек не знайдено' };
  if (sale.status === 'refunded') return { ok: false, error: 'Чек уже повністю повернено' };

  const back = new Map<string, number>();
  const items = sale.items.map(it => {
    const already = sale.status === 'partial_refund' ? Math.max(0, it.refundedQuantity ?? 0) : 0;
    const left = it.quantity - already;
    const want = lines ? Math.floor(lines.find(l => l.variantId === it.variantId)?.quantity ?? 0) : left;
    const qty = Math.min(left, Math.max(0, want));
    if (qty > 0) back.set(it.variantId, qty);
    return { ...it, refundedQuantity: already + qty };
  });
  if (back.size === 0) return { ok: false, error: 'Немає позицій для повернення' };
  const fully = items.every(it => (it.refundedQuantity ?? 0) >= it.quantity);
  // Note: a second partial refund moves `refundedAt` — earlier refunded units are then booked on the new date.
  const updated: Sale = { ...sale, items, status: fully ? 'refunded' : 'partial_refund', refundedAt: now };

  return {
    ok: true,
    sale: updated,
    data: {
      ...data,
      sales: data.sales.map(s => (s.id === saleId ? updated : s)),
      // A full refund gives the certificates back; after a partial one they stay used.
      certificates: fully ? reactivateCertificates(data.certificates, saleId) : data.certificates,
      products: data.products.map(p =>
        p.variants.some(v => back.has(v.id))
          ? { ...p, variants: p.variants.map(v => (back.has(v.id) ? { ...v, quantity: v.quantity + back.get(v.id)! } : v)) }
          : p
      ),
    },
  };
}
