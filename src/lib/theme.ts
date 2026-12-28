import { useSyncExternalStore } from 'react';
import { savedCustomColors } from './appearance';

/** Colour themes: the original warm beige (light) and a warm espresso dark theme built from the same brand colours. */
export type ThemeId = 'beige' | 'dark';

export const THEMES: { id: ThemeId; label: string }[] = [
  { id: 'beige', label: 'Світла' },
  { id: 'dark', label: 'Темна' },
];

const STORAGE_KEY = 'crm-theme';

/** Browser chrome colour (mobile address bar) for each theme — matches --color-brand-bg. */
const META_COLOR: Record<ThemeId, string> = { beige: '#F7F4EF', dark: '#191614' };

const listeners = new Set<() => void>();

/**
 * Saved choice wins. 'light' was the cool white theme of an earlier version — it maps to the beige light theme.
 * Without a saved choice the default stays beige (the look the shop is used to).
 */
export function parseTheme(saved: string | null): ThemeId {
  return saved === 'dark' ? 'dark' : 'beige';
}

function readTheme(): ThemeId {
  try {
    return parseTheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'beige'; // storage unavailable
  }
}

let current: ThemeId = readTheme();

function apply(theme: ThemeId) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', savedCustomColors()[theme]?.bg ?? META_COLOR[theme]);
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
