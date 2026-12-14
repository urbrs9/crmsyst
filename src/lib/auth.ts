import type { SessionUser, UserAccount } from '../types/store';

export const PASSWORD_MIN = 6;
/** Wrong attempts allowed before a temporary lockout (login, unlock, recovery). */
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_MS = 30_000;

export const CURRENCIES = [
  { code: 'UAH', label: 'Гривня (₴, грн)' },
  { code: 'USD', label: 'Долар США ($)' },
  { code: 'EUR', label: 'Євро (€)' },
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_RE = /^[a-z0-9._-]{3,32}$/;

export const normalizeLogin = (s: string) => s.trim().toLowerCase();

/** Returns an error message in Ukrainian, or null when the login (email or plain login) is valid. */
export function validateLogin(raw: string): string | null {
  const v = normalizeLogin(raw);
  if (!v) return 'Вкажіть email або логін';
  if (v.includes('@')) return EMAIL_RE.test(v) ? null : 'Некоректний email (приклад: name@shop.ua)';
  return LOGIN_RE.test(v) ? null : 'Логін: 3–32 символи — латинські літери, цифри, крапка, дефіс або _';
}

export function validatePassword(pw: string): string | null {
  if (!pw) return 'Придумайте пароль';
  if (pw.length < PASSWORD_MIN) return `Пароль має містити щонайменше ${PASSWORD_MIN} символів`;
  if (/^\s|\s$/.test(pw)) return 'Пароль не може починатися або закінчуватися пробілом';
  if (/^(.)\1+$/.test(pw)) return 'Пароль з однакових символів легко вгадати';
  return null;
}

/* ======================================================================
 * Hashing (Web Crypto SHA-256)
 * ==================================================================== */

export const hasWebCrypto = () => Boolean(globalThis.crypto?.subtle);

export class InsecureContextError extends Error {
  constructor() {
    super('Шифрування недоступне: відкрийте Lavka через https:// або localhost.');
  }
}

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

/** FNV-1a — only to *verify* hashes created by older versions in insecure contexts. Never used for new hashes. */
function fnv1a(str: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Salted SHA-256 via crypto.subtle, as "sha256:<hex>". The salt is the account id (plus a purpose tag),
 * so equal passwords of different accounts give different hashes. Compatible with earlier PIN hashes.
 * Note: this keeps secrets out of plain sight in localStorage — it is not a substitute for server-side auth.
 */
export async function hashSecret(secret: string, salt: string): Promise<string> {
  if (!hasWebCrypto()) throw new InsecureContextError();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${secret}`));
  return `sha256:${toHex(digest)}`;
}

async function verifyHash(hash: string | undefined, secret: string, salt: string): Promise<boolean> {
  if (!hash || !secret) return false;
  if (hash.startsWith('fnv:')) return `fnv:${fnv1a(`${salt}:${secret}`)}` === hash;
  if (!hasWebCrypto()) return false;
  return (await hashSecret(secret, salt)) === hash;
}

/* ---------------- Password ---------------- */

export function hasPassword(u: UserAccount): boolean {
  return Boolean(u.passwordHash || u.legacyPassword);
}

export async function verifyPassword(u: UserAccount, password: string): Promise<boolean> {
  if (!password) return false;
  if (u.passwordHash) return verifyHash(u.passwordHash, password, u.id);
  return u.legacyPassword !== undefined && u.legacyPassword === password;
}

export const hashPassword = (password: string, userId: string) => hashSecret(password, userId);

/** The account still keeps a plain (legacy) password or a weak old hash and should be migrated on login. */
export const needsPasswordMigration = (u: UserAccount) => Boolean(u.legacyPassword) || Boolean(u.passwordHash?.startsWith('fnv:'));

/* ---------------- Security question ---------------- */

export const SECURITY_QUESTIONS = [
  'Дівоче прізвище матері',
  'Назва першої школи',
  'Кличка першого домашнього улюбленця',
  'Місто, де народився ваш батько',
  'Улюблена книга дитинства',
  'Модель вашого першого телефону',
] as const;
export const CUSTOM_QUESTION = '__custom__';
export const ANSWER_MIN = 2;

/** Case, extra spaces and apostrophe variants don't matter: "Шевченко", " шевченко " and "ШЕВЧЕНКО" match. */
export const normalizeAnswer = (a: string) =>
  a
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’ʼ`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export function validateAnswer(a: string): string | null {
  const n = normalizeAnswer(a);
  if (!n) return 'Вкажіть відповідь на секретне питання';
  if (n.length < ANSWER_MIN) return `Відповідь має містити щонайменше ${ANSWER_MIN} символи`;
  return null;
}

export const hashAnswer = (answer: string, userId: string) => hashSecret(normalizeAnswer(answer), `${userId}:answer`);
export const verifyAnswer = (u: UserAccount, answer: string) => verifyHash(u.securityAnswerHash, normalizeAnswer(answer), `${u.id}:answer`);

/* ---------------- Recovery key ---------------- */

/**
 * 32 unambiguous symbols: 23 letters (no I, L, O) + 9 digits (no 1). With exactly 32 symbols,
 * `byte % 32` maps random bytes without bias. 16 symbols × 5 bits = 80 bits of entropy.
 */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ023456789';
const KEY_LENGTH = 16;

/** A new recovery key, e.g. "K7QD-3MZT-9XWA-PF28" (crypto.getRandomValues). */
export function generateRecoveryKey(): string {
  if (!globalThis.crypto?.getRandomValues) throw new InsecureContextError();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
  const chars = Array.from(bytes, b => RECOVERY_ALPHABET[b % 32]).join('');
  return chars.match(/.{4}/g)!.join('-');
}

/** Upper-case, drop dashes/spaces, and read a mistyped letter O as zero. */
export const normalizeRecoveryKey = (raw: string) => raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0');

export const isRecoveryKeyFormat = (raw: string) => {
  const k = normalizeRecoveryKey(raw);
  return k.length === KEY_LENGTH && [...k].every(ch => RECOVERY_ALPHABET.includes(ch));
};

/** Live formatting for the input field: "k7qd3mzt" → "K7QD-3MZT". */
export const formatRecoveryKeyInput = (raw: string) =>
  normalizeRecoveryKey(raw)
    .slice(0, KEY_LENGTH)
    .replace(/(.{4})(?=.)/g, '$1-');

export const hashRecoveryKey = (key: string, userId: string) => hashSecret(normalizeRecoveryKey(key), `${userId}:recovery`);
export const verifyRecoveryKey = (u: UserAccount, key: string) => verifyHash(u.recoveryKeyHash, normalizeRecoveryKey(key), `${u.id}:recovery`);

export const hasRecovery = (u: UserAccount) => ({ key: Boolean(u.recoveryKeyHash), question: Boolean(u.securityQuestion && u.securityAnswerHash) });

/** Text of the downloadable recovery-key file. */
export function recoveryKeyFileText(key: string, storeName: string, login: string, when = new Date()): string {
  return [
    'Lavka — ключ відновлення доступу',
    '===================================',
    '',
    `Магазин: ${storeName || '—'}`,
    `Логін:   ${login}`,
    `Створено: ${when.toLocaleString('uk-UA')}`,
    '',
    `КЛЮЧ: ${key}`,
    '',
    'Як використати: на екрані входу натисніть «Забули пароль?» → «Ключ відновлення».',
    'Після кожного відновлення видається НОВИЙ ключ — цей стане недійсним.',
    'Зберігайте файл у надійному місці окремо від комп’ютера з Lavka. Нікому не передавайте.',
    '',
  ].join('\r\n');
}

/* ---------------- Session ---------------- */

export const toSessionUser = (u: UserAccount): SessionUser => ({ id: u.id, name: u.name, login: u.login });

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('') || '?';

