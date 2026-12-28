import type { PaymentMethod, PaymentPart, PaymentType, Sale } from '../types/store';

/* ======================================================================
 * Payments
 *
 * A sale stores `payments`: the parts it was paid with ({ method, amount }).
 * Sales saved before this existed have only `paymentType`: a single method
 * means the whole amount was paid that way; old 'mixed' sales have no split
 * and are shown as «Змішана» without amounts.
 * ==================================================================== */

export const METHODS: PaymentMethod[] = ['cash', 'card', 'qr', 'certificate'];

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Готівка',
  card: 'Картка',
  qr: 'Переказ за QR-кодом',
  certificate: 'Сертифікат',
};

/** Short names for tables and chips. */
export const METHOD_SHORT: Record<PaymentMethod, string> = {
  cash: 'Готівка',
  card: 'Картка',
  qr: 'QR-переказ',
  certificate: 'Сертифікат',
};

export const toCents = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100);
export const fromCents = (c: number) => c / 100;
const round2 = (n: number) => fromCents(toCents(n));

const isMethod = (v: unknown): v is PaymentMethod => typeof v === 'string' && (METHODS as string[]).includes(v);

/** Repairs `payments` loaded from storage: drops broken parts; returns undefined when nothing usable is left. */
export function normalizePayments(raw: unknown): PaymentPart[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parts = raw
    .filter((p): p is PaymentPart => !!p && typeof p === 'object' && isMethod((p as PaymentPart).method) && Number.isFinite(Number((p as PaymentPart).amount)))
    .map(p => ({
      method: p.method,
      amount: Math.max(0, round2(Number(p.amount))),
      ...(p.method === 'certificate' && typeof p.certificateId === 'string' && p.certificateId ? { certificateId: p.certificateId } : {}),
    }))
    .filter(p => p.amount > 0 || p.method === 'certificate');
  return parts.length ? parts : undefined;
}

/** The sale's single type for filters and old code: the one method used, or 'mixed'. */
export function paymentTypeOf(parts: PaymentPart[]): PaymentType {
  const methods = new Set(parts.map(p => p.method));
  return methods.size === 1 ? [...methods][0] : 'mixed';
}

/**
 * The parts a sale was paid with. Old single-method sales → one part for the whole amount;
 * old 'mixed' sales without a split → null (amounts unknown).
 */
export function salePayments(s: Pick<Sale, 'payments' | 'paymentType' | 'totalAmount'>): PaymentPart[] | null {
  if (s.payments?.length) return s.payments;
  if (s.paymentType === 'mixed') return null;
  return [{ method: s.paymentType, amount: s.totalAmount }];
}

/** «Готівка», «Комбінована» (with a known split), «Змішана» (old sale without amounts). */
export function salePaymentLabel(s: Pick<Sale, 'payments' | 'paymentType' | 'totalAmount'>): string {
  const parts = salePayments(s);
  if (!parts) return 'Змішана';
  const methods = new Set(parts.map(p => p.method));
  return methods.size === 1 ? METHOD_SHORT[parts[0].method] : 'Комбінована';
}

/** "Готівка 500 ₴ · Картка 700 ₴" — the split, merged by method. */
export function paymentSplit(parts: PaymentPart[]): { method: PaymentMethod; amount: number }[] {
  const by = new Map<PaymentMethod, number>();
  for (const p of parts) by.set(p.method, (by.get(p.method) ?? 0) + p.amount);
  return METHODS.filter(m => by.has(m)).map(m => ({ method: m, amount: round2(by.get(m)!) }));
}

/**
 * Checks the parts against the amount due. Returns an error text or null.
 * The sale is recorded only when the parts add up exactly to the total.
 */
export function validatePayments(parts: PaymentPart[], total: number): string | null {
  if (!parts.length) return 'Оберіть спосіб оплати';
  if (parts.some(p => !isMethod(p.method))) return 'Невідомий спосіб оплати';
  if (parts.some(p => !Number.isFinite(p.amount) || p.amount < 0)) return 'Суми оплати мають бути додатними';
  if (parts.some(p => p.amount === 0 && p.method !== 'certificate')) return 'Вкажіть суму для кожної частини оплати або приберіть порожню';
  const diff = toCents(total) - parts.reduce((a, p) => a + toCents(p.amount), 0);
  if (diff > 0) return `Не вистачає ${fromCents(diff).toFixed(2)} — розподіліть усю суму до сплати`;
  if (diff < 0) return `Сума частин більша за суму до сплати на ${fromCents(-diff).toFixed(2)}`;
  return null;
}

/** Share of the sale paid with methods that carry an acquiring commission (card, QR). */
export function commissionableShare(s: Pick<Sale, 'payments' | 'paymentType' | 'totalAmount'>): number {
  const parts = salePayments(s);
  if (!parts) return 1; // old 'mixed': treated as non-cash, as before
  const total = parts.reduce((a, p) => a + p.amount, 0);
  if (total <= 0) return 0;
  const paid = parts.filter(p => p.method === 'card' || p.method === 'qr').reduce((a, p) => a + p.amount, 0);
  return Math.min(1, paid / total);
}

/**
 * How refunded money goes back. A full refund returns every part as it was paid (a certificate becomes
 * active again). A partial refund comes from the money parts (cash, card, QR) in proportion; whatever exceeds
 * them — only possible when most of the sale was paid by certificate — is paid out in cash, and the certificate
 * stays used.
 */
export function refundAllocation(parts: PaymentPart[], refund: number, full: boolean): { method: PaymentMethod; amount: number }[] {
  const refundC = Math.max(0, toCents(refund));
  if (refundC === 0) return [];
  if (full) return paymentSplit(parts);
  const money = paymentSplit(parts.filter(p => p.method !== 'certificate'));
  const moneyC = money.reduce((a, p) => a + toCents(p.amount), 0);
  const fromMoneyC = Math.min(refundC, moneyC);
  const out = new Map<PaymentMethod, number>();
  let given = 0;
  money.forEach((p, i) => {
    const c = i === money.length - 1 ? fromMoneyC - given : Math.round((toCents(p.amount) / moneyC) * fromMoneyC);
    given += c;
    if (c > 0) out.set(p.method, c);
  });
  if (refundC > fromMoneyC) out.set('cash', (out.get('cash') ?? 0) + (refundC - fromMoneyC));
  return METHODS.filter(m => out.has(m)).map(m => ({ method: m, amount: fromCents(out.get(m)!) }));
}

/* ---------------- Totals by method ---------------- */

export interface MethodTotals {
  method: PaymentMethod;
  received: number;
  refunded: number;
  net: number;
}

export interface PaymentBreakdown {
  rows: MethodTotals[];
  /** Old 'mixed' sales without a split: their money can't be assigned to a method. */
  unknown: { received: number; refunded: number; net: number; sales: number };
}

/** Money paid for goods `received` and `refunded` in [start, end) by method. Refunds are booked on the refund date. */
export function paymentBreakdown(sales: Sale[], start: number, end: number, refundedOf: (s: Sale) => number): PaymentBreakdown {
  const rec = new Map<PaymentMethod, number>();
  const ref = new Map<PaymentMethod, number>();
  const unknown = { received: 0, refunded: 0, net: 0, sales: 0 };
  const add = (m: Map<PaymentMethod, number>, k: PaymentMethod, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const s of sales) {
    const parts = salePayments(s);
    const inRange = (ts: number) => ts >= start && ts < end;
    if (inRange(s.timestamp)) {
      if (parts) paymentSplit(parts).forEach(p => add(rec, p.method, p.amount));
      else {
        unknown.received += s.totalAmount;
        unknown.sales++;
      }
    }
    const refunded = s.status === 'completed' ? 0 : refundedOf(s);
    const refundTs = Math.max(s.timestamp, s.refundedAt ?? s.timestamp);
    if (refunded > 0 && inRange(refundTs)) {
      if (parts) refundAllocation(parts, refunded, s.status === 'refunded').forEach(p => add(ref, p.method, p.amount));
      else unknown.refunded += refunded;
    }
  }
  unknown.net = round2(unknown.received - unknown.refunded);
  return {
    rows: METHODS.map(method => {
      const received = round2(rec.get(method) ?? 0);
      const refunded = round2(ref.get(method) ?? 0);
      return { method, received, refunded, net: round2(received - refunded) };
    }),
    unknown,
  };
}
