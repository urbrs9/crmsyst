import type { VaultFile, VaultSession } from './vault';

/**
 * "Remember me" on this device.
 *
 * The password is never stored. Instead:
 *   device key (AES-256, created with extractable = false) ── encrypts ──▶ the database's data key
 * The device key lives in this app's IndexedDB as a CryptoKey object: the app can use it to decrypt,
 * but no script can read its bytes out. The token is bound to the account (id + login) and expires
 * after REMEMBER_DAYS, extended on every automatic sign-in.
 *
 * It is cleared by "Вийти", by password recovery and by deleting the store.
 * Trade-off (shown in the UI): anyone who can sit at this Windows account opens the app without a password,
 * so it is meant for the owner's own computer, not a shared one.
 */

export const REMEMBER_DAYS = 30;
const DAY_MS = 86_400_000;
const DB_NAME = 'crmsyst-device';
const STORE = 'kv';
const TOKEN = 'remember';
const PREF_KEY = 'crm_remember_choice';

interface StoredToken {
  version: 1;
  deviceKey: CryptoKey;
  userId: string;
  login: string;
  iv: Uint8Array<ArrayBuffer>;
  sealedKey: ArrayBuffer;
  createdAt: number;
  expiresAt: number;
}

export interface RememberStatus {
  login: string;
  createdAt: number;
  expiresAt: number;
}

/* ---------------- IndexedDB ---------------- */

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = op(tx.objectStore(STORE));
    tx.oncomplete = () => {
      d.close();
      resolve(req.result);
    };
    tx.onerror = tx.onabort = () => {
      d.close();
      reject(tx.error);
    };
  });
}

const readToken = async () => ((await run('readonly', s => s.get(TOKEN))) as StoredToken | undefined) ?? null;
const writeToken = (t: StoredToken) => run('readwrite', s => s.put(t, TOKEN));

const isToken = (t: unknown): t is StoredToken => {
  const x = t as StoredToken;
  return !!x && x.version === 1 && x.deviceKey instanceof CryptoKey && typeof x.userId === 'string' && x.iv instanceof Uint8Array && x.sealedKey instanceof ArrayBuffer;
};

/* ---------------- Public API ---------------- */

/** Remembers this device for the account of the open vault. */
export async function rememberDevice(session: VaultSession, now = Date.now()): Promise<void> {
  const deviceKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealedKey = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, deviceKey, session.rawKey);
  const { id, login } = session.file.meta.user;
  await writeToken({ version: 1, deviceKey, userId: id, login, iv, sealedKey, createdAt: now, expiresAt: now + REMEMBER_DAYS * DAY_MS });
}

/** Forgets this device. Safe to call when nothing is remembered. */
export async function forgetDevice(): Promise<void> {
  try {
    await run('readwrite', s => s.delete(TOKEN));
  } catch {
    /* storage unavailable — nothing to forget */
  }
}

/**
 * The data key for this vault if the device is remembered, else null.
 * A token for another account, an expired one or a damaged one is deleted.
 */
export async function rememberedDataKey(file: VaultFile, now = Date.now()): Promise<Uint8Array<ArrayBuffer> | null> {
  let t: StoredToken | null;
  try {
    t = await readToken();
  } catch {
    return null;
  }
  if (!t) return null;
  if (!isToken(t) || t.userId !== file.meta.user.id || t.login !== file.meta.user.login || now >= t.expiresAt) {
    await forgetDevice();
    return null;
  }
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.iv }, t.deviceKey, t.sealedKey));
  } catch {
    await forgetDevice();
    return null;
  }
}

/** Extends the remembered period after a successful automatic sign-in. */
export async function extendRemember(now = Date.now()): Promise<void> {
  try {
    const t = await readToken();
    if (t && isToken(t)) await writeToken({ ...t, expiresAt: now + REMEMBER_DAYS * DAY_MS });
  } catch {
    /* not critical */
  }
}

export async function rememberStatus(): Promise<RememberStatus | null> {
  try {
    const t = await readToken();
    return t && isToken(t) && Date.now() < t.expiresAt ? { login: t.login, createdAt: t.createdAt, expiresAt: t.expiresAt } : null;
  } catch {
    return null;
  }
}

/* ---------------- The checkbox's last state ---------------- */

export function loadRememberChoice(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveRememberChoice(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}
