/** Local security preferences: auto-lock and backup bookkeeping (kept outside the store data). */

export const AUTO_LOCK_OPTIONS = [0, 5, 15, 30] as const;
export type AutoLockMinutes = (typeof AUTO_LOCK_OPTIONS)[number];
export const AUTO_LOCK_LABEL: Record<AutoLockMinutes, string> = { 0: 'Вимкнено', 5: '5 хв', 15: '15 хв', 30: '30 хв' };

/** A backup older than this triggers a warning. */
export const BACKUP_WARN_DAYS = 7;
const DAY_MS = 86_400_000;

export interface SecurityPrefs {
  autoLockMinutes: AutoLockMinutes;
  lastBackupAt: number | null;
}

const PREFS_KEY = 'crm_security_prefs';
const LOCK_KEY = 'crm_session_locked';

export function loadSecurityPrefs(): SecurityPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<SecurityPrefs> | null;
    const m = Number(raw?.autoLockMinutes);
    const at = Number(raw?.lastBackupAt);
    return {
      autoLockMinutes: (AUTO_LOCK_OPTIONS as readonly number[]).includes(m) ? (m as AutoLockMinutes) : 0,
      lastBackupAt: Number.isFinite(at) && at > 0 ? at : null,
    };
  } catch {
    return { autoLockMinutes: 0, lastBackupAt: null };
  }
}

export function saveSecurityPrefs(patch: Partial<SecurityPrefs>): SecurityPrefs {
  const next = { ...loadSecurityPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event('crm-security-prefs'));
  return next;
}

/** The lock survives F5 — reloading must not bypass the lock screen. */
export function isSessionLocked(): boolean {
  try {
    return localStorage.getItem(LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionLocked(locked: boolean) {
  try {
    if (locked) localStorage.setItem(LOCK_KEY, '1');
    else localStorage.removeItem(LOCK_KEY);
  } catch {
    /* storage unavailable — the in-memory lock still applies */
  }
}

export type BackupStatus = { level: 'never' | 'stale' | 'ok'; days: number | null };

export function backupStatus(lastBackupAt: number | null, now = Date.now()): BackupStatus {
  if (!lastBackupAt) return { level: 'never', days: null };
  const days = Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS));
  return { level: days > BACKUP_WARN_DAYS ? 'stale' : 'ok', days };
}
