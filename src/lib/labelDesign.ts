import type { Product, ProductVariant } from '../types/store';
import { productPricing } from './inventory';
import { formatCurrency } from './utils';

/** What the label shows. Saved in localStorage so the setup survives reloads. */
export interface LabelDesign {
  showStoreName: boolean;
  /** Custom text instead of the store name; empty = use data.store.name. */
  storeNameText: string;
  showProductName: boolean;
  showVariant: boolean; // size · colour
  showSku: boolean;
  showPrice: boolean;
  /** 'final' = selling price after the active discount; 'retail' = regular price. */
  priceMode: 'final' | 'retail';
  /** With 'final' and an active discount: also print the regular price struck through. */
  showOldPrice: boolean;
  showBarcode: boolean;
  /** Digits under the bars. */
  showBarcodeDigits: boolean;
}

export const DEFAULT_LABEL_DESIGN: LabelDesign = {
  showStoreName: true,
  storeNameText: '',
  showProductName: true,
  showVariant: true,
  showSku: false,
  showPrice: true,
  priceMode: 'final',
  showOldPrice: true,
  showBarcode: true,
  showBarcodeDigits: true,
};

const KEY = 'crm_label_design';
const STORE_NAME_MAX = 40;

export function loadLabelDesign(): LabelDesign {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LabelDesign> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_LABEL_DESIGN };
    const bool = (k: keyof LabelDesign) => (typeof raw[k] === 'boolean' ? (raw[k] as boolean) : (DEFAULT_LABEL_DESIGN[k] as boolean));
    return {
      showStoreName: bool('showStoreName'),
      storeNameText: typeof raw.storeNameText === 'string' ? raw.storeNameText.slice(0, STORE_NAME_MAX) : '',
      showProductName: bool('showProductName'),
      showVariant: bool('showVariant'),
      showSku: bool('showSku'),
      showPrice: bool('showPrice'),
      priceMode: raw.priceMode === 'retail' ? 'retail' : 'final',
      showOldPrice: bool('showOldPrice'),
      showBarcode: bool('showBarcode'),
      showBarcodeDigits: bool('showBarcodeDigits'),
    };
  } catch {
    return { ...DEFAULT_LABEL_DESIGN };
  }
}

export function saveLabelDesign(d: LabelDesign) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage unavailable — the design still applies for this session */
  }
}

export { STORE_NAME_MAX };

/** Fully resolved label: only the parts to print, never undefined/NaN/empty strings. */
export interface LabelContent {
  storeName?: string;
  productName?: string;
  details?: string;
  price?: string;
  oldPrice?: string;
  barcode?: string;
  barcodeDigits: boolean;
}

export interface LabelSource {
  product: Pick<Product, 'name' | 'sku' | 'retailPrice' | 'discountPercent' | 'costPrice'>;
  variant?: Pick<ProductVariant, 'size' | 'color' | 'barcode'>;
  storeName?: string;
}

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Single source of truth for the preview and the printout. */
export function buildLabelContent(design: LabelDesign, src: LabelSource): LabelContent {
  const out: LabelContent = { barcodeDigits: design.showBarcodeDigits };

  if (design.showStoreName) {
    const name = clean(design.storeNameText) || clean(src.storeName);
    if (name) out.storeName = name.slice(0, STORE_NAME_MAX);
  }
  if (design.showProductName) {
    const name = clean(src.product.name);
    if (name) out.productName = name;
  }
  const details: string[] = [];
  if (design.showVariant && src.variant) details.push(...[clean(src.variant.size), clean(src.variant.color)].filter(Boolean));
  if (design.showSku && clean(src.product.sku)) details.push(clean(src.product.sku));
  if (details.length) out.details = details.join(' · ');

  if (design.showPrice) {
    const retail = Number(src.product.retailPrice);
    if (Number.isFinite(retail) && retail > 0) {
      const pricing = productPricing({ ...src.product, retailPrice: retail } as Product);
      if (design.priceMode === 'retail') out.price = formatCurrency(retail);
      else {
        out.price = formatCurrency(pricing.finalPrice);
        if (design.showOldPrice && pricing.discountAmount > 0) out.oldPrice = formatCurrency(retail);
      }
    }
  }
  if (design.showBarcode) {
    const code = clean(src.variant?.barcode);
    if (code) out.barcode = code;
  }
  return out;
}

/** True when the label would print nothing at all. */
export const isEmptyLabel = (c: LabelContent) => !c.storeName && !c.productName && !c.details && !c.price && !c.barcode;

/** Whether at least one element is switched on. */
export const anyElementOn = (d: LabelDesign) => d.showStoreName || d.showProductName || d.showVariant || d.showSku || d.showPrice || d.showBarcode;
