import { useEffect, useState } from 'react';
import { startOfLocalDay } from '../lib/birthdays';

/**
 * Start of the current local day. Changes right after midnight without a restart:
 * a timer fires at the next midnight, and focus/visibility re-check after the laptop wakes from sleep
 * (timers don't run while it sleeps).
 */
export function useToday(): number {
  const [today, setToday] = useState(() => startOfLocalDay(Date.now()));
  useEffect(() => {
    const check = () => setToday(prev => {
      const t = startOfLocalDay(Date.now());
      return t === prev ? prev : t;
    });
    const next = new Date(today);
    next.setDate(next.getDate() + 1);
    const timer = window.setTimeout(check, Math.max(1000, next.getTime() - Date.now() + 1000));
    const onVisible = () => document.visibilityState === 'visible' && check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [today]);
  return today;
}
