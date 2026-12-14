import { useCallback, useEffect, useState } from 'react';
import { attemptsLeft, clearGuard, readGuard, registerFailure, type GuardScope, type GuardState } from '../lib/loginGuard';

/** Persistent brute-force guard with a live countdown while locked. */
export function useGuard(scope: GuardScope) {
  const [state, setState] = useState<GuardState>(() => readGuard(scope));
  const [now, setNow] = useState(() => Date.now());
  const lockedUntil = state.lockedUntil;

  // Ticks only while locked; state is updated from the interval callback.
  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= lockedUntil) setState(readGuard(scope, t));
    }, 250);
    return () => window.clearInterval(id);
  }, [lockedUntil, scope]);

  const fail = useCallback(() => {
    const next = registerFailure(scope);
    setNow(Date.now());
    setState(next);
    return next;
  }, [scope]);

  const success = useCallback(() => {
    clearGuard(scope);
    setState({ fails: 0, lockedUntil: null });
  }, [scope]);

  const locked = lockedUntil !== null && now < lockedUntil;
  return {
    locked,
    secondsLeft: locked && lockedUntil ? Math.ceil((lockedUntil - now) / 1000) : 0,
    attemptsLeft: attemptsLeft(state),
    fail,
    success,
  };
}
