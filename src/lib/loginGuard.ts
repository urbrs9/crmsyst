import { LOCKOUT_MS, MAX_LOGIN_ATTEMPTS } from './auth';

/**
 * Brute-force guard that survives a page reload (F5 must not reset the counter).
 * 'login' is shared by the login screen and the lock screen (same password);
 * 'recovery' protects the recovery key / secret answer.
 */
export type GuardScope = 'login' | 'recovery';

export interface GuardState {
  fails: number;
  lockedUntil: number | null;
}

const key = (scope: GuardScope) => `crm_guard_${scope}`;

export function readGuard(scope: GuardScope, now = Date.now()): GuardState {
  try {
    const raw = JSON.parse(localStorage.getItem(key(scope)) ?? 'null') as Partial<GuardState> | null;
    const fails = Math.max(0, Math.min(MAX_LOGIN_ATTEMPTS, Math.floor(Number(raw?.fails) || 0)));
    let lockedUntil = Number(raw?.lockedUntil) || null;
    // A lock far in the future means a tampered/garbled value: cap it to one lockout period.
    if (lockedUntil && lockedUntil - now > LOCKOUT_MS) lockedUntil = now + LOCKOUT_MS;
    if (lockedUntil && lockedUntil <= now) return { fails: 0, lockedUntil: null };
    return { fails, lockedUntil };
  } catch {
    return { fails: 0, lockedUntil: null };
  }
}

function write(scope: GuardScope, s: GuardState) {
  try {
    if (!s.fails && !s.lockedUntil) localStorage.removeItem(key(scope));
    else localStorage.setItem(key(scope), JSON.stringify(s));
  } catch {
    /* storage unavailable — the in-memory state still protects this tab */
  }
}

/** Registers a wrong attempt. The 5th one locks for 30 s and resets the counter. */
export function registerFailure(scope: GuardScope, now = Date.now()): GuardState {
  const cur = readGuard(scope, now);
  if (cur.lockedUntil) return cur;
  const fails = cur.fails + 1;
  const next: GuardState = fails >= MAX_LOGIN_ATTEMPTS ? { fails: 0, lockedUntil: now + LOCKOUT_MS } : { fails, lockedUntil: null };
  write(scope, next);
  return next;
}

export function clearGuard(scope: GuardScope) {
  write(scope, { fails: 0, lockedUntil: null });
}

export const attemptsLeft = (s: GuardState) => MAX_LOGIN_ATTEMPTS - s.fails;
