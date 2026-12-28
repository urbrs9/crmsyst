import { useSyncExternalStore } from 'react';
import type { ThemeId } from './theme';

/* ======================================================================
 * Appearance: user colours per theme (Settings → «Вигляд»)
 *
 * Custom values override the standard CSS variables of the chosen theme via a
 * <style id="lavka-custom-colors"> element. The CSS text is also cached in
 * localStorage so public/theme-init.js can inject it before the first paint.
 * ==================================================================== */

export type ColorKey = 'accent' | 'bg' | 'card' | 'sidebar' | 'icon' | 'text';
export type Palette = Record<ColorKey, string>;
export type CustomColors = Partial<Record<ThemeId, Partial<Palette>>>;

export const COLOR_FIELDS: { key: ColorKey; label: string; hint: string }[] = [
  { key: 'accent', label: 'Акцент', hint: 'Кнопки, активні пункти, бейджі' },
  { key: 'bg', label: 'Фон сторінки', hint: 'Основне тло програми' },
  { key: 'card', label: 'Фон секцій і карток', hint: 'Картки, таблиці, блоки' },
  { key: 'sidebar', label: 'Фон бокового меню', hint: 'Панель зліва' },
  { key: 'icon', label: 'Колір іконок', hint: 'Іконки й допоміжні акценти' },
  { key: 'text', label: 'Колір тексту', hint: 'Заголовки й основний текст' },
];

/** The standard Lavka colours (same values as src/index.css). */
export const DEFAULT_COLORS: Record<ThemeId, Palette> = {
  beige: { accent: '#7E3341', bg: '#F9F6F1', card: '#F0E8DE', sidebar: '#E4D7C9', icon: '#A4907C', text: '#2C2623' },
  dark: { accent: '#9C4152', bg: '#191614', card: '#241F1C', sidebar: '#110E0D', icon: '#DCCAB7', text: '#EEE6DC' },
};

export interface Preset {
  id: string;
  label: string;
  colors: Record<ThemeId, Palette>;
}

/** Ready-made sets, each tuned for both themes (white on the accent and text on every surface ≥ 4.5:1). */
export const PRESETS: Preset[] = [
  { id: 'lavka', label: 'Lavka (за замовчуванням)', colors: DEFAULT_COLORS },
  {
    id: 'olive',
    label: 'Оливка',
    colors: {
      beige: { accent: '#4F5D2F', bg: '#F6F5EE', card: '#E9E8DA', sidebar: '#DCDBC6', icon: '#7F8761', text: '#262A1E' },
      dark: { accent: '#5E6E38', bg: '#161812', card: '#20231A', sidebar: '#0F110C', icon: '#C9CFAE', text: '#E9EBDD' },
    },
  },
  {
    id: 'graphite',
    label: 'Графіт',
    colors: {
      beige: { accent: '#3B4656', bg: '#F5F6F7', card: '#E8EAED', sidebar: '#DADDE2', icon: '#7A8494', text: '#22262C' },
      dark: { accent: '#4A5A70', bg: '#141619', card: '#1E2125', sidebar: '#0D0F11', icon: '#B9C2CF', text: '#E6E9ED' },
    },
  },
  {
    id: 'sea',
    label: 'Море',
    colors: {
      beige: { accent: '#1F5F66', bg: '#F3F7F7', card: '#E2ECEC', sidebar: '#D2E1E1', icon: '#6B8E91', text: '#1D2B2D' },
      dark: { accent: '#26717A', bg: '#121819', card: '#1A2224', sidebar: '#0C1112', icon: '#A9CDD0', text: '#E2EDEE' },
    },
  },
  {
    id: 'plum',
    label: 'Слива',
    colors: {
      beige: { accent: '#5E3463', bg: '#F8F5F7', card: '#EDE5EB', sidebar: '#E1D5DE', icon: '#93788F', text: '#2B2230' },
      dark: { accent: '#74437A', bg: '#18141A', card: '#221C24', sidebar: '#100D11', icon: '#D3BFD0', text: '#EEE6EE' },
    },
  },
];

/** Curated swatches per field (both themes): picking from here keeps the look coherent. */
export const SWATCHES: Record<ThemeId, Record<ColorKey, string[]>> = {
  beige: {
    accent: ['#7E3341', '#9A2E3A', '#5E3463', '#3B4656', '#1F5F66', '#4F5D2F', '#7A4A1E', '#2E3A59'],
    bg: ['#F9F6F1', '#FBF9F5', '#F6F5EE', '#F5F6F7', '#F3F7F7', '#F8F5F7', '#FFFFFF', '#F4EFE6'],
    card: ['#F0E8DE', '#F3EDE5', '#E9E8DA', '#E8EAED', '#E2ECEC', '#EDE5EB', '#FFFFFF', '#EAE2D6'],
    sidebar: ['#E4D7C9', '#E8DDD1', '#DCDBC6', '#DADDE2', '#D2E1E1', '#E1D5DE', '#EFE8DF', '#D9CBBB'],
    icon: ['#A4907C', '#8C7A68', '#7F8761', '#7A8494', '#6B8E91', '#93788F', '#7E3341', '#6E6259'],
    text: ['#2C2623', '#1F1B19', '#262A1E', '#22262C', '#1D2B2D', '#2B2230', '#000000', '#3A322D'],
  },
  dark: {
    accent: ['#9C4152', '#A8434F', '#74437A', '#4A5A70', '#26717A', '#5E6E38', '#8A5A2B', '#3F4E7A'],
    bg: ['#191614', '#141210', '#161812', '#141619', '#121819', '#18141A', '#0F0F0F', '#1D1A17'],
    card: ['#241F1C', '#2A2420', '#20231A', '#1E2125', '#1A2224', '#221C24', '#1A1A1A', '#2B2622'],
    sidebar: ['#110E0D', '#0C0A09', '#0F110C', '#0D0F11', '#0C1112', '#100D11', '#000000', '#16120F'],
    icon: ['#DCCAB7', '#C8B6A6', '#C9CFAE', '#B9C2CF', '#A9CDD0', '#D3BFD0', '#E8A3AF', '#BFB3A8'],
    text: ['#EEE6DC', '#F5F0EA', '#E9EBDD', '#E6E9ED', '#E2EDEE', '#EEE6EE', '#FFFFFF', '#D9D0C6'],
  },
};

/* ---------------- Colour maths ---------------- */

export const HEX_RE = /^#[0-9a-f]{6}$/i;

/** "#abc" / "abc" / "#AABBCC" → "#AABBCC"; anything else → null. */
export function normalizeHex(raw: string): string | null {
  let t = raw.trim().replace(/^#?/, '#');
  if (/^#[0-9a-f]{3}$/i.test(t)) t = '#' + t.slice(1).split('').map(c => c + c).join('');
  return HEX_RE.test(t) ? t.toUpperCase() : null;
}

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();

/** `amount` of `b` mixed into `a` (0 = a, 1 = b), in sRGB. */
export function mix(a: string, b: string, amount: number): string {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * amount));
}

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Smallest change of `fg` towards black or white (whichever helps) that reaches `target` against `bg`.
 * With `keep` = 'bg-light' the colour is only darkened (used for the accent under white text).
 */
export function fixContrast(fg: string, bg: string, target = 4.5, direction?: 'darker' | 'lighter'): string {
  if (contrast(fg, bg) >= target) return fg;
  const dir = direction ?? (luminance(bg) > 0.18 ? 'darker' : 'lighter');
  const to = dir === 'darker' ? '#000000' : '#FFFFFF';
  for (let i = 1; i <= 100; i++) {
    const c = mix(fg, to, i / 100);
    if (contrast(c, bg) >= target) return c;
  }
  return to;
}

export const MIN_CONTRAST = 4.5;

export interface ContrastIssue {
  id: string;
  label: string;
  ratio: number;
  /** Colours to apply to fix it. */
  fix: Partial<Palette>;
}

/** Pairs that must be readable: text on page/cards/menu, white text on the accent. */
export function contrastIssues(p: Palette): ContrastIssue[] {
  const out: ContrastIssue[] = [];
  const surfaces: [ColorKey, string][] = [['bg', 'фоні сторінки'], ['card', 'фоні карток'], ['sidebar', 'фоні меню']];
  for (const [k, where] of surfaces) {
    const r = contrast(p.text, p[k]);
    if (r < MIN_CONTRAST) {
      // Fix the text against the hardest of the three surfaces, so one fix covers all.
      const worst = surfaces.map(([s]) => p[s]).sort((a, b) => contrast(p.text, a) - contrast(p.text, b))[0];
      out.push({ id: `text-${k}`, label: `Текст на ${where}`, ratio: r, fix: { text: fixContrast(p.text, worst) } });
    }
  }
  const w = contrast('#FFFFFF', p.accent);
  if (w < MIN_CONTRAST) out.push({ id: 'accent', label: 'Білий текст на акценті', ratio: w, fix: { accent: fixContrast(p.accent, '#FFFFFF', MIN_CONTRAST, 'darker') } });
  return out;
}

/* ---------------- CSS ---------------- */

export const fullPalette = (theme: ThemeId, custom?: Partial<Palette>): Palette => ({ ...DEFAULT_COLORS[theme], ...(custom ?? {}) });

/** CSS variables for one theme: only fields that differ from the standard set (plus what derives from them). */
function themeVars(theme: ThemeId, custom: Partial<Palette>): string[] {
  const d = DEFAULT_COLORS[theme];
  const p = fullPalette(theme, custom);
  const changed = (k: ColorKey) => custom[k] !== undefined && custom[k]!.toUpperCase() !== d[k].toUpperCase();
  const dark = theme === 'dark';
  const v: string[] = [];
  if (changed('accent')) {
    v.push(
      `--color-brand-primary:${p.accent}`,
      `--color-brand-primary-dark:${dark ? mix(p.accent, '#FFFFFF', 0.12) : mix(p.accent, '#000000', 0.2)}`,
      `--color-brand-wine:${dark ? mix(p.accent, '#000000', 0.08) : p.accent}`,
      `--color-brand-wine-deep:${mix(p.accent, '#000000', dark ? 0.6 : 0.38)}`,
      `--color-brand-rose:${dark ? mix(p.accent, '#000000', 0.25) : mix(p.accent, '#FFFFFF', 0.5)}`,
      `--color-brand-wine-ink:${dark ? fixContrast(mix(p.accent, '#FFFFFF', 0.55), p.card, MIN_CONTRAST, 'lighter') : fixContrast(p.accent, p.card, MIN_CONTRAST, 'darker')}`
    );
  }
  if (changed('bg')) v.push(`--color-brand-bg:${p.bg}`);
  if (changed('card')) {
    const raised = dark ? mix(p.card, '#FFFFFF', 0.04) : mix(p.card, '#FFFFFF', 0.72);
    v.push(`--color-surface-card:${p.card}`, `--color-brand-card:${raised}`, `--color-glass:color-mix(in oklab, ${raised} ${dark ? 66 : 62}%, transparent)`);
    if (dark) v.push(`--color-white:${mix(p.card, '#FFFFFF', 0.06)}`);
  }
  if (changed('sidebar')) v.push(`--color-surface-sidebar:${p.sidebar}`);
  if (changed('icon')) {
    v.push(`--color-brand-accent-dark:${p.icon}`, `--color-brand-accent:${dark ? mix(p.icon, '#000000', 0.1) : mix(p.icon, '#FFFFFF', 0.35)}`);
    if (!dark) v.push(`--color-surface-edge:color-mix(in oklab, ${p.icon} 24%, transparent)`);
  }
  if (changed('text')) v.push(`--color-brand-text:${p.text}`);
  return v;
}

export function buildCustomCss(custom: CustomColors): string {
  return (['beige', 'dark'] as ThemeId[])
    .map(t => {
      const vars = themeVars(t, custom[t] ?? {});
      // html:root[...] outranks both @theme (:root) and :root[data-theme="dark"] in index.css.
      return vars.length ? `html:root[data-theme="${t}"]{${vars.join(';')}}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

/* ---------------- Storage & live state ---------------- */

const KEY = 'crm-theme-custom';
/** Read by public/theme-init.js before the app loads. */
const CSS_KEY = 'crm-theme-custom-css';
const STYLE_ID = 'lavka-custom-colors';

function sanitize(raw: unknown): CustomColors {
  const out: CustomColors = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const t of ['beige', 'dark'] as ThemeId[]) {
    const src = (raw as Record<string, unknown>)[t];
    if (!src || typeof src !== 'object') continue;
    const pal: Partial<Palette> = {};
    for (const { key } of COLOR_FIELDS) {
      const v = (src as Record<string, unknown>)[key];
      const hex = typeof v === 'string' ? normalizeHex(v) : null;
      if (hex) pal[key] = hex;
    }
    if (Object.keys(pal).length) out[t] = pal;
  }
  return out;
}

export function loadCustomColors(): CustomColors {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return {};
  }
}

let saved: CustomColors = loadCustomColors();
let version = 0;
const listeners = new Set<() => void>();

/** Puts the colours on the page (preview or saved) without storing them. */
export function previewCustomColors(custom: CustomColors) {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  // Keep it last so it wins over styles injected later (e.g. by the dev server).
  else if (el !== document.head.lastElementChild) document.head.appendChild(el);
  el.textContent = buildCustomCss(custom);
  version++;
  listeners.forEach(l => l());
}

export function saveCustomColors(custom: CustomColors) {
  saved = sanitize(custom);
  try {
    if (Object.keys(saved).length) {
      localStorage.setItem(KEY, JSON.stringify(saved));
      localStorage.setItem(CSS_KEY, buildCustomCss(saved));
    } else {
      localStorage.removeItem(KEY);
      localStorage.removeItem(CSS_KEY);
    }
  } catch {
    /* storage unavailable: colours apply for this session only */
  }
  previewCustomColors(saved);
}

export const savedCustomColors = () => saved;
export const revertCustomColors = () => previewCustomColors(saved);

// Apply on load (theme-init.js already did it before paint; this keeps the element last and current).
if (typeof document !== 'undefined') previewCustomColors(saved);

/** Changes whenever the applied colours change (charts re-read their CSS colours). */
export function useColorsVersion(): number {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => version
  );
}
