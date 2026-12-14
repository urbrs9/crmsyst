import { useSyncExternalStore } from 'react';

/** Colour themes: the original warm beige and a cool, neutral light theme. */
export type ThemeId = 'beige' | 'light';

export const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'beige', label: 'Бежева', swatch: '#C8B6A6' },
  { id: 'light', label: 'Світла', swatch: '#5B61E0' },
];

const STORAGE_KEY = 'crm-theme';

/** Browser chrome colour (mobile address bar) for each theme — matches --color-brand-bg. */
const META_COLOR: Record<ThemeId, string> = { beige: '#F7F4EF', light: '#F5F6F8' };

const listeners = new Set<() => void>();

function readTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'beige' || saved === 'light') return saved;
  } catch {
    /* storage unavailable — fall back to default */
  }
  return 'beige';
}

let current: ThemeId = readTheme();

function apply(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[theme]);
}

apply(current);

export function setTheme(theme: ThemeId) {
  current = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* ignore */
  }
  apply(theme);
  listeners.forEach(l => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): ThemeId {
  return useSyncExternalStore(subscribe, () => current, () => current);
}
