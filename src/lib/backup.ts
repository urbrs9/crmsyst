import type { AppData } from '../types/store';
import { parseStoredData } from './persistence';
import { InsecureContextError, hasWebCrypto } from './auth';
import { loadLabelDesign, type LabelDesign } from './labelDesign';

export const BACKUP_FORMAT = 'crm-pos-backup';
export const ENCRYPTED_FORMAT = 'crm-pos-backup-encrypted';
/** 2: birthdays, payment parts, gift certificates, subcategories. Older apps refuse v2 files instead of silently dropping that data. */
export const BACKUP_VERSION = 2;
/** Larger files are refused before parsing (photos in base64 are the usual bulk). */
export const MAX_BACKUP_BYTES = 60 * 1024 * 1024;
export const BACKUP_PASSWORD_MIN = 8;
const PBKDF2_ITERATIONS = 250_000;

export class BackupError extends Error {}

export interface BackupCounts {
  products: number;
  variants: number;
  barcodes: number;
  customers: number;
  sales: number;
  certificates: number;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  app: 'crmsyst';
  createdAt: string;
  storeName: string;
  counts: BackupCounts;
  /** The whole store database. The active session is never included. */
  data: AppData;
  extras: { labelDesign?: LabelDesign };
}

export interface EncryptedBackupFile {
  format: typeof ENCRYPTED_FORMAT;
  version: number;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  /** Base64 AES-GCM ciphertext of the BackupFile JSON. */
  data: string;
}

export function countData(d: AppData): BackupCounts {
  const variants = d.products.flatMap(p => p.variants);
  return {
    products: d.products.length,
    variants: variants.length,
    barcodes: variants.filter(v => v.barcode).length,
    customers: d.customers.length,
    sales: d.sales.length,
    certificates: d.certificates.length,
  };
}

export function buildBackup(data: AppData, now = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'crmsyst',
    createdAt: now.toISOString(),
    storeName: data.store?.name ?? '',
    counts: countData(data),
    data: { ...data, currentUser: null },
    extras: { labelDesign: loadLabelDesign() },
  };
}

/* ---------------- Encryption (PBKDF2 → AES-GCM 256) ---------------- */

function toB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(backup: BackupFile, password: string): Promise<EncryptedBackupFile> {
  if (!hasWebCrypto()) throw new InsecureContextError();
  if (password.length < BACKUP_PASSWORD_MIN) throw new BackupError(`Пароль для бекапу — щонайменше ${BACKUP_PASSWORD_MIN} символів`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup)));
  return {
    format: ENCRYPTED_FORMAT,
    version: BACKUP_VERSION,
    createdAt: backup.createdAt,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt: toB64(salt) },
    cipher: { name: 'AES-GCM', iv: toB64(iv) },
    data: toB64(new Uint8Array(cipher)),
  };
}

/** Throws BackupError on a wrong password or a tampered file (AES-GCM authenticates the content). */
export async function decryptBackup(env: EncryptedBackupFile, password: string): Promise<unknown> {
  if (!hasWebCrypto()) throw new InsecureContextError();
  let plain: ArrayBuffer;
  try {
    const key = await deriveKey(password, fromB64(env.kdf.salt), env.kdf.iterations);
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.cipher.iv) }, key, fromB64(env.data));
  } catch {
    throw new BackupError('Невірний пароль або файл пошкоджено');
  }
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new BackupError('Файл розшифровано, але вміст пошкоджено');
  }
}

/* ---------------- Reading & validation ---------------- */

export type ParsedFile = { kind: 'plain'; raw: unknown } | { kind: 'encrypted'; envelope: EncryptedBackupFile };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Recognises the file type without trusting its content. */
export function parseBackupText(text: string): ParsedFile {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('Файл завеликий для бекапу Lavka');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupError('Це не JSON-файл або його пошкоджено');
  }
  if (!isObj(json)) throw new BackupError('Невідомий формат файлу');
  if (json.format === ENCRYPTED_FORMAT) {
    const kdf = json.kdf, cipher = json.cipher;
    const ok =
      isObj(kdf) && kdf.name === 'PBKDF2' && kdf.hash === 'SHA-256' && typeof kdf.salt === 'string' &&
      Number.isInteger(kdf.iterations) && (kdf.iterations as number) >= 10_000 && (kdf.iterations as number) <= 5_000_000 &&
      isObj(cipher) && cipher.name === 'AES-GCM' && typeof cipher.iv === 'string' && typeof json.data === 'string';
    if (!ok) throw new BackupError('Зашифрований файл пошкоджено');
    return { kind: 'encrypted', envelope: json as unknown as EncryptedBackupFile };
  }
  return { kind: 'plain', raw: json };
}

export interface ValidatedBackup {
  data: AppData;
  createdAt: string | null;
  storeName: string;
  counts: BackupCounts;
  labelDesign?: LabelDesign;
  /** Things the repair step dropped (e.g. broken records). */
  warnings: string[];
}

/**
 * Validates and repairs a backup before anything is saved: the same normaliser as localStorage loading
 * fixes/drops broken records; a backup without a store or an owner account is refused.
 */
export function validateBackup(raw: unknown): ValidatedBackup {
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) throw new BackupError('Це не файл резервної копії Lavka');
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) throw new BackupError('Бекап створено новішою версією CRM — оновіть застосунок');
  if (!isObj(raw.data)) throw new BackupError('У бекапі немає даних магазину');
  const src = raw.data;
  for (const k of ['products', 'sales'] as const) if (src[k] !== undefined && !Array.isArray(src[k])) throw new BackupError(`Пошкоджено розділ «${k}»`);

  const repaired = parseStoredData(JSON.stringify({ ...src, currentUser: null }));
  if (!repaired.store) throw new BackupError('У бекапі немає профілю магазину');
  if (!repaired.user) throw new BackupError('У бекапі немає облікового запису власника');

  const warnings: string[] = [];
  const before = (k: string) => (Array.isArray(src[k]) ? (src[k] as unknown[]).length : 0);
  const dropped = (k: 'products' | 'customers' | 'sales', label: string) => {
    const n = before(k) - repaired[k].length;
    if (n > 0) warnings.push(`Пропущено пошкоджених записів (${label}): ${n}`);
  };
  dropped('products', 'товари');
  dropped('customers', 'клієнти');
  dropped('sales', 'чеки');
  const certsBefore = Array.isArray(src.certificates) ? (src.certificates as unknown[]).length : 0;
  if (certsBefore > repaired.certificates.length) warnings.push(`Пропущено пошкоджених записів (сертифікати): ${certsBefore - repaired.certificates.length}`);

  const extras = isObj(raw.extras) ? raw.extras : {};
  return {
    data: repaired,
    createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : null,
    storeName: repaired.store.name,
    counts: countData(repaired),
    labelDesign: isObj(extras.labelDesign) ? (extras.labelDesign as unknown as LabelDesign) : undefined,
    warnings,
  };
}
