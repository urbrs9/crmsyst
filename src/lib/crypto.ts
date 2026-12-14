import { InsecureContextError, hasWebCrypto } from './auth';

/** Small WebCrypto helpers shared by the vault and the photo store (AES-GCM 256, PBKDF2-SHA-256). */

export const PBKDF2_ITERATIONS = 310_000;

export function toB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  if (!hasWebCrypto()) throw new InsecureContextError();
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Key-encryption key from a secret (password or recovery key). */
export async function deriveKek(secret: string, salt: Uint8Array<ArrayBuffer>, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  if (!hasWebCrypto()) throw new InsecureContextError();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export interface Sealed {
  iv: string;
  ct: string;
}

export async function seal(key: CryptoKey, plain: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

/** Throws on a wrong key or tampered data (AES-GCM authenticates the content). */
export async function open(key: CryptoKey, sealed: Sealed): Promise<Uint8Array<ArrayBuffer>> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) }, key, fromB64(sealed.ct));
  return new Uint8Array(plain);
}

export const sealText = (key: CryptoKey, text: string) => seal(key, new TextEncoder().encode(text));
export const openText = async (key: CryptoKey, sealed: Sealed) => new TextDecoder().decode(await open(key, sealed));

/** A fresh random data key; raw bytes are kept so the key can be re-wrapped (password change, recovery). */
export async function newDataKey(): Promise<{ key: CryptoKey; raw: Uint8Array<ArrayBuffer> }> {
  const raw = randomBytes(32);
  return { key: await importDataKey(raw), raw };
}

export const importDataKey = (raw: Uint8Array<ArrayBuffer>) =>
  crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
}
