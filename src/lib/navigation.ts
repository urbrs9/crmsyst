import { BookOpenText, ChartPie, ChartSpline, House, Settings2, ShoppingBag, Ticket, UsersRound, Warehouse, type LucideIcon } from 'lucide-react';

/** Every tab has a working page in App.tsx. */
export type TabId = 'dashboard' | 'forecasts' | 'sales' | 'certificates' | 'inventory' | 'customers' | 'settings' | 'help';

export interface NavLeaf {
  kind: 'item';
  id: TabId;
  label: string;
  icon: LucideIcon;
  /** Sidebar section this top-level entry starts (shown as a small label above it). */
  section?: string;
}

export interface NavGroup {
  kind: 'group';
  id: string;
  label: string;
  icon: LucideIcon;
  section?: string;
  /** Add new sub-pages here; they appear in the sidebar automatically. */
  children: NavLeaf[];
}

export type NavEntry = NavLeaf | NavGroup;

export const NAV: NavEntry[] = [
  {
    kind: 'group',
    id: 'analytics',
    label: 'Аналітика',
    icon: ChartPie,
    section: 'Головне',
    children: [
      { kind: 'item', id: 'dashboard', label: 'Огляд / Дашборд', icon: House },
      { kind: 'item', id: 'forecasts', label: 'Прогнози', icon: ChartSpline },
    ],
  },
  { kind: 'item', id: 'sales', label: 'Продажі', icon: ShoppingBag, section: 'Магазин' },
  { kind: 'item', id: 'certificates', label: 'Сертифікати', icon: Ticket },
  { kind: 'item', id: 'inventory', label: 'Склад та Ціни', icon: Warehouse },
  { kind: 'item', id: 'customers', label: 'Клієнти', icon: UsersRound },
  { kind: 'item', id: 'settings', label: 'Налаштування', icon: Settings2, section: 'Система' },
  { kind: 'item', id: 'help', label: 'Інструкції', icon: BookOpenText },
];

export const ALL_TABS: TabId[] = NAV.flatMap(e => (e.kind === 'group' ? e.children.map(c => c.id) : [e.id]));
export const DEFAULT_TAB: TabId = 'dashboard';
export const isTabId = (v: unknown): v is TabId => typeof v === 'string' && (ALL_TABS as string[]).includes(v);
export const groupContains = (g: NavGroup, tab: TabId) => g.children.some(c => c.id === tab);

/** Breadcrumb-style title for the header: "Аналітика / Прогнози". */
export function tabTitle(tab: TabId): string {
  for (const e of NAV) {
    if (e.kind === 'item' && e.id === tab) return e.label;
    if (e.kind === 'group') {
      const c = e.children.find(x => x.id === tab);
      if (c) return `${e.label} / ${c.label}`;
    }
  }
  return '';
}

/* ---------------- UI preferences (survive F5) ---------------- */

export interface UiPrefs {
  tab: TabId;
  /** Sidebar collapsed to icons; undefined = decide by screen width. */
  sidebarCollapsed?: boolean;
  /** Groups the user explicitly folded (groups are open by default). */
  foldedGroups: string[];
}

const UI_KEY = 'crm_ui_prefs';

export function loadUiPrefs(): UiPrefs {
  const fallback: UiPrefs = { tab: DEFAULT_TAB, foldedGroups: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(UI_KEY) ?? 'null') as Partial<UiPrefs> | null;
    if (!raw || typeof raw !== 'object') return fallback;
    return {
      tab: isTabId(raw.tab) ? raw.tab : DEFAULT_TAB, // unknown/removed tabs (e.g. old "staff") fall back safely
      sidebarCollapsed: typeof raw.sidebarCollapsed === 'boolean' ? raw.sidebarCollapsed : undefined,
      foldedGroups: Array.isArray(raw.foldedGroups) ? raw.foldedGroups.filter((g): g is string => typeof g === 'string') : [],
    };
  } catch {
    return fallback;
  }
}

export function saveUiPrefs(patch: Partial<UiPrefs>) {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({ ...loadUiPrefs(), ...patch }));
  } catch {
    /* storage unavailable — prefs are a convenience only */
  }
}
