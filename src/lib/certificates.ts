import type { AppData, GiftCertificate, PaymentPart, Sale } from '../types/store';
import { generateId } from './utils';
import { fromCents, toCents, validatePayments } from './payments';

/* ======================================================================
 * Gift certificates
 *
 * A certificate is sold as a prepayment: that money is NOT goods revenue.
 * Revenue appears when the certificate pays for goods (the sale's total
 * counts as usual). Certificates are single-use: if the purchase is cheaper
 * than the face value, the rest is lost (not refunded, not kept). No expiry.
 * ==================================================================== */

/** Usual face values (quick buttons); any other amount can be typed in. */
export const CERT_NOMINALS = [500, 1000, 3000, 5000, 10000] as const;
export const CERT_MIN_NOMINAL = 1;
export const CERT_MAX_NOMINAL = 100_000;

/** Error for a face value, or null when it can be used. */
export function nominalError(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return 'Вкажіть суму сертифіката';
  if (n < CERT_MIN_NOMINAL) return `Щонайменше ${CERT_MIN_NOMINAL} ₴`;
  if (n > CERT_MAX_NOMINAL) return `Не більше ${CERT_MAX_NOMINAL.toLocaleString('uk-UA')} ₴`;
  if (Math.round(n * 100) !== n * 100) return 'Не більше двох знаків після коми';
  return null;
}

export const CERT_STATUS_LABEL: Record<GiftCertificate['status'], string> = {
  active: 'Активний',
  used: 'Використаний',
  void: 'Анульований',
};

export const CERT_STATUS_CLASS: Record<GiftCertificate['status'], string> = {
  active: 'bg-green-50 text-green-800 border-green-200',
  used: 'bg-brand-accent/15 text-brand-text border-brand-accent/30',
  void: 'bg-red-50 text-red-700 border-red-200',
};

/** "12" → "0012"; anything that isn't 1–4 digits in 0001–9999 → null. */
export function normalizeCertNumber(raw: string): string | null {
  const t = raw.trim().replace(/^№\s*/, '');
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 9999 ? String(n).padStart(4, '0') : null;
}

export const certLabel = (c: Pick<GiftCertificate, 'number'>) => `№${c.number}`;

export const findCertificate = (certs: GiftCertificate[], raw: string) => {
  const n = normalizeCertNumber(raw);
  return n ? certs.find(c => c.number === n) ?? null : null;
};

/** Error for the number field of a new certificate, or null when it can be used. */
export function certNumberError(certs: GiftCertificate[], raw: string): string | null {
  if (!raw.trim()) return 'Вкажіть номер із бланка';
  const n = normalizeCertNumber(raw);
  if (!n) return 'Номер — від 0001 до 9999';
  const taken = certs.find(c => c.number === n);
  if (taken) return `Сертифікат ${certLabel(taken)} уже є (${CERT_STATUS_LABEL[taken.status].toLowerCase()})`;
  return null;
}

/** Why a certificate can't pay for a sale, or null when it can. */
export function certPayError(c: GiftCertificate | null, typed: string): string | null {
  if (!typed.trim()) return 'Введіть номер сертифіката';
  if (!normalizeCertNumber(typed)) return 'Номер — від 0001 до 9999';
  if (!c) return 'Такого сертифіката немає';
  if (c.status === 'used') return 'Сертифікат уже використано';
  if (c.status === 'void') return 'Сертифікат анульовано';
  return null;
}

/* ---------------- Selling ---------------- */

export interface NewCertificate {
  number: string;
  nominal: number;
  payments: PaymentPart[];
  customerId?: string;
}

export type CertResult = { ok: true; certificate: GiftCertificate; data: AppData } | { ok: false; error: string };

/** Pure: sells a certificate (status «Активний»). Paid with money only — a certificate can't buy a certificate. */
export function applyCertificateSale(data: AppData, input: NewCertificate, now: number, id = generateId()): CertResult {
  const numErr = certNumberError(data.certificates, input.number);
  if (numErr) return { ok: false, error: numErr };
  const nomErr = nominalError(input.nominal);
  if (nomErr) return { ok: false, error: nomErr };
  if (input.payments.some(p => p.method === 'certificate')) return { ok: false, error: 'Сертифікат не можна оплатити іншим сертифікатом' };
  const payErr = validatePayments(input.payments, input.nominal);
  if (payErr) return { ok: false, error: payErr };
  if (input.customerId && !data.customers.some(c => c.id === input.customerId)) return { ok: false, error: 'Клієнта не знайдено' };
  const certificate: GiftCertificate = {
    id,
    number: normalizeCertNumber(input.number)!,
    nominal: input.nominal,
    status: 'active',
    soldAt: now,
    payments: input.payments.map(p => ({ method: p.method, amount: p.amount })),
    ...(input.customerId ? { customerId: input.customerId } : {}),
    ...(data.currentUser ? { userId: data.currentUser.id } : {}),
  };
  return { ok: true, certificate, data: { ...data, certificates: [...data.certificates, certificate] } };
}

/** Pure: voids an active certificate with a reason. */
export function applyCertificateVoid(data: AppData, id: string, reason: string, now: number): CertResult {
  const c = data.certificates.find(x => x.id === id);
  if (!c) return { ok: false, error: 'Сертифікат не знайдено' };
  if (c.status !== 'active') return { ok: false, error: 'Анулювати можна лише активний сертифікат' };
  if (reason.trim().length < 3) return { ok: false, error: 'Вкажіть причину анулювання' };
  const certificate: GiftCertificate = { ...c, status: 'void', voidReason: reason.trim(), voidedAt: now };
  return { ok: true, certificate, data: { ...data, certificates: data.certificates.map(x => (x.id === id ? certificate : x)) } };
}

/* ---------------- Paying with certificates ---------------- */

/**
 * Checks the certificate parts of a sale. Each must point at a different active certificate and apply
 * between 0.01 and its face value. Returns an error text or null.
 */
export function checkCertificateParts(certs: GiftCertificate[], parts: PaymentPart[]): string | null {
  const seen = new Set<string>();
  for (const p of parts) {
    if (p.method !== 'certificate') continue;
    const c = certs.find(x => x.id === p.certificateId);
    if (!c) return 'Сертифікат не знайдено';
    if (seen.has(c.id)) return `Сертифікат ${certLabel(c)} вказано двічі`;
    seen.add(c.id);
    if (c.status !== 'active') return `Сертифікат ${certLabel(c)} ${c.status === 'used' ? 'уже використано' : 'анульовано'}`;
    if (toCents(p.amount) <= 0) return `Сертифікат ${certLabel(c)} не покриває жодної суми — приберіть його з оплати`;
    if (toCents(p.amount) > toCents(c.nominal)) return `Сертифікатом ${certLabel(c)} можна оплатити не більше ${c.nominal}`;
  }
  return null;
}

/** Marks the certificates of a recorded sale as used (pure). */
export function markCertificatesUsed(certs: GiftCertificate[], sale: Sale): GiftCertificate[] {
  const applied = new Map((sale.payments ?? []).filter(p => p.method === 'certificate' && p.certificateId).map(p => [p.certificateId!, p.amount]));
  if (!applied.size) return certs;
  return certs.map(c => (applied.has(c.id) ? { ...c, status: 'used', usedSaleId: sale.id, usedAt: sale.timestamp, usedAmount: applied.get(c.id)! } : c));
}

/** A fully refunded sale gives its certificates back: they become active again (pure). */
export function reactivateCertificates(certs: GiftCertificate[], saleId: string): GiftCertificate[] {
  return certs.map(c => {
    if (c.status !== 'used' || c.usedSaleId !== saleId) return c;
    const { usedSaleId: _s, usedAt: _a, usedAmount: _m, ...rest } = c;
    void _s; void _a; void _m;
    return { ...rest, status: 'active' };
  });
}

/** What a certificate part of the payment form covers. */
export interface CertCoverage {
  cert: GiftCertificate | null;
  amount: number;
  /** Face value left uncovered by this purchase (lost: single use). */
  lost: number;
  error: string | null;
}

/**
 * Amount each certificate part covers in the form: money parts are typed, certificates cover what is left
 * (in order), each at most its face value. Unknown/inactive certificates cover nothing.
 */
export function certificateCoverage(
  parts: { id: string; method: string; amount: string; certificateNo?: string }[],
  total: number,
  certs: GiftCertificate[],
  parse: (s: string) => number
): Map<string, CertCoverage> {
  const out = new Map<string, CertCoverage>();
  const moneyC = parts.filter(p => p.method !== 'certificate').reduce((a, p) => a + toCents(parse(p.amount) || 0), 0);
  let availC = Math.max(0, toCents(total) - moneyC);
  const used = new Set<string>();
  for (const p of parts) {
    if (p.method !== 'certificate') continue;
    const cert = findCertificate(certs, p.certificateNo ?? '');
    let error = certPayError(cert, p.certificateNo ?? '');
    if (!error && cert && used.has(cert.id)) error = 'Цей сертифікат уже додано';
    if (error || !cert) {
      out.set(p.id, { cert, amount: 0, lost: 0, error });
      continue;
    }
    used.add(cert.id);
    const c = Math.min(toCents(cert.nominal), availC);
    availC -= c;
    out.set(p.id, { cert, amount: fromCents(c), lost: fromCents(toCents(cert.nominal) - c), error: c === 0 ? 'Сума вже покрита — сертифікат не потрібен' : null });
  }
  return out;
}

/* ---------------- Reports ---------------- */

export interface CertificateSummary {
  /** Active certificates: what the shop owes buyers. */
  activeCount: number;
  activeAmount: number;
  /** Sold in the period (prepayment, not revenue). */
  soldCount: number;
  soldAmount: number;
  /** Used to pay for goods in the period (counted in the sales' revenue). */
  usedCount: number;
  usedAmount: number;
  /** Face value not covered by the purchases in the period (single-use remainder). */
  lostAmount: number;
}

export function certificateSummary(certs: GiftCertificate[], start: number, end: number): CertificateSummary {
  const s: CertificateSummary = { activeCount: 0, activeAmount: 0, soldCount: 0, soldAmount: 0, usedCount: 0, usedAmount: 0, lostAmount: 0 };
  const inRange = (ts?: number) => ts !== undefined && ts >= start && ts < end;
  for (const c of certs) {
    if (c.status === 'active') {
      s.activeCount++;
      s.activeAmount += c.nominal;
    }
    if (inRange(c.soldAt)) {
      s.soldCount++;
      s.soldAmount += c.nominal;
    }
    if (c.status === 'used' && inRange(c.usedAt)) {
      s.usedCount++;
      s.usedAmount += c.usedAmount ?? c.nominal;
      s.lostAmount += Math.max(0, c.nominal - (c.usedAmount ?? c.nominal));
    }
  }
  return s;
}

/** Money taken for certificates sold in [start, end), by method (it goes into the till, but isn't revenue). */
export function certificateSalesByMethod(certs: GiftCertificate[], start: number, end: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of certs) {
    if (c.soldAt < start || c.soldAt >= end) continue;
    for (const p of c.payments) m.set(p.method, (m.get(p.method) ?? 0) + p.amount);
  }
  return m;
}

/* ---------------- Loading ---------------- */

/** Repairs certificates loaded from storage; duplicates by number keep the first. */
export function normalizeCertificates(raw: unknown, customerIds: Set<string>): GiftCertificate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: GiftCertificate[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const c = r as Partial<GiftCertificate>;
    const number = normalizeCertNumber(String(c.number ?? ''));
    const nominal = Number(c.nominal);
    if (!number || seen.has(number) || !Number.isFinite(nominal) || nominal <= 0 || typeof c.id !== 'string') continue;
    seen.add(number);
    const status = c.status === 'used' || c.status === 'void' ? c.status : 'active';
    const payments = Array.isArray(c.payments)
      ? c.payments.filter(p => p && ['cash', 'card', 'qr'].includes(p.method) && Number.isFinite(Number(p.amount))).map(p => ({ method: p.method, amount: Number(p.amount) }))
      : [];
    out.push({
      id: c.id,
      number,
      nominal,
      status,
      soldAt: Number.isFinite(Number(c.soldAt)) ? Number(c.soldAt) : Date.now(),
      payments,
      ...(typeof c.customerId === 'string' && customerIds.has(c.customerId) ? { customerId: c.customerId } : {}),
      ...(typeof c.userId === 'string' ? { userId: c.userId } : {}),
      ...(status === 'used' && typeof c.usedSaleId === 'string' ? { usedSaleId: c.usedSaleId } : {}),
      ...(status === 'used' && Number.isFinite(Number(c.usedAt)) ? { usedAt: Number(c.usedAt) } : {}),
      ...(status === 'used' && Number.isFinite(Number(c.usedAmount)) ? { usedAmount: Number(c.usedAmount) } : {}),
      ...(status === 'void' && typeof c.voidReason === 'string' ? { voidReason: c.voidReason } : {}),
      ...(status === 'void' && Number.isFinite(Number(c.voidedAt)) ? { voidedAt: Number(c.voidedAt) } : {}),
    });
  }
  return out;
}
