import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

let defaultCurrency = 'UAH';
const formatters = new Map<string, Intl.NumberFormat>();

/** Sets the currency used by formatCurrency when none is passed (the store's currency). */
export function setDefaultCurrency(code: string | undefined) {
  defaultCurrency = code || 'UAH';
}

export function formatCurrency(amount: number, currency: string = defaultCurrency) {
  let f = formatters.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat('uk-UA', { style: 'currency', currency });
    } catch {
      f = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' });
    }
    formatters.set(currency, f);
  }
  return f.format(Number.isFinite(amount) ? amount : 0);
}

export function generateId() {
  return Math.random().toString(36).substring(2, 9);
}
