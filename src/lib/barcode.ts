import type { Product, ProductVariant } from '../types/store';

/**
 * Generated codes use the GS1 "restricted circulation" prefix 20–29 (in-store numbers),
 * so they never collide with real manufacturer EAN-13 codes printed on factory labels.
 */
const INTERNAL_PREFIX = '20';

export type BarcodeFormat = 'EAN13' | 'EAN8' | 'UPC' | 'CODE128';

/** GS1 check digit for the given digits (without the check digit). */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  // Weights 3,1,3,1… from the rightmost digit of the body.
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

const hasValidCheckDigit = (code: string) => gs1CheckDigit(code.slice(0, -1)) === Number(code[code.length - 1]);

export const normalizeBarcode = (raw: string) => raw.replace(/\s+/g, '').trim();

/** Detects the symbology for rendering. Numeric codes with a wrong check digit fall back to CODE128. */
export function detectFormat(code: string): BarcodeFormat {
  if (/^\d{13}$/.test(code) && hasValidCheckDigit(code)) return 'EAN13';
  if (/^\d{8}$/.test(code) && hasValidCheckDigit(code)) return 'EAN8';
  if (/^\d{12}$/.test(code) && hasValidCheckDigit(code)) return 'UPC';
  return 'CODE128';
}

/** Returns a Ukrainian error message or null. Empty is valid (variant without a barcode). */
export function validateBarcode(raw: string): string | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  if (/^\d+$/.test(code) && [8, 12, 13].includes(code.length) && !hasValidCheckDigit(code)) {
    return `Невірна контрольна цифра — очікується ${gs1CheckDigit(code.slice(0, -1))}`;
  }
  if (!/^[\x21-\x7E]+$/.test(code)) return 'Лише латинські літери, цифри та символи без пробілів';
  if (code.length < 4 || code.length > 32) return 'Довжина коду — від 4 до 32 символів';
  return null;
}

/** All barcodes in stock, optionally ignoring some variants (e.g. the ones being edited). */
export function collectBarcodes(products: Product[], excludeVariantIds: Iterable<string> = []): Set<string> {
  const skip = new Set(excludeVariantIds);
  const set = new Set<string>();
  for (const p of products) for (const v of p.variants) if (v.barcode && !skip.has(v.id)) set.add(v.barcode);
  return set;
}

/** A new valid EAN-13 (prefix 20) that is not in `taken`. The set is updated so batch generation stays unique. */
export function generateEan13(taken: Set<string>, random: () => number = Math.random): string {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let body = INTERNAL_PREFIX;
    while (body.length < 12) body += Math.floor(random() * 10);
    const code = body + gs1CheckDigit(body);
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
  // 10^10 combinations: practically unreachable, but never loop forever.
  throw new Error('Не вдалося згенерувати унікальний штрихкод');
}

export interface BarcodeHit {
  product: Product;
  variant: ProductVariant;
}

/** Exact lookup used by scanners (inventory search, POS): code + Enter → the variant. */
export function findByBarcode(products: Product[], raw: string): BarcodeHit | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  for (const product of products) {
    const variant = product.variants.find(v => v.barcode === code);
    if (variant) return { product, variant };
  }
  return null;
}

/**
 * Errors for the variants being edited: invalid format, used by another product (`takenElsewhere`),
 * or repeated within the same form. Keyed by variant id.
 */
export function variantBarcodeErrors(variants: ProductVariant[], takenElsewhere: Set<string>): Map<string, string> {
  const errors = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const v of variants) {
    const code = normalizeBarcode(v.barcode ?? '');
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  for (const v of variants) {
    const code = normalizeBarcode(v.barcode ?? '');
    if (!code) continue;
    const formatError = validateBarcode(code);
    if (formatError) errors.set(v.id, formatError);
    else if (takenElsewhere.has(code)) errors.set(v.id, 'Цей код уже має інший товар на складі');
    else if ((counts.get(code) ?? 0) > 1) errors.set(v.id, 'Код повторюється в іншому варіанті');
  }
  return errors;
}

/** Barcode coverage of a product: how many variants have a code. */
export const barcodeCoverage = (p: Product) => ({ withCode: p.variants.filter(v => v.barcode).length, total: p.variants.length });
