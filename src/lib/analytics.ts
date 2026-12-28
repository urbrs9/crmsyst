import type { Category, Product, ProductVariant, Sale } from '../types/store';
import { commissionableShare } from './payments';
import { CATEGORIES, NO_SUBCATEGORY, SUBCATEGORIES, getStockStatus, getTotalStock, productPricing, subcategoryLabel } from './inventory';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** A variant is "critical" when it will run out within this many days at the current sales pace. */
export const CRITICAL_RUNWAY_DAYS = 14;
/** Variants with this many units or fewer count as low stock. */
export const LOW_VARIANT_QTY = 2;
/** Window (days) used for sales velocity / runway. */
export const VELOCITY_WINDOW_DAYS = 30;
/** Dead-stock detection never looks at fewer days than this (a single day says nothing about liquidity). */
export const DEAD_STOCK_MIN_DAYS = 7;

export type PeriodKey = 'today' | '7d' | '30d' | 'all';
export const PERIOD_LABEL: Record<PeriodKey, string> = { today: 'Сьогодні', '7d': '7 днів', '30d': '30 днів', all: 'Весь час' };

/** Division that never returns NaN/Infinity. */
export const safeDiv = (a: number, b: number) => (b !== 0 && Number.isFinite(a) && Number.isFinite(b) ? a / b : 0);
const fin = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Adds whole calendar days (DST-safe). */
export function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/* ======================================================================
 * Money events
 * Every sale line produces a "sale" event on the sale date and, if units were
 * returned, a "refund" event on the refund date. All reports aggregate events,
 * so a refund made today reduces today's revenue (not the original day's).
 * ==================================================================== */

export interface MoneyEvent {
  ts: number;
  kind: 'sale' | 'refund';
  saleId: string;
  productId: string;
  variantId: string;
  name: string;
  category: string;
  /** Subcategory label ('' for categories without subcategories, «Без підкатегорії» when missing). */
  subcategory: string;
  /** Signed: + for sales (after discount), − for refunds. */
  revenue: number;
  /** Discount given on sold units (sale events only). */
  discount: number;
  /** Signed cost of goods: + sold, − returned to stock. */
  cogs: number;
  /** Signed units. */
  units: number;
  /** Signed payment-acquiring commission (non-cash payments). */
  commission: number;
}

export function toEvents(sales: Sale[], productsById: Map<string, Product>, commissionRatePct = 0): MoneyEvent[] {
  const rate = Math.min(100, Math.max(0, fin(commissionRatePct))) / 100;
  const events: MoneyEvent[] = [];
  for (const sale of sales) {
    const ts = fin(sale.timestamp);
    const refundTs = Math.max(ts, fin(sale.refundedAt) || ts);
    // Card and QR parts carry the acquiring commission; cash and certificates don't.
    const commissionShare = commissionableShare(sale);
    const commissionable = commissionShare > 0;
    for (const it of sale.items ?? []) {
      const qty = Math.max(0, fin(it.quantity));
      if (qty === 0) continue;
      const price = Math.max(0, fin(it.price));
      const discountPct = Math.min(100, Math.max(0, fin(it.discount)));
      const unitPaid = price * (1 - discountPct / 100);
      const product = productsById.get(it.productId);
      const unitCost = Math.max(0, fin(it.costPrice ?? product?.costPrice ?? 0));
      const base = {
        saleId: sale.id,
        productId: it.productId,
        variantId: it.variantId,
        name: product?.name ?? it.name ?? 'Товар',
        category: product?.category ?? 'Інше',
        subcategory: product ? subcategoryLabel(product) : '',
      };
      const revenue = unitPaid * qty;
      events.push({
        ...base, ts, kind: 'sale', revenue, discount: (price - unitPaid) * qty, cogs: unitCost * qty, units: qty,
        commission: commissionable ? revenue * rate * commissionShare : 0,
      });
      const refundedQty =
        sale.status === 'refunded' ? qty : sale.status === 'partial_refund' ? Math.min(qty, Math.max(0, fin(it.refundedQuantity))) : 0;
      if (refundedQty > 0) {
        const refund = unitPaid * refundedQty;
        events.push({
          ...base, ts: refundTs, kind: 'refund', revenue: -refund, discount: 0, cogs: -unitCost * refundedQty, units: -refundedQty,
          commission: commissionable ? -refund * rate * commissionShare : 0,
        });
      }
    }
  }
  return events;
}

/* ---------------- Periods ---------------- */

export interface PeriodRange {
  start: number; // inclusive
  end: number; // exclusive
  days: number;
}

export function periodRange(period: PeriodKey, firstEventTs: number | null, now: number): PeriodRange {
  const today = startOfDay(now);
  const end = addDays(today, 1);
  if (period === 'today') return { start: today, end, days: 1 };
  if (period === '7d') return { start: addDays(end, -7), end, days: 7 };
  if (period === '30d') return { start: addDays(end, -30), end, days: 30 };
  const start = Math.min(firstEventTs !== null ? startOfDay(firstEventTs) : today, addDays(end, -7)); // ≥ 1 week on the axis
  return { start, end, days: Math.max(1, Math.round((end - start) / DAY_MS)) };
}

/**
 * The comparable previous period. For "today" it is yesterday up to the same time of day,
 * so a half-finished day isn't compared with a full one. Returns null for "all".
 */
export function previousRange(period: PeriodKey, r: PeriodRange, now: number): PeriodRange | null {
  if (period === 'all') return null;
  if (period === 'today') {
    const yStart = addDays(r.start, -1);
    return { start: yStart, end: yStart + Math.max(0, now - r.start), days: 1 };
  }
  return { start: addDays(r.start, -r.days), end: r.start, days: r.days };
}

export const eventsIn = (events: MoneyEvent[], r: PeriodRange) => events.filter(e => e.ts >= r.start && e.ts < r.end);

/** Relative change in %, or null when there is no meaningful base. */
export function deltaPercent(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || !Number.isFinite(current) || Math.abs(previous) < 0.01) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/* ---------------- KPI summary ---------------- */

export interface SalesSummary {
  orders: number; // checks issued in the period
  refundOps: number; // checks with a refund booked in the period
  units: number; // net units
  gross: number; // paid at sale, after discounts
  discounts: number;
  refunds: number; // money returned in the period (positive number)
  revenue: number; // gross − refunds
  cogs: number; // cost of net units
  profit: number; // gross profit = revenue − cogs
  commission: number;
  netProfit: number; // profit − commission
  marginPercent: number; // profit / revenue
  avgCheck: number; // gross / orders
}

export function summarize(events: MoneyEvent[]): SalesSummary {
  const orders = new Set<string>();
  const refundOps = new Set<string>();
  let units = 0, gross = 0, discounts = 0, refunds = 0, cogs = 0, commission = 0;
  for (const e of events) {
    units += e.units;
    cogs += e.cogs;
    commission += e.commission;
    if (e.kind === 'sale') {
      orders.add(e.saleId);
      gross += e.revenue;
      discounts += e.discount;
    } else {
      refundOps.add(e.saleId);
      refunds += -e.revenue;
    }
  }
  const revenue = gross - refunds;
  const profit = revenue - cogs;
  return {
    orders: orders.size,
    refundOps: refundOps.size,
    units, gross, discounts, refunds, revenue, cogs, profit, commission,
    netProfit: profit - commission,
    marginPercent: revenue > 0 ? safeDiv(profit, revenue) * 100 : 0,
    avgCheck: safeDiv(gross, orders.size),
  };
}

/* ---------------- Time series ---------------- */

export interface SeriesPoint {
  start: number;
  revenue: number;
  profit: number;
  orders: number;
  units: number;
}

function bucketSeries(events: MoneyEvent[], starts: number[], keyOf: (ts: number) => number): SeriesPoint[] {
  const points = starts.map(start => ({ start, revenue: 0, profit: 0, orders: 0, units: 0 }));
  const index = new Map(points.map(p => [p.start, p]));
  const ordersSeen = new Map<number, Set<string>>();
  for (const e of events) {
    const k = keyOf(e.ts);
    const p = index.get(k);
    if (!p) continue;
    p.revenue += e.revenue;
    p.profit += e.revenue - e.cogs;
    p.units += e.units;
    if (e.kind === 'sale') {
      const set = ordersSeen.get(k) ?? new Set<string>();
      set.add(e.saleId);
      ordersSeen.set(k, set);
    }
  }
  for (const [k, set] of ordersSeen) index.get(k)!.orders = set.size;
  return points;
}

export function dailySeries(events: MoneyEvent[], r: PeriodRange): SeriesPoint[] {
  const starts: number[] = [];
  for (let d = startOfDay(r.start); d < r.end; d = addDays(d, 1)) starts.push(d);
  return bucketSeries(events, starts, startOfDay);
}

/** Hourly series for one day; trimmed to working hours (9–21) widened to include any activity. */
export function hourlySeries(events: MoneyEvent[], dayStart: number): SeriesPoint[] {
  const dayEvents = events.filter(e => e.ts >= dayStart && e.ts < addDays(dayStart, 1));
  const hours = dayEvents.map(e => new Date(e.ts).getHours());
  const from = Math.min(9, ...hours);
  const to = Math.max(21, ...hours);
  const starts: number[] = [];
  for (let h = from; h <= to; h++) {
    const d = new Date(dayStart);
    d.setHours(h, 0, 0, 0);
    starts.push(d.getTime());
  }
  return bucketSeries(dayEvents, starts, ts => {
    const d = new Date(ts);
    d.setMinutes(0, 0, 0);
    return d.getTime();
  });
}

/* ---------------- Breakdown & tops ---------------- */

export interface BreakdownRow {
  key: string;
  label: string;
  sub?: string;
  revenue: number;
  profit: number;
  netProfit: number;
  units: number;
  marginPercent: number;
  share: number; // share of revenue in the period (0..1)
}

function breakdown(events: MoneyEvent[], keyOf: (e: MoneyEvent) => string, labelOf: (e: MoneyEvent) => { label: string; sub?: string }, seed: string[] = []) {
  const map = new Map<string, BreakdownRow>();
  const ensure = (key: string, e?: MoneyEvent) => {
    let row = map.get(key);
    if (!row) {
      const l = e ? labelOf(e) : { label: key };
      row = { key, ...l, revenue: 0, profit: 0, netProfit: 0, units: 0, marginPercent: 0, share: 0 };
      map.set(key, row);
    }
    return row;
  };
  seed.forEach(k => ensure(k));
  for (const e of events) {
    const row = ensure(keyOf(e), e);
    row.revenue += e.revenue;
    row.profit += e.revenue - e.cogs;
    row.netProfit += e.revenue - e.cogs - e.commission;
    row.units += e.units;
  }
  const total = sum([...map.values()].map(r => Math.max(0, r.revenue)));
  return [...map.values()].map(r => ({
    ...r,
    marginPercent: r.revenue > 0 ? safeDiv(r.profit, r.revenue) * 100 : 0,
    share: safeDiv(Math.max(0, r.revenue), total),
  }));
}

export function productBreakdown(events: MoneyEvent[], productsById: Map<string, Product>): BreakdownRow[] {
  return breakdown(
    events,
    e => e.productId,
    e => {
      const p = productsById.get(e.productId);
      return { label: p?.name ?? e.name, sub: p ? `${p.sku} · ${p.category}` : 'видалений товар' };
    }
  );
}

/** All known categories are always present (zeros included), sorted by revenue. */
export function categoryBreakdown(events: MoneyEvent[]): BreakdownRow[] {
  return breakdown(events, e => e.category, e => ({ label: e.category }), CATEGORIES).sort((a, b) => b.revenue - a.revenue);
}

/** Sales by subcategory inside one category (e.g. clothing): every subcategory is listed, zeros included. */
export function subcategoryBreakdown(events: MoneyEvent[], category: Category): BreakdownRow[] {
  const seed = SUBCATEGORIES[category];
  const inCat = events.filter(e => e.category === category);
  const rows = breakdown(inCat, e => e.subcategory || NO_SUBCATEGORY, e => ({ label: e.subcategory || NO_SUBCATEGORY }), seed);
  // «Без підкатегорії» only when something is actually there.
  return rows.filter(r => seed.includes(r.key) || r.units !== 0 || r.revenue !== 0).sort((a, b) => b.revenue - a.revenue || a.label.localeCompare(b.label, 'uk'));
}

/* ======================================================================
 * Forecast
 * ==================================================================== */

export type ForecastConfidence = 'none' | 'low' | 'medium' | 'high';

export interface ForecastDay {
  start: number;
  revenue: number;
  profit: number;
}

export interface Scenario {
  revenue: number;
  profit: number;
}

export interface Forecast {
  confidence: ForecastConfidence;
  horizon: number;
  windowDays: number;
  activeDays: number;
  /** Simple average of daily revenue in the window. */
  avgDaily: number;
  /** Linearly-weighted moving average (recent days weigh more): the starting level. */
  weightedDaily: number;
  /** Trend: change of daily revenue per day (least squares), after capping. */
  slope: number;
  trendCapped: boolean;
  /** Weekday coefficients, index 0 = Sunday (JS getDay order). */
  weekdayIndex: number[];
  useSeasonality: boolean;
  /** Profit share of revenue in the window (gross profit / revenue). */
  profitRatio: number;
  /** Residual standard deviation of a day (UAH). */
  sigma: number;
  days: ForecastDay[];
  base: Scenario;
  optimistic: Scenario;
  conservative: Scenario;
  byCategory: { category: string; revenue: number; share: number }[];
}

const WINDOW_MAX = 28;
const MIN_ACTIVE_DAYS = 3;
const SEASONALITY_MIN_DAYS = 14;
/** z for the scenario band: ≈ 80% two-sided interval. */
const Z = 1.28;

/**
 * Explainable forecast (all steps are shown to the user on the dashboard):
 *   1. Window W = up to 28 last *full* days (today is excluded — it is incomplete).
 *   2. Level L = linearly weighted moving average of daily revenue: weight of day i = i + 1
 *      (yesterday weighs W, the oldest day weighs 1) → reacts to recent changes.
 *   3. Trend b = least-squares slope of daily revenue; its total effect over the horizon is capped at ±50% of avg.
 *      L describes the weighted centre of the window, (W−1)/3 days before yesterday; tomorrow is (W−1)/3 + 2
 *      days after it, so forecast day h (h = 1 → tomorrow) is L + b·((W−1)/3 + 1 + h).
 *   4. Weekday coefficient k(d) = mean revenue on weekday d / overall mean (needs ≥ 14 days), clamped 0.3–2.
 *   5. Base(day h) = max(0, (L + b·((W−1)/3 + 1 + h)) · k(weekday)).
 *   6. Optimistic / conservative = base total ± 1.28·σ·√H, σ = residual std. dev. of a day around the model.
 *   7. Profit = revenue × (gross profit / revenue in the window).
 */
export function buildForecast(events: MoneyEvent[], horizon: number, now: number): Forecast {
  const today = startOfDay(now);
  const first = events.length ? startOfDay(Math.min(...events.map(e => e.ts))) : today;
  const historyDays = Math.max(0, Math.round((today - first) / DAY_MS));
  const W = Math.min(WINDOW_MAX, historyDays);
  const range: PeriodRange = { start: addDays(today, -W), end: today, days: W };
  const windowEvents = eventsIn(events, range);
  const series = W > 0 ? dailySeries(windowEvents, range) : [];
  const activeDays = series.filter(p => p.revenue > 0).length;

  const zero: Scenario = { revenue: 0, profit: 0 };
  const empty: Forecast = {
    confidence: 'none', horizon, windowDays: W, activeDays, avgDaily: 0, weightedDaily: 0, slope: 0, trendCapped: false,
    weekdayIndex: [1, 1, 1, 1, 1, 1, 1], useSeasonality: false, profitRatio: 0, sigma: 0, days: [],
    base: zero, optimistic: zero, conservative: zero, byCategory: [],
  };
  if (activeDays < MIN_ACTIVE_DAYS) return empty;

  const ys = series.map(p => p.revenue);
  const n = ys.length;
  const avg = sum(ys) / n;
  const weights = ys.map((_, i) => i + 1);
  const weighted = safeDiv(sum(ys.map((y, i) => y * weights[i])), sum(weights));
  // Weighted centre of the window, measured back from the last window day.
  const lag = (n - 1) / 3;

  const xMean = (n - 1) / 2;
  let sxy = 0, sxx = 0;
  ys.forEach((y, x) => {
    sxy += (x - xMean) * (y - avg);
    sxx += (x - xMean) ** 2;
  });
  let slope = safeDiv(sxy, sxx);
  const maxSlope = safeDiv(0.5 * avg, lag + 1 + horizon);
  const trendCapped = Math.abs(slope) > maxSlope;
  if (trendCapped) slope = Math.sign(slope) * maxSlope;

  const useSeasonality = n >= SEASONALITY_MIN_DAYS && avg > 0;
  const weekdayIndex = [1, 1, 1, 1, 1, 1, 1];
  if (useSeasonality) {
    const s = Array(7).fill(0), c = Array(7).fill(0);
    series.forEach(p => {
      const d = new Date(p.start).getDay();
      s[d] += p.revenue;
      c[d]++;
    });
    const raw = s.map((v, d) => (c[d] ? v / c[d] / avg : 1));
    const meanRaw = sum(raw) / 7 || 1;
    raw.forEach((v, d) => (weekdayIndex[d] = Math.min(2, Math.max(0.3, v / meanRaw))));
  }

  let sse = 0;
  ys.forEach((y, x) => {
    const fit = (avg + slope * (x - xMean)) * weekdayIndex[new Date(series[x].start).getDay()];
    sse += (y - fit) ** 2;
  });
  const sigma = Math.sqrt(sse / Math.max(1, n - 2));

  const profitRatio = safeDiv(sum(series.map(p => p.profit)), sum(ys));

  const days: ForecastDay[] = [];
  for (let h = 1; h <= horizon; h++) {
    const start = addDays(today, h); // tomorrow is h = 1 (today is in progress)
    const level = weighted + slope * (lag + 1 + h);
    const revenue = Math.max(0, level * weekdayIndex[new Date(start).getDay()]);
    days.push({ start, revenue, profit: revenue * profitRatio });
  }
  const baseRevenue = sum(days.map(d => d.revenue));
  const band = Z * sigma * Math.sqrt(horizon);
  const scenario = (rev: number): Scenario => ({ revenue: Math.max(0, rev), profit: Math.max(0, rev) * profitRatio });

  const cats = categoryBreakdown(windowEvents).filter(c => c.revenue > 0);
  const byCategory = cats.map(c => ({ category: c.label, share: c.share, revenue: baseRevenue * c.share }));

  const confidence: ForecastConfidence = n >= 28 && activeDays >= 20 ? 'high' : n >= 14 && activeDays >= 7 ? 'medium' : 'low';

  return {
    confidence, horizon, windowDays: n, activeDays, avgDaily: avg, weightedDaily: weighted, slope, trendCapped,
    weekdayIndex, useSeasonality, profitRatio, sigma, days,
    base: scenario(baseRevenue),
    optimistic: scenario(baseRevenue + band),
    conservative: scenario(baseRevenue - band),
    byCategory,
  };
}

/* ======================================================================
 * Stock
 * ==================================================================== */

export interface StockValue {
  cost: number;
  retail: number;
  units: number;
  lowProducts: number;
  outProducts: number;
  lowVariants: number;
  outVariants: number;
  totalVariants: number;
}

export function stockValue(products: Product[]): StockValue {
  const r: StockValue = { cost: 0, retail: 0, units: 0, lowProducts: 0, outProducts: 0, lowVariants: 0, outVariants: 0, totalVariants: 0 };
  for (const p of products) {
    const qty = getTotalStock(p.variants);
    r.units += qty;
    r.cost += qty * fin(p.costPrice);
    r.retail += qty * productPricing(p).finalPrice; // retail after the active discount
    const st = getStockStatus(p.variants);
    if (st === 'out_of_stock') r.outProducts++;
    else if (st === 'low_stock') r.lowProducts++;
    for (const v of p.variants) {
      r.totalVariants++;
      if (v.quantity <= 0) r.outVariants++;
      else if (v.quantity <= LOW_VARIANT_QTY) r.lowVariants++;
    }
  }
  return r;
}

export type RiskReason = 'out_demand' | 'out' | 'low' | 'fast';
export const RISK_LABEL: Record<RiskReason, string> = {
  out_demand: 'Закінчився, є попит',
  out: 'Немає в наявності',
  low: 'Низький залишок',
  fast: 'Швидко закінчується',
};

export interface VariantRisk {
  product: Product;
  variant: ProductVariant;
  soldInWindow: number;
  dailyVelocity: number;
  /** Days until it runs out; null when it doesn't sell (runway unknown); 0 when already out. */
  runwayDays: number | null;
  /** Suggested units to order to cover 30 days of sales. */
  reorderQty: number;
  reason: RiskReason;
}

export interface DeadStock {
  product: Product;
  units: number;
  frozenCost: number;
  lastSale: number | null;
  daysWithoutSales: number | null;
}

export function stockSignals(products: Product[], events: MoneyEvent[], deadRange: PeriodRange, now: number) {
  const today = startOfDay(now);
  const velocityStart = addDays(today, -VELOCITY_WINDOW_DAYS);
  const first = events.length ? Math.min(...events.map(e => e.ts)) : now;
  // If history is shorter than the window, divide by the real history length (min. 7 days to avoid spikes).
  const velocityDays = Math.max(7, Math.min(VELOCITY_WINDOW_DAYS, Math.ceil((now - Math.max(first, velocityStart)) / DAY_MS)));

  const soldByVariant = new Map<string, number>();
  const soldInDeadWindow = new Map<string, number>();
  const lastSaleByProduct = new Map<string, number>();
  for (const e of events) {
    if (e.kind === 'sale') lastSaleByProduct.set(e.productId, Math.max(lastSaleByProduct.get(e.productId) ?? 0, e.ts));
    if (e.ts >= velocityStart) soldByVariant.set(e.variantId, (soldByVariant.get(e.variantId) ?? 0) + e.units);
    if (e.ts >= deadRange.start && e.ts < deadRange.end) soldInDeadWindow.set(e.productId, (soldInDeadWindow.get(e.productId) ?? 0) + e.units);
  }

  const risks: VariantRisk[] = [];
  for (const product of products)
    for (const variant of product.variants) {
      const sold = Math.max(0, soldByVariant.get(variant.id) ?? 0);
      const v = sold / velocityDays;
      const qty = Math.max(0, fin(variant.quantity));
      const runway = qty === 0 ? 0 : v > 0 ? qty / v : null;
      let reason: RiskReason | null = null;
      if (qty === 0) reason = sold > 0 ? 'out_demand' : 'out';
      else if (qty <= LOW_VARIANT_QTY) reason = 'low';
      else if (runway !== null && runway <= CRITICAL_RUNWAY_DAYS) reason = 'fast';
      if (!reason) continue;
      risks.push({ product, variant, soldInWindow: sold, dailyVelocity: v, runwayDays: runway, reason, reorderQty: Math.max(0, Math.ceil(v * 30 - qty)) });
    }
  const order: Record<RiskReason, number> = { out_demand: 0, fast: 1, low: 2, out: 3 };
  // Most urgent first: gone-but-in-demand, then shortest runway, then fastest sellers.
  risks.sort((a, b) => order[a.reason] - order[b.reason] || (a.runwayDays ?? 1e9) - (b.runwayDays ?? 1e9) || b.dailyVelocity - a.dailyVelocity);

  const dead: DeadStock[] = [];
  for (const product of products) {
    const units = getTotalStock(product.variants);
    if (units === 0) continue;
    if ((soldInDeadWindow.get(product.id) ?? 0) > 0) continue;
    const last = lastSaleByProduct.get(product.id) ?? null;
    dead.push({
      product, units, frozenCost: units * fin(product.costPrice), lastSale: last,
      daysWithoutSales: last !== null ? Math.floor((now - last) / DAY_MS) : null,
    });
  }
  dead.sort((a, b) => b.frozenCost - a.frozenCost);

  return { risks, dead, velocityDays };
}

/* ======================================================================
 * Demand forecast per product / variant (for the Forecasts page)
 * ==================================================================== */

export type DemandStatus = 'stockout' | 'risk' | 'ok' | 'idle';

export interface VariantDemand {
  product: Product;
  variant: ProductVariant;
  stock: number;
  /** Net units/day over the last 30 days (or the real history if shorter, min 7 days). */
  velocity: number;
  /** Forecast units over the horizon. */
  demand: number;
  /** Days until the variant runs out at the forecast pace; null when there is no demand. */
  runwayDays: number | null;
  /** Units missing to cover the forecast demand. */
  shortfall: number;
  status: DemandStatus;
}

export interface ProductDemand {
  product: Product;
  stock: number;
  demand: number;
  /** demand × current selling price (after the active discount). */
  revenue: number;
  shortfall: number;
  variantsAtRisk: number;
}

export interface DemandForecast {
  /** Multiplier applied to the recent run-rate: forecast daily revenue / recent average daily revenue. */
  growth: number;
  /** True when the revenue forecast is unavailable and plain run-rate is used. */
  runRateOnly: boolean;
  velocityDays: number;
  variants: VariantDemand[];
  products: ProductDemand[];
}

/**
 * Demand(variant) = velocity × horizon × growth, where growth = (base forecast / horizon) / avg daily revenue
 * of the forecast window (clamped 0.3–3). So trend and weekday mix of the revenue forecast carry over to units.
 */
export function demandForecast(products: Product[], events: MoneyEvent[], forecast: Forecast, now: number): DemandForecast {
  const today = startOfDay(now);
  const velocityStart = addDays(today, -VELOCITY_WINDOW_DAYS);
  const first = events.length ? Math.min(...events.map(e => e.ts)) : now;
  const velocityDays = Math.max(7, Math.min(VELOCITY_WINDOW_DAYS, Math.ceil((now - Math.max(first, velocityStart)) / DAY_MS)));
  const sold = new Map<string, number>();
  for (const e of events) if (e.ts >= velocityStart) sold.set(e.variantId, (sold.get(e.variantId) ?? 0) + e.units);

  const runRateOnly = forecast.confidence === 'none' || forecast.avgDaily <= 0;
  const growth = runRateOnly ? 1 : Math.min(3, Math.max(0.3, safeDiv(forecast.base.revenue / Math.max(1, forecast.horizon), forecast.avgDaily) || 1));
  const H = Math.max(1, forecast.horizon);

  const variants: VariantDemand[] = [];
  const productsOut: ProductDemand[] = [];
  for (const product of products) {
    const price = productPricing(product).finalPrice;
    let pStock = 0, pDemand = 0, pShort = 0, atRisk = 0;
    for (const variant of product.variants) {
      const stock = Math.max(0, fin(variant.quantity));
      const velocity = Math.max(0, sold.get(variant.id) ?? 0) / velocityDays;
      const daily = velocity * growth;
      const demand = daily * H;
      const shortfall = Math.max(0, Math.ceil(demand - stock));
      const runwayDays = daily > 0 ? stock / daily : null;
      const status: DemandStatus = daily === 0 ? 'idle' : stock === 0 ? 'stockout' : demand > stock ? 'risk' : 'ok';
      variants.push({ product, variant, stock, velocity, demand, runwayDays, shortfall, status });
      pStock += stock;
      pDemand += demand;
      pShort += shortfall;
      if (status === 'stockout' || status === 'risk') atRisk++;
    }
    productsOut.push({ product, stock: pStock, demand: pDemand, revenue: pDemand * price, shortfall: pShort, variantsAtRisk: atRisk });
  }
  const rank: Record<DemandStatus, number> = { stockout: 0, risk: 1, ok: 2, idle: 3 };
  variants.sort((a, b) => rank[a.status] - rank[b.status] || (a.runwayDays ?? 1e9) - (b.runwayDays ?? 1e9) || b.demand - a.demand);
  productsOut.sort((a, b) => b.revenue - a.revenue);
  return { growth, runRateOnly, velocityDays, variants, products: productsOut };
}

/* ======================================================================
 * Long-range run-rate forecast (month / quarter / year)
 * ==================================================================== */

export const LONG_HORIZONS = [
  { days: 30, label: 'Місяць' },
  { days: 90, label: 'Квартал' },
  { days: 365, label: 'Рік' },
] as const;

/** History used for the run-rate: up to this many recent days. */
export const RUN_RATE_WINDOW_DAYS = 90;

export interface RunRateBasis {
  /** Calendar days the averages are based on (≥ 1 when there are sales). */
  days: number;
  activeDays: number;
  confidence: ForecastConfidence;
  avgRevenue: number; // per day, after discounts and refunds
  avgProfit: number; // gross profit per day
  avgCommission: number; // acquiring commission per day
  /** Std. dev. of daily revenue (for the ± range). */
  sigma: number;
}

export interface RunRateHorizon {
  days: number;
  label: string;
  revenue: number;
  grossProfit: number;
  netProfit: number;
  marginPercent: number;
  /** ± revenue range (~80%), assuming independent days. */
  range: number;
}

/**
 * Run-rate forecast: average daily revenue / gross profit / commission over the last ≤ 90 days
 * (from the first sale if history is shorter, today included) × horizon days.
 * Deliberately no trend: extrapolating a trend over a quarter or a year is unreliable for a single shop.
 */
export function runRateForecast(events: MoneyEvent[], now: number): { basis: RunRateBasis; horizons: RunRateHorizon[] } {
  const today = startOfDay(now);
  const end = addDays(today, 1);
  const first = events.length ? startOfDay(events.reduce((m, e) => Math.min(m, e.ts), Infinity)) : today;
  const start = Math.max(first, addDays(end, -RUN_RATE_WINDOW_DAYS));
  const days = Math.max(1, Math.round((end - start) / DAY_MS));
  const r: PeriodRange = { start, end, days };
  const inWin = eventsIn(events, r);
  const series = dailySeries(inWin, r);
  const s = summarize(inWin);
  const activeDays = series.filter(p => p.revenue > 0).length;
  const avgRevenue = s.revenue / days;
  const avgProfit = s.profit / days;
  const avgCommission = s.commission / days;
  const mean = sum(series.map(p => p.revenue)) / Math.max(1, series.length);
  const sigma = Math.sqrt(sum(series.map(p => (p.revenue - mean) ** 2)) / Math.max(1, series.length - 1));
  const confidence: ForecastConfidence =
    activeDays === 0 ? 'none' : days >= 60 && activeDays >= 30 ? 'high' : days >= 21 && activeDays >= 10 ? 'medium' : 'low';

  const horizons = LONG_HORIZONS.map(({ days: H, label }) => {
    const revenue = Math.max(0, avgRevenue * H);
    const grossProfit = avgProfit * H;
    return {
      days: H, label, revenue, grossProfit,
      netProfit: grossProfit - Math.max(0, avgCommission * H),
      marginPercent: revenue > 0 ? safeDiv(grossProfit, revenue) * 100 : 0,
      range: Z * sigma * Math.sqrt(H),
    };
  });
  return { basis: { days, activeDays, confidence, avgRevenue, avgProfit, avgCommission, sigma: Number.isFinite(sigma) ? sigma : 0 }, horizons };
}

/* ======================================================================
 * Profitability per product / variant (dead stock & least profitable)
 * ==================================================================== */

export interface VariantProfit {
  variant: ProductVariant;
  stock: number;
  frozenCost: number;
  unitsSold: number;
  profit: number;
}

export interface ProductProfit {
  product: Product;
  stock: number;
  frozenCost: number;
  unitsSold: number;
  revenue: number;
  profit: number;
  /** 'dead' = not sold at all in the period; 'low' = sold, but among the least profitable. */
  status: 'dead' | 'low';
  variants: VariantProfit[];
}

/**
 * Products in stock ranked from the least profitable: never sold in the period first (largest frozen capital first),
 * then by gross profit ascending. Products without stock are skipped — there is nothing to put on sale.
 */
export function leastProfitable(products: Product[], events: MoneyEvent[], r: PeriodRange): ProductProfit[] {
  const units = new Map<string, number>();
  const profit = new Map<string, number>();
  const revenue = new Map<string, number>();
  for (const e of eventsIn(events, r)) {
    units.set(e.variantId, (units.get(e.variantId) ?? 0) + e.units);
    profit.set(e.variantId, (profit.get(e.variantId) ?? 0) + e.revenue - e.cogs);
    revenue.set(e.variantId, (revenue.get(e.variantId) ?? 0) + e.revenue);
  }
  const rows: ProductProfit[] = [];
  for (const product of products) {
    const cost = Math.max(0, fin(product.costPrice));
    const variants: VariantProfit[] = product.variants.map(v => {
      const stock = Math.max(0, fin(v.quantity));
      return { variant: v, stock, frozenCost: stock * cost, unitsSold: Math.max(0, units.get(v.id) ?? 0), profit: profit.get(v.id) ?? 0 };
    });
    const stock = sum(variants.map(v => v.stock));
    if (stock === 0) continue;
    const unitsSold = sum(variants.map(v => v.unitsSold));
    rows.push({
      product, stock, unitsSold,
      frozenCost: sum(variants.map(v => v.frozenCost)),
      revenue: sum(product.variants.map(v => revenue.get(v.id) ?? 0)),
      profit: sum(variants.map(v => v.profit)),
      status: unitsSold === 0 ? 'dead' : 'low',
      // Within a product: unsold variants with stock first, then the least profitable.
      variants: variants.sort((a, b) => Number(a.unitsSold > 0) - Number(b.unitsSold > 0) || a.profit - b.profit || b.frozenCost - a.frozenCost),
    });
  }
  return rows.sort((a, b) =>
    a.status !== b.status ? (a.status === 'dead' ? -1 : 1) : a.status === 'dead' ? b.frozenCost - a.frozenCost : a.profit - b.profit
  );
}

/** Range used for dead-stock detection: the selected period, but at least DEAD_STOCK_MIN_DAYS. */
export function deadStockRange(r: PeriodRange): PeriodRange {
  if (r.days >= DEAD_STOCK_MIN_DAYS) return r;
  return { start: addDays(startOfDay(r.end - 1), -(DEAD_STOCK_MIN_DAYS - 1)), end: r.end, days: DEAD_STOCK_MIN_DAYS };
}
