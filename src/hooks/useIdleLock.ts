import { useEffect, useRef } from 'react';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Calls `onIdle` after `timeoutMs` without user activity. Also checks when the tab becomes visible again,
 * so a laptop woken after an hour locks immediately instead of on the next timer tick.
 */
export function useIdleLock(timeoutMs: number, enabled: boolean, onIdle: () => void) {
  const last = useRef(0);
  const cb = useRef(onIdle);

  useEffect(() => {
    cb.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!enabled || timeoutMs <= 0) return;
    last.current = Date.now();
    const mark = () => {
      const t = Date.now();
      if (t - last.current > 1000) last.current = t; // throttle: pointermove fires a lot
    };
    const check = () => {
      if (Date.now() - last.current >= timeoutMs) cb.current();
    };
    const onVisible = () => document.visibilityState === 'visible' && check();
    ACTIVITY_EVENTS.forEach(e => window.addEventListener(e, mark, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    const id = window.setInterval(check, 5000);
    return () => {
      ACTIVITY_EVENTS.forEach(e => window.removeEventListener(e, mark, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(id);
    };
  }, [timeoutMs, enabled]);
}
