import type { AppData, Sale } from '../types/store';
import { METHOD_SHORT, paymentSplit, refundAllocation, salePayments } from './payments';
import { certLabel } from './certificates';
import { formatCurrency } from './utils';

/* ======================================================================
 * Товарний чек (not a fiscal document): content for a sale or a refund.
 * ==================================================================== */

export type ReceiptFormat = 'a4' | '80mm';
export const RECEIPT_FORMAT_LABEL: Record<ReceiptFormat, string> = { a4: 'A4', '80mm': 'Чекова стрічка 80 мм' };

export type ReceiptKind = 'sale' | 'refund';

export interface ReceiptLine {
  name: string;
  size: string;
  color: string;
  quantity: number;
  /** Unit price before discount. */
  price: number;
  /** price × quantity (before discount). */
  sum: number;
  discount: number;
}

export interface ReceiptDoc {
  kind: ReceiptKind;
  title: string;
  store: { name: string; address: string; city: string };
  orderNumber: string;
  /** Sale time, or refund time for a refund. */
  at: number;
  /** For refunds: when the goods were bought. */
  soldAt?: number;
  lines: ReceiptLine[];
  subtotal: number;
  discount: number;
  /** «Разом до сплати» (sale) or «Сума повернення» (refund). */
  total: number;
  /** Payment (sale) or how the money went back (refund); null = old mixed sale without a split. */
  payments: { label: string; amount: number | null }[];
  certificates: { label: string; nominal: number; applied: number; note?: string }[];
  seller: string;
  customer?: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildReceipt(data: AppData, sale: Sale, kind: ReceiptKind): ReceiptDoc {
  const refunded = (it: Sale['items'][number]) =>
    sale.status === 'refunded' ? it.quantity : sale.status === 'partial_refund' ? Math.min(it.quantity, Math.max(0, it.refundedQuantity ?? 0)) : 0;
  const lines: ReceiptLine[] = sale.items
    .map(it => {
      const quantity = kind === 'refund' ? refunded(it) : it.quantity;
      const sum = r2(it.price * quantity);
      return { name: it.name, size: it.size, color: it.color, quantity, price: it.price, sum, discount: r2(sum * (it.discount / 100)) };
    })
    .filter(l => l.quantity > 0);
  const subtotal = r2(lines.reduce((a, l) => a + l.sum, 0));
  const discount = r2(lines.reduce((a, l) => a + l.discount, 0));
  const total = kind === 'sale' ? sale.totalAmount : r2(subtotal - discount);

  const parts = salePayments(sale);
  const certById = new Map(data.certificates.map(c => [c.id, c]));
  const certificates: ReceiptDoc['certificates'] = [];
  let payments: ReceiptDoc['payments'];

  if (!parts) {
    payments = [{ label: 'Змішана', amount: null }];
  } else if (kind === 'sale') {
    payments = paymentSplit(parts.filter(p => p.method !== 'certificate')).map(p => ({ label: METHOD_SHORT[p.method], amount: p.amount }));
    for (const p of parts.filter(x => x.method === 'certificate')) {
      const c = p.certificateId ? certById.get(p.certificateId) : undefined;
      const nominal = c?.nominal ?? p.amount;
      certificates.push({
        label: c ? `Сертифікат ${certLabel(c)}` : 'Сертифікат',
        nominal,
        applied: p.amount,
        note: nominal > p.amount ? `залишок ${formatCurrency(r2(nominal - p.amount))} не повертається` : undefined,
      });
    }
  } else {
    const full = sale.status === 'refunded';
    const certParts = parts.filter(p => p.method === 'certificate');
    const certBack = full ? certParts.reduce((a, p) => a + p.amount, 0) : 0;
    payments = refundAllocation(parts, Math.max(0, total - certBack), false).map(p => ({ label: METHOD_SHORT[p.method], amount: p.amount }));
    if (full)
      for (const p of certParts) {
        const c = p.certificateId ? certById.get(p.certificateId) : undefined;
        certificates.push({ label: c ? `Сертифікат ${certLabel(c)}` : 'Сертифікат', nominal: c?.nominal ?? p.amount, applied: p.amount, note: 'знову активний' });
      }
  }

  const seller = data.user && (!sale.userId || sale.userId === data.user.id) ? data.user.name : '—';
  const customer = sale.customerId ? data.customers.find(c => c.id === sale.customerId)?.name : undefined;
  return {
    kind,
    title: kind === 'sale' ? 'Товарний чек' : 'Повернення товару',
    store: { name: data.store?.name ?? '', address: data.store?.address ?? '', city: data.store?.city ?? '' },
    orderNumber: sale.orderNumber,
    at: kind === 'sale' ? sale.timestamp : sale.refundedAt ?? sale.timestamp,
    soldAt: kind === 'refund' ? sale.timestamp : undefined,
    lines,
    subtotal,
    discount,
    total,
    payments,
    certificates,
    seller,
    customer,
  };
}
