import type { Customer } from '../types/store';

/* ======================================================================
 * Customer birthdays
 *
 * Stored as "YYYY-MM-DD" or, when the year is unknown, "--MM-DD".
 * All calculations use the local calendar day (the shop's time zone).
 * 29 February is celebrated on 28 February in non-leap years.
 * ==================================================================== */

export interface Birthday {
  day: number;
  month: number; // 1–12
  year?: number;
}

export const MAX_AGE = 120;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (month: number, year?: number) =>
  month === 2 ? (year === undefined || isLeap(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** Parses a stored value; anything malformed → null. */
export function parseBirthday(raw: unknown): Birthday | null {
  if (typeof raw !== 'string') return null;
  const m = /^(?:(\d{4})-|--)(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const year = m[1] === undefined ? undefined : Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month, year)) return null;
  if (year !== undefined && (year < 1800 || year > 9999)) return null;
  return year === undefined ? { day, month } : { day, month, year };
}

const p2 = (n: number) => String(n).padStart(2, '0');
export const birthdayToString = (b: Birthday) => `${b.year === undefined ? '--' : `${b.year}-`}${p2(b.month)}-${p2(b.day)}`;

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The birthday's date in a given year (29.02 → 28.02 when the year isn't leap). */
function occurrence(b: Birthday, year: number): number {
  const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
  return new Date(year, b.month - 1, day).getTime();
}

/** Exact age on `now`, or null without a year. */
export function ageOn(b: Birthday, now: number): number | null {
  if (b.year === undefined) return null;
  const d = new Date(now);
  const y = d.getFullYear();
  const hadBirthday = startOfLocalDay(now) >= occurrence(b, y);
  return y - b.year - (hadBirthday ? 0 : 1);
}

/** Checks the form fields. Empty day and month = "not set" (valid). Returns an error text or null. */
export function validateBirthdayFields(dayStr: string, monthStr: string, yearStr: string, now: number): string | null {
  const day = dayStr ? Number(dayStr) : 0;
  const month = monthStr ? Number(monthStr) : 0;
  const yearT = yearStr.trim();
  if (!day && !month && !yearT) return null;
  if (!day || !month) return 'Вкажіть день і місяць';
  let year: number | undefined;
  if (yearT) {
    if (!/^\d{4}$/.test(yearT)) return 'Рік — чотири цифри, наприклад 1990';
    year = Number(yearT);
  }
  if (day > daysInMonth(month, year)) return year === undefined ? 'Такої дати не буває' : `У ${year} році немає такої дати`;
  if (year !== undefined) {
    const b = { day, month, year };
    if (new Date(year, month - 1, day).getTime() > startOfLocalDay(now)) return 'Дата народження не може бути в майбутньому';
    if ((ageOn(b, now) ?? 0) > MAX_AGE) return `Вік не може перевищувати ${MAX_AGE} років`;
  }
  return null;
}

export function fieldsToBirthday(dayStr: string, monthStr: string, yearStr: string): string | undefined {
  const day = Number(dayStr), month = Number(monthStr);
  if (!day || !month) return undefined;
  const year = yearStr.trim() ? Number(yearStr.trim()) : undefined;
  return birthdayToString(year === undefined ? { day, month } : { day, month, year });
}

/** Days until the next birthday: 0 = today. */
export function daysUntil(b: Birthday, now: number): number {
  const today = startOfLocalDay(now);
  const y = new Date(today).getFullYear();
  let next = occurrence(b, y);
  if (next < today) next = occurrence(b, y + 1);
  return Math.round((next - today) / 86_400_000);
}

/** Age the customer turns on the next birthday (today counts), or null without a year. */
export function turningAge(b: Birthday, now: number): number | null {
  if (b.year === undefined) return null;
  const today = startOfLocalDay(now);
  const y = new Date(today).getFullYear();
  const nextYear = occurrence(b, y) >= today ? y : y + 1;
  return nextYear - b.year;
}

export const isBirthdayToday = (c: Pick<Customer, 'birthday'>, now: number) => {
  const b = parseBirthday(c.birthday);
  return !!b && daysUntil(b, now) === 0;
};

export const todaysBirthdays = <T extends Pick<Customer, 'birthday'>>(customers: T[], now: number) => customers.filter(c => isBirthdayToday(c, now));

export interface BirthdayEntry {
  customer: Customer;
  birthday: Birthday;
  daysUntil: number;
  turning: number | null;
}

export interface BirthdayGroups {
  today: BirthdayEntry[];
  week: BirthdayEntry[]; // 1–7 days ahead
  month: BirthdayEntry[]; // later this calendar month
  noDate: Customer[];
  /** The closest upcoming birthday (for the empty state). */
  nearest: BirthdayEntry | null;
}

export function groupBirthdays(customers: Customer[], now: number): BirthdayGroups {
  const today = startOfLocalDay(now);
  const thisMonth = new Date(today).getMonth();
  const g: BirthdayGroups = { today: [], week: [], month: [], noDate: [], nearest: null };
  const all: BirthdayEntry[] = [];
  for (const customer of customers) {
    const birthday = parseBirthday(customer.birthday);
    if (!birthday) {
      g.noDate.push(customer);
      continue;
    }
    const d = daysUntil(birthday, now);
    const e: BirthdayEntry = { customer, birthday, daysUntil: d, turning: turningAge(birthday, now) };
    all.push(e);
    if (d === 0) g.today.push(e);
    else if (d <= 7) g.week.push(e);
    else if (new Date(today + d * 86_400_000 + 12 * 3600_000).getMonth() === thisMonth) g.month.push(e);
  }
  const byName = (a: BirthdayEntry, b: BirthdayEntry) => a.customer.name.localeCompare(b.customer.name, 'uk');
  const byDate = (a: BirthdayEntry, b: BirthdayEntry) => a.daysUntil - b.daysUntil || byName(a, b);
  g.today.sort(byName);
  g.week.sort(byDate);
  g.month.sort(byDate);
  g.noDate.sort((a, b) => a.name.localeCompare(b.name, 'uk'));
  g.nearest = all.filter(e => e.daysUntil > 0).sort(byDate)[0] ?? null;
  return g;
}

/* ---------------- Text ---------------- */

const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
export const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];

/** "24 грудня" or "24 грудня 1990". */
export const formatBirthday = (b: Birthday, withYear = false) =>
  `${b.day} ${MONTHS_GEN[b.month - 1]}${withYear && b.year !== undefined ? ` ${b.year}` : ''}`;

/** Ukrainian plural: plural(2, ['день', 'дні', 'днів']) → 'дні'. */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}

/** "сьогодні", "завтра", "через 3 дні". */
export const whenText = (days: number) =>
  days === 0 ? 'сьогодні' : days === 1 ? 'завтра' : `через ${days} ${plural(days, ['день', 'дні', 'днів'])}`;

/** "виповнюється 35" */
export const turningText = (age: number | null) => (age === null ? '' : `виповнюється ${age}`);

/** Sidebar tooltip: "Сьогодні день народження у 2 клієнтів". */
export const birthdayBadgeTitle = (n: number) => `Сьогодні день народження у ${n} ${plural(n, ['клієнта', 'клієнтів', 'клієнтів'])}`;

export const DEFAULT_GREETING =
  '{ім’я}, вітаємо вас із днем народження! Бажаємо радості, натхнення й гарних обновок. Чекаємо вас у гості — {магазин}.';

/** First name for the greeting: "Олена Коваль" → "Олена". */
const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? full;

export function fillGreeting(template: string | undefined, customerName: string, storeName: string): string {
  const t = template?.trim() ? template : DEFAULT_GREETING;
  return t
    .replace(/\{ім[’'`]?я\}/gi, firstName(customerName))
    .replace(/\{повне ім[’'`]?я\}/gi, customerName.trim())
    .replace(/\{магазин\}/gi, storeName.trim());
}
