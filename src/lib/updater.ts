import { useSyncExternalStore } from 'react';
import { isDesktop } from './storage';
import { flushVault } from './vault';

/**
 * Desktop auto-update, shared by the corner banner and Settings → «Програма».
 *
 * When it checks:
 *   - 5 s after start;
 *   - every 30 minutes while the app is open;
 *   - when the window gets focus again, if the last check is older than 10 minutes;
 *   - on demand: Settings → «Перевірити оновлення».
 * Errors are kept in the state and shown in Settings (and in the banner while installing), never swallowed.
 */

export const FIRST_CHECK_MS = 5_000;
export const CHECK_EVERY_MS = 30 * 60_000;
export const FOCUS_RECHECK_MS = 10 * 60_000;

export type UpdatePhase = 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'installing' | 'error';

export interface UpdaterState {
  phase: UpdatePhase;
  /** Installed version (desktop), null in the browser. */
  currentVersion: string | null;
  available: { version: string; notes: string } | null;
  /** 0–1 while downloading. */
  progress: number;
  error: string | null;
  lastCheckedAt: number | null;
  /** The banner was closed for this version ("Пізніше"); Settings still offers it. */
  dismissedVersion: string | null;
}

type PendingUpdate = {
  version: string;
  body?: string;
  downloadAndInstall: (cb: (e: { event: string; data: { contentLength?: number; chunkLength: number } }) => void) => Promise<void>;
};

let state: UpdaterState = {
  phase: 'idle',
  currentVersion: null,
  available: null,
  progress: 0,
  error: null,
  lastCheckedAt: null,
  dismissedVersion: null,
};
let pending: PendingUpdate | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<UpdaterState>) {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
}

export function useUpdater(): UpdaterState {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state
  );
}

/** Readable Ukrainian message for an updater failure, keeping the technical detail for support. */
export function describeUpdateError(err: unknown): string {
  const raw = (err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err)) || 'невідома помилка';
  const low = raw.toLowerCase();
  if (/(network|dns|connect|timed? ?out|offline|tls|certificate|error sending request|io error)/.test(low))
    return 'Немає зв’язку з сервером оновлень. Перевірте інтернет і спробуйте ще раз.';
  if (/signature|minisign|pubkey|public key/.test(low)) return 'Підпис оновлення не збігається, тож його не встановлено (захист від підробки).';
  if (/not allowed|permission|capabilit/.test(low)) return `Програмі заборонено перевіряти оновлення: ${raw}`;
  if (/404|not found/.test(low)) return 'Файл оновлення на сервері не знайдено. Спробуйте трохи пізніше.';
  return `Не вдалося перевірити оновлення: ${raw}`;
}

export async function loadCurrentVersion(): Promise<void> {
  if (!isDesktop() || state.currentVersion) return;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    set({ currentVersion: await getVersion() });
  } catch {
    /* version is cosmetic */
  }
}

/** Asks GitHub for a newer signed release. Safe to call often: overlapping calls are ignored. */
export async function checkForUpdates(): Promise<void> {
  if (!isDesktop()) return;
  if (state.phase === 'checking' || state.phase === 'downloading' || state.phase === 'installing') return;
  set({ phase: 'checking', error: null });
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = (await check()) as PendingUpdate | null;
    pending = update;
    set({
      phase: update ? 'available' : 'none',
      available: update ? { version: update.version, notes: update.body ?? '' } : null,
      lastCheckedAt: Date.now(),
    });
  } catch (err) {
    set({ phase: 'error', error: describeUpdateError(err), lastCheckedAt: Date.now() });
  }
}

/** Downloads, installs and restarts. All data is flushed to disk first. */
export async function installUpdate(): Promise<void> {
  if (!pending) return;
  set({ phase: 'downloading', progress: 0, error: null });
  try {
    await flushVault();
    let total = 0;
    let done = 0;
    await pending.downloadAndInstall(e => {
      if (e.event === 'Started') total = e.data.contentLength ?? 0;
      if (e.event === 'Progress') {
        done += e.data.chunkLength;
        if (total) set({ progress: Math.min(1, done / total) });
      }
      if (e.event === 'Finished') set({ phase: 'installing', progress: 1 });
    });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (err) {
    const msg = describeUpdateError(err).replace('перевірити', 'встановити');
    set({ phase: 'error', error: msg, available: state.available });
  }
}

export function dismissUpdate() {
  set({ dismissedVersion: state.available?.version ?? null });
}

/** Starts the automatic checks; returns a cleanup function. Desktop only. */
export function startAutoUpdateChecks(): () => void {
  if (!isDesktop()) return () => undefined;
  loadCurrentVersion();
  const first = window.setTimeout(checkForUpdates, FIRST_CHECK_MS);
  const every = window.setInterval(checkForUpdates, CHECK_EVERY_MS);
  const onFocus = () => {
    if (document.visibilityState === 'hidden') return;
    if (!state.lastCheckedAt || Date.now() - state.lastCheckedAt >= FOCUS_RECHECK_MS) checkForUpdates();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  return () => {
    window.clearTimeout(first);
    window.clearInterval(every);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onFocus);
  };
}
