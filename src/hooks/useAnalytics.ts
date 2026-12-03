import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { toEvents } from '../lib/analytics';

/** Current time that refreshes every minute, so "today" rolls over at midnight without a reload. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Shared base for analytics pages: money events derived from the store data.
 * Everything is memoised on `data`, so any sale, refund, price or stock change re-renders instantly.
 */
export function useAnalyticsBase() {
  const { data } = useStore();
  const clock = useNow();
  const { products, sales } = data;
  const commissionRate = data.store?.commissionRate ?? 0;
  // A sale made seconds ago must be inside "today" even if the clock hasn't ticked yet.
  const now = useMemo(() => sales.reduce((m, s) => Math.max(m, s.timestamp || 0, s.refundedAt || 0), clock), [clock, sales]);
  const productsById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const events = useMemo(() => toEvents(sales, productsById, commissionRate), [sales, productsById, commissionRate]);
  const firstTs = useMemo(() => (events.length ? events.reduce((m, e) => Math.min(m, e.ts), Infinity) : null), [events]);
  return { data, now, productsById, events, firstTs, commissionRate };
}
