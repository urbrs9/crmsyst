import type { SessionUser, UserAccount } from '../types/store';

export const PASSWORD_MIN = 6;
/** Wrong attempts allowed before a temporary lockout on the login screen. */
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

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

/** FNV-1a fallback for insecure contexts (http on a LAN IP) where crypto.subtle is unavailable. */
function fnv1a(str: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Hashes a secret salted with the account id. Format is compatible with PIN hashes of earlier versions,
 * so a migrated account accepts its old PIN as the password.
 * Note: this only keeps the password out of plain sight in localStorage — it is not server-side auth.
 */
export async function hashSecret(secret: string, salt: string): Promise<string> {
  const input = `${salt}:${secret}`;
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return `sha256:${toHex(digest)}`;
  }
  return `fnv:${fnv1a(input)}`;
}

export function hasPassword(u: UserAccount): boolean {
  return Boolean(u.passwordHash || u.legacyPassword);
}

export async function verifyPassword(u: UserAccount, password: string): Promise<boolean> {
  if (!password) return false;
  if (u.passwordHash) {
    const [algo] = u.passwordHash.split(':');
    if (algo === 'fnv') return `fnv:${fnv1a(`${u.id}:${password}`)}` === u.passwordHash;
    if (!globalThis.crypto?.subtle) return false; // sha256 can't be verified in this context
    return (await hashSecret(password, u.id)) === u.passwordHash;
  }
  return u.legacyPassword !== undefined && u.legacyPassword === password;
}

export const toSessionUser = (u: UserAccount): SessionUser => ({ id: u.id, name: u.name, login: u.login });

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('') || '?';
