import type { AppData, Customer, Product, Sale, StoreProfile, UserAccount } from '../types/store';
import { normalizeProduct } from './inventory';
import { toSessionUser } from './auth';
import { birthdayToString, parseBirthday } from './birthdays';
import { normalizePayments, paymentTypeOf } from './payments';
import { normalizeCertificates } from './certificates';

export const STORAGE_KEY = 'crm_pos_data';

/** First launch: no store yet → the app shows registration. */
export function createEmptyData(): AppData {
  return { store: null, user: null, currentUser: null, products: [], customers: [], sales: [], certificates: [], sessions: [] };
}

type LegacyEmployee = { id?: string; name?: string; email?: string; role?: string; pin?: string; pinHash?: string; isDemo?: boolean };

/**
 * Older versions stored a staff list (`employees`). The owner (first superadmin, else the first employee)
 * becomes the single account; the PIN hash format is compatible, so the old PIN works as the password.
 */
function migrateUser(parsed: Record<string, unknown>): UserAccount | null {
  const u = parsed.user as (UserAccount & { password?: unknown }) | undefined;
  if (u && typeof u === 'object' && typeof u.id === 'string' && typeof u.login === 'string') {
    // Very old accounts kept a plain `password` field: keep it only as legacyPassword (migrated to a hash
    // on the next successful login) and never carry the `password` key forward.
    const { password, ...rest } = u;
    const plain = typeof password === 'string' && password ? password : undefined;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    return {
      ...rest,
      passwordHash: str(rest.passwordHash),
      legacyPassword: str(rest.passwordHash) ? undefined : str(rest.legacyPassword) ?? plain,
      securityQuestion: str(rest.securityQuestion),
      securityAnswerHash: str(rest.securityAnswerHash),
      recoveryKeyHash: str(rest.recoveryKeyHash),
    };
  }
  const staff = Array.isArray(parsed.employees) ? (parsed.employees as LegacyEmployee[]).filter(e => e && typeof e.id === 'string') : [];
  const owner = staff.find(e => e.role === 'superadmin') ?? staff[0];
  if (!owner?.id) return null;
  return {
    id: owner.id,
    name: owner.name || 'Власник',
    login: (owner.email || 'admin').trim().toLowerCase(),
    passwordHash: owner.pinHash,
    legacyPassword: owner.pinHash ? undefined : owner.pin,
    isDemo: owner.isDemo,
    createdAt: Date.now(),
  };
}

/** Barcodes must be unique; if storage was edited by hand, keep the first occurrence and clear the rest. */
function dedupeBarcodes(products: Product[]): Product[] {
  const seen = new Set<string>();
  return products.map(p => ({
    ...p,
    variants: p.variants.map(v => {
      if (!v.barcode) return v;
      if (seen.has(v.barcode)) {
        const { barcode: _dup, ...rest } = v;
        void _dup;
        return rest;
      }
      seen.add(v.barcode);
      return v;
    }),
  }));
}

/** Valid payment parts and a known payment type (unknown → derived from the parts, else cash). */
function salePaymentFields(s: Sale): Pick<Sale, 'paymentType' | 'payments'> {
  const payments = normalizePayments(s.payments);
  const known = ['cash', 'card', 'qr', 'certificate', 'mixed'].includes(s.paymentType as string);
  return { paymentType: payments ? paymentTypeOf(payments) : known ? s.paymentType : 'cash', payments };
}

/** Store profile: optional settings are kept only when well-formed. */
function normalizeStore(raw: unknown): StoreProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as StoreProfile;
  const { greetingTemplate, paymentQr, receiptFormat, ...rest } = s;
  return {
    ...rest,
    ...(typeof greetingTemplate === 'string' && greetingTemplate.trim() ? { greetingTemplate } : {}),
    ...(receiptFormat === '80mm' ? { receiptFormat } : {}),
    ...(typeof paymentQr === 'string' && /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/.test(paymentQr) ? { paymentQr } : {}),
  };
}

/** Only a valid birthday is kept (broken values are dropped, the customer stays). */
function birthdayField(raw: unknown): { birthday?: string } {
  const b = parseBirthday(raw);
  return b ? { birthday: birthdayToString(b) } : {};
}

/** Customers saved by older versions have no channel → treated as in-store buyers. */
function normalizeCustomer(c: Partial<Customer> & { id: string; name: string }): Customer {
  const deliveryInfo = typeof c.deliveryInfo === 'string' ? c.deliveryInfo : '';
  // An "online" customer without a destination can't exist in the UI; fall back to offline.
  const channel = c.channel === 'online' && deliveryInfo.trim() ? 'online' : 'offline';
  return {
    id: c.id,
    name: c.name,
    channel,
    deliveryInfo: channel === 'online' ? deliveryInfo : '',
    phone: typeof c.phone === 'string' ? c.phone : '',
    email: typeof c.email === 'string' ? c.email : '',
    discountPercent: Number.isFinite(Number(c.discountPercent)) ? Math.min(100, Math.max(0, Number(c.discountPercent))) : 0,
    note: typeof c.note === 'string' ? c.note : '',
    ...birthdayField(c.birthday),
    createdAt: Number.isFinite(Number(c.createdAt)) ? Number(c.createdAt) : Date.now(),
  };
}

/** Parses and repairs stored JSON (any older version). Never throws. */
export function parseStoredData(raw: string | null): AppData {
  const fallback = createEmptyData();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const store = normalizeStore(parsed.store);
    const user = store ? migrateUser(parsed) : null;
    const session = parsed.currentUser as { id?: string } | null;
    const customers = Array.isArray(parsed.customers)
      ? (parsed.customers as Partial<Customer>[])
          .filter((c): c is Partial<Customer> & { id: string; name: string } => !!c && typeof c.id === 'string' && typeof c.name === 'string')
          .map(normalizeCustomer)
      : [];
    const customerIds = new Set(customers.map(c => c.id));
    const sales = Array.isArray(parsed.sales)
      ? (parsed.sales as (Sale & { cashierId?: string })[])
          .filter(s => s && Array.isArray(s.items) && Number.isFinite(Number(s.timestamp)))
          .map(({ cashierId, ...s }) => ({
            ...s,
            ...salePaymentFields(s),
            userId: s.userId ?? cashierId,
            customerId: s.customerId && customerIds.has(s.customerId) ? s.customerId : undefined,
          }))
      : [];
    return {
      store,
      user,
      // The session is valid only for the registered account.
      currentUser: user && session && session.id === user.id ? toSessionUser(user) : null,
      products: dedupeBarcodes(Array.isArray(parsed.products) ? parsed.products.map(normalizeProduct).filter((p): p is Product => p !== null) : []),
      customers,
      sales,
      certificates: normalizeCertificates(parsed.certificates, customerIds),
      sessions: Array.isArray(parsed.sessions) ? (parsed.sessions as AppData['sessions']) : [],
    };
  } catch {
    return fallback;
  }
}

export function loadData(): AppData {
  try {
    return parseStoredData(localStorage.getItem(STORAGE_KEY));
  } catch {
    return createEmptyData();
  }
}
