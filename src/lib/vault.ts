import type { AppData, StoreProfile, UserAccount } from '../types/store';
import { normalizeRecoveryKey } from './auth';
import { files } from './storage';
import {
  PBKDF2_ITERATIONS, deriveKek, fromB64, importDataKey, newDataKey, open, openText, randomBytes, seal, sealText, toB64, type Sealed,
} from './crypto';
import { parseStoredData } from './persistence';

/**
 * The encrypted database ("vault").
 *
 *   data key (random AES-256) ── encrypts ──▶ the whole store database
 *   password      ──PBKDF2──▶ key that wraps the data key   (normal login)
 *   recovery key  ──PBKDF2──▶ key that wraps the data key   (forgot password)
 *
 * A wrong password simply fails to unwrap the data key, so login can't be bypassed by editing files,
 * and the file on disk is unreadable without the password or the recovery key.
 * Only `meta` (store name, owner name and login) is readable, for the login screen.
 */

export const VAULT_FILE = 'vault.json';
const FORMAT = 'crmsyst-vault';

export interface VaultMeta {
  store: Pick<StoreProfile, 'id' | 'name' | 'city' | 'currency'>;
  user: Pick<UserAccount, 'id' | 'name' | 'login' | 'isDemo' | 'createdAt'>;
}

interface Wrap {
  salt: string;
  iterations: number;
  key: Sealed;
}

export interface VaultFile {
  format: typeof FORMAT;
  version: 1;
  savedAt: string;
  meta: VaultMeta;
  password: Wrap;
  recovery: Wrap | null;
  data: Sealed;
}

/** An unlocked vault: the data key lives only in memory, never on disk in plain form. */
export interface VaultSession {
  dataKey: CryptoKey;
  rawKey: Uint8Array<ArrayBuffer>;
  file: VaultFile;
}

export class VaultError extends Error {}

export function metaOf(data: AppData): VaultMeta {
  const s = data.store!;
  const u = data.user!;
  return {
    store: { id: s.id, name: s.name, city: s.city, currency: s.currency },
    user: { id: u.id, name: u.name, login: u.login, isDemo: u.isDemo, createdAt: u.createdAt },
  };
}

/** What the app shows before login: store and owner names only, no business data. */
export function lockedView(meta: VaultMeta): AppData {
  return {
    store: { ...meta.store, address: '', taxRate: 20, commissionRate: 0 },
    user: { ...meta.user },
    currentUser: null,
    products: [],
    customers: [],
    sales: [],
    certificates: [],
    sessions: [],
  };
}

async function wrapKey(raw: Uint8Array<ArrayBuffer>, secret: string): Promise<Wrap> {
  const salt = randomBytes(16);
  const kek = await deriveKek(secret, salt, PBKDF2_ITERATIONS);
  return { salt: toB64(salt), iterations: PBKDF2_ITERATIONS, key: await seal(kek, raw) };
}

async function unwrapKey(w: Wrap, secret: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const kek = await deriveKek(secret, fromB64(w.salt), w.iterations);
    return await open(kek, w.key);
  } catch {
    return null; // wrong secret
  }
}

const serialize = (data: AppData) => JSON.stringify({ ...data, currentUser: null });

function isVaultFile(v: unknown): v is VaultFile {
  const f = v as VaultFile;
  return !!f && f.format === FORMAT && !!f.meta?.user?.login && !!f.password?.key && !!f.data?.ct;
}

/* ---------------- Reading ---------------- */

export async function readVault(): Promise<VaultFile | null> {
  const fs = files();
  for (const name of [VAULT_FILE, `${VAULT_FILE}.bak`]) {
    const text = await fs.read(name);
    if (!text) continue;
    try {
      const parsed = JSON.parse(text);
      if (isVaultFile(parsed)) return parsed;
    } catch {
      /* damaged main file → fall back to the previous copy */
    }
  }
  return null;
}

async function openSession(file: VaultFile, raw: Uint8Array<ArrayBuffer>): Promise<{ session: VaultSession; data: AppData }> {
  const dataKey = await importDataKey(raw);
  let json: string;
  try {
    json = await openText(dataKey, file.data);
  } catch {
    throw new VaultError('Файл даних пошкоджено. Відновіть дані з резервної копії.');
  }
  return { session: { dataKey, rawKey: raw, file }, data: parseStoredData(json) };
}

/** null = wrong password. */
export async function unlockWithPassword(file: VaultFile, password: string) {
  const raw = await unwrapKey(file.password, password);
  return raw ? openSession(file, raw) : null;
}

/** Opens the vault with a data key kept by "Remember me" (see lib/remember.ts). null = the key doesn't fit this vault. */
export async function unlockWithDataKey(file: VaultFile, raw: Uint8Array<ArrayBuffer>) {
  try {
    return await openSession(file, raw);
  } catch {
    return null;
  }
}

/** null = wrong recovery key (or none set up). */
export async function unlockWithRecoveryKey(file: VaultFile, recoveryKey: string) {
  if (!file.recovery) return null;
  const raw = await unwrapKey(file.recovery, normalizeRecoveryKey(recoveryKey));
  return raw ? openSession(file, raw) : null;
}

/* ---------------- Writing ---------------- */

// One write at a time, in order: a slow disk never interleaves two saves.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

async function writeFile(file: VaultFile) {
  await files().write(VAULT_FILE, JSON.stringify(file));
}

export async function createVault(data: AppData, password: string, recoveryKey: string | null): Promise<VaultSession> {
  const { key, raw } = await newDataKey();
  const file: VaultFile = {
    format: FORMAT,
    version: 1,
    savedAt: new Date().toISOString(),
    meta: metaOf(data),
    password: await wrapKey(raw, password),
    recovery: recoveryKey ? await wrapKey(raw, normalizeRecoveryKey(recoveryKey)) : null,
    data: await sealText(key, serialize(data)),
  };
  await enqueue(() => writeFile(file));
  return { dataKey: key, rawKey: raw, file };
}

const AUTO_BACKUPS_KEEP = 14;

/**
 * Once a day the (already encrypted) database is copied to backups/vault-YYYY-MM-DD.json; the last 14 days are kept.
 * Photos are not copied here — the manual backup in Settings includes them.
 */
async function dailyCopy(file: VaultFile) {
  const fs = files();
  const day = file.savedAt.slice(0, 10);
  const existing = (await fs.list('backups')).filter(n => /^vault-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  if (existing.includes(`vault-${day}.json`)) return;
  await fs.write(`backups/vault-${day}.json`, JSON.stringify(file));
  for (const old of existing.slice(0, Math.max(0, existing.length + 1 - AUTO_BACKUPS_KEEP))) await fs.remove(`backups/${old}`);
}

export function saveVault(session: VaultSession, data: AppData): Promise<void> {
  return enqueue(async () => {
    session.file = {
      ...session.file,
      savedAt: new Date().toISOString(),
      meta: metaOf(data),
      data: await sealText(session.dataKey, serialize(data)),
    };
    await writeFile(session.file);
    await dailyCopy(session.file).catch(() => undefined);
  });
}

export function setVaultPassword(session: VaultSession, password: string): Promise<void> {
  return enqueue(async () => {
    session.file = { ...session.file, password: await wrapKey(session.rawKey, password) };
    await writeFile(session.file);
  });
}

export function setVaultRecoveryKey(session: VaultSession, recoveryKey: string): Promise<void> {
  return enqueue(async () => {
    session.file = { ...session.file, recovery: await wrapKey(session.rawKey, normalizeRecoveryKey(recoveryKey)) };
    await writeFile(session.file);
  });
}

export function deleteVault(): Promise<void> {
  return enqueue(async () => {
    const fs = files();
    await fs.remove(VAULT_FILE);
    await fs.remove(`${VAULT_FILE}.bak`);
    for (const name of await fs.list('photos')) await fs.remove(`photos/${name}`);
  });
}

/** Waits until every queued write has reached the disk. */
export const flushVault = () => enqueue(async () => undefined);
