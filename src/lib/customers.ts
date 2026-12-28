import type { Customer, PurchaseChannel, Sale } from '../types/store';
import { generateId } from './utils';
import { fieldsToBirthday, parseBirthday, validateBirthdayFields } from './birthdays';

/** Normalises Ukrainian phone input to +380XXXXXXXXX; other formats are kept as "+digits". */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('0')) return `+38${digits}`;
  if (digits.length === 12 && digits.startsWith('380')) return `+${digits}`;
  if (digits.length === 9) return `+380${digits}`;
  return `+${digits}`;
}

export function formatPhone(p: string): string {
  const m = /^\+380(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(p);
  return m ? `+380 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CustomerDraft {
  name: string;
  channel: PurchaseChannel;
  deliveryInfo: string;
  phone: string;
  email: string;
  discountPercent: string;
  note: string;
  /** Birthday fields: day 1–31, month 1–12, year (optional) — empty strings = not set. */
  bdDay: string;
  bdMonth: string;
  bdYear: string;
}

export const emptyCustomerDraft = (): CustomerDraft => ({
  name: '', channel: 'offline', deliveryInfo: '', phone: '', email: '', discountPercent: '', note: '', bdDay: '', bdMonth: '', bdYear: '',
});

export function customerToDraft(c: Customer): CustomerDraft {
  const b = parseBirthday(c.birthday);
  return {
    name: c.name, channel: c.channel, deliveryInfo: c.deliveryInfo, phone: formatPhone(c.phone), email: c.email,
    discountPercent: c.discountPercent ? String(c.discountPercent) : '', note: c.note,
    bdDay: b ? String(b.day) : '', bdMonth: b ? String(b.month) : '', bdYear: b?.year !== undefined ? String(b.year) : '',
  };
}

export const CHANNEL_LABEL: Record<PurchaseChannel, string> = {
  offline: 'У магазині (офлайн)',
  online: 'Онлайн-замовлення',
};

/** Short label for tables: "У магазині" or "Онлайн: <куди>". */
export const channelText = (c: Pick<Customer, 'channel' | 'deliveryInfo'>) =>
  c.channel === 'online' ? `Онлайн: ${c.deliveryInfo || 'адресу не вказано'}` : 'У магазині';

export type CustomerErrors = Partial<Record<keyof CustomerDraft | 'birthday', string>>;

export function validateCustomer(d: CustomerDraft, others: Customer[], now = Date.now()): CustomerErrors {
  const e: CustomerErrors = {};
  if (d.name.trim().length < 2) e.name = 'Вкажіть ім’я (щонайменше 2 символи)';
  if (d.channel === 'online') {
    const dest = d.deliveryInfo.trim();
    if (!dest) e.deliveryInfo = 'Вкажіть, куди доставляти: місто, службу доставки / відділення або адресу';
    else if (dest.length < 5) e.deliveryInfo = 'Занадто коротко — додайте місто та відділення або адресу';
  }
  const phone = normalizePhone(d.phone);
  if (!phone) e.phone = 'Вкажіть номер телефону';
  else if (!/^\+\d{10,15}$/.test(phone)) e.phone = 'Некоректний номер (приклад: 067 123 45 67)';
  else if (others.some(c => c.phone === phone)) e.phone = 'Клієнт з таким номером уже є';
  if (d.email.trim() && !EMAIL_RE.test(d.email.trim())) e.email = 'Некоректний email';
  const disc = Number(d.discountPercent.replace(',', '.') || 0);
  if (!Number.isFinite(disc) || disc < 0 || disc > 100) e.discountPercent = 'Від 0 до 100%';
  const bd = validateBirthdayFields(d.bdDay, d.bdMonth, d.bdYear, now);
  if (bd) e.birthday = bd;
  return e;
}

export function draftToCustomer(d: CustomerDraft, base?: Customer): Customer {
  return {
    id: base?.id ?? generateId(),
    createdAt: base?.createdAt ?? Date.now(),
    name: d.name.trim(),
    channel: d.channel,
    // Offline customers don't keep a stale delivery address.
    deliveryInfo: d.channel === 'online' ? d.deliveryInfo.trim().replace(/\s+/g, ' ') : '',
    phone: normalizePhone(d.phone),
    email: d.email.trim().toLowerCase(),
    discountPercent: Math.min(100, Math.max(0, Number(d.discountPercent.replace(',', '.') || 0) || 0)),
    note: d.note.trim(),
    birthday: fieldsToBirthday(d.bdDay, d.bdMonth, d.bdYear),
  };
}

export interface CustomerStats {
  orders: number;
  spent: number; // paid after discounts, minus refunds
  lastPurchase: number | null;
}

/** Purchase stats per customer from linked sales (refunded units excluded). */
export function customerStats(sales: Sale[]): Map<string, CustomerStats> {
  const map = new Map<string, CustomerStats>();
  for (const s of sales) {
    if (!s.customerId) continue;
    const st = map.get(s.customerId) ?? { orders: 0, spent: 0, lastPurchase: null };
    let paid = 0;
    for (const it of s.items) {
      const qty = Math.max(0, Number(it.quantity) || 0);
      const refunded = s.status === 'refunded' ? qty : s.status === 'partial_refund' ? Math.min(qty, Math.max(0, it.refundedQuantity ?? 0)) : 0;
      const unit = Math.max(0, Number(it.price) || 0) * (1 - Math.min(100, Math.max(0, Number(it.discount) || 0)) / 100);
      paid += unit * (qty - refunded);
    }
    if (s.status !== 'refunded') st.orders++;
    st.spent += paid;
    st.lastPurchase = Math.max(st.lastPurchase ?? 0, s.timestamp);
    map.set(s.customerId, st);
  }
  return map;
}

/** Customers in Ukrainian alphabetical order (the order of every customer picker). */
export const sortCustomers = <T extends Pick<Customer, 'name'>>(list: T[]): T[] => [...list].sort((a, b) => a.name.localeCompare(b.name, 'uk'));

/** The query looks like a phone number (digits, spaces, +, brackets, dashes only). */
export const looksLikePhone = (q: string) => /\d/.test(q) && /^[\d\s+()-]+$/.test(q.trim());

/**
 * Picker search: part of the name (any case, any word) or part of the phone in any format —
 * "067", "+38067…", "067 123 45" all match +380671234567. Empty query → everyone, alphabetically.
 */
export function searchCustomers(customers: Customer[], query: string): Customer[] {
  const sorted = sortCustomers(customers);
  const q = query.trim().toLowerCase();
  if (!q) return sorted;
  const digits = q.replace(/\D/g, '');
  const phoneQuery = looksLikePhone(q) && digits.length >= 2;
  const words = q.split(/\s+/).filter(Boolean);
  return sorted.filter(c => {
    if (phoneQuery) return c.phone.replace(/\D/g, '').includes(digits);
    const name = c.name.toLowerCase();
    return words.every(w => name.includes(w));
  });
}

/** Values for the "new customer" form from what was typed in the picker. */
export const prefillFromQuery = (q: string): Partial<CustomerDraft> => (looksLikePhone(q) ? { phone: q.trim() } : { name: q.trim() });
