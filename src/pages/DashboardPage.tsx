import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, ArrowUpRight, Boxes, Database, Info, Percent, Shirt, Ticket, TrendingUp, Trophy, Wallet } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Card, Delta, Empty, Kpi, Segmented, ShareBar } from '../components/dashboard/widgets';
import Button from '../components/ui/Button';
import { useAnalyticsBase } from '../hooks/useAnalytics';
import { cn, formatCurrency } from '../lib/utils';
import PaymentTotals from '../components/sales/PaymentTotals';
import { paymentBreakdown } from '../lib/payments';
import { certificateSummary } from '../lib/certificates';
import { saleNetTotal } from '../lib/cart';
import { LOW_MARGIN_THRESHOLD, NO_SUBCATEGORY, type InventoryPreset } from '../lib/inventory';
import type { TabId } from '../lib/navigation';
import {
  PERIOD_LABEL, RISK_LABEL, dailySeries, subcategoryBreakdown, deadStockRange, deltaPercent, eventsIn, periodRange, previousRange, productBreakdown, stockSignals,
  stockValue, summarize, type PeriodKey,
} from '../lib/analytics';

interface DashboardPageProps {
  onNavigate: (tab: TabId, preset?: InventoryPreset) => void;
}

const longDate = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' });
const fmtPct = (n: number) => `${Number.isFinite(n) ? n.toFixed(1) : '0'}%`;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** YYYY-MM-DD in local time (toISOString would shift the date near midnight). */
const isoLocalDate = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "Олена Коваль" → "Олена"; empty → "власнику" (vocative fallback). */
const firstName = (name: string | undefined) => name?.trim().split(/\s+/)[0] || 'власнику';

/** Progress ring for average margin (0–60% fills the ring; clamped). */
const MarginRing: React.FC<{ value: number | null }> = ({ value }) => {
  const R = 46, C = 2 * Math.PI * R;
  const share = value === null ? 0 : Math.min(1, Math.max(0, value / 60));
  return (
    <div className="relative size-32 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={R} fill="none" stroke="rgb(255 255 255 / 0.16)" strokeWidth="10" />
        <circle cx="60" cy="60" r={R} fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${share * C} ${C}`} className="transition-[stroke-dasharray] duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold tabular-nums tracking-[-0.03em]">{value === null ? '—' : `${value.toFixed(0)}%`}</span>
        <span className="text-[11px] text-brand-on-primary/65">маржа</span>
      </div>
    </div>
  );
};

/** Overview: a calm snapshot of the business right now. Forecasts and detailed analysis live on the Forecasts page. */
const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { seedDemoSales, loadDemoCatalog } = useStore();
  const { data, now, productsById, events, firstTs } = useAnalyticsBase();
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const { products, sales } = data;

  const range = useMemo(() => periodRange(period, firstTs, now), [period, firstTs, now]);
  const prevRange = useMemo(() => previousRange(period, range, now), [period, range, now]);
  const periodEvents = useMemo(() => eventsIn(events, range), [events, range]);
  const summary = useMemo(() => summarize(periodEvents), [periodEvents]);
  const methodTotals = useMemo(() => paymentBreakdown(sales, range.start, range.end, s => s.totalAmount - saleNetTotal(s)), [sales, range]);
  const certs = useMemo(() => certificateSummary(data.certificates, range.start, range.end), [data.certificates, range]);
  const clothing = useMemo(() => subcategoryBreakdown(periodEvents, 'Одяг'), [periodEvents]);
  const clothingMax = Math.max(1, ...clothing.map(r => r.revenue));
  const prev = useMemo(() => (prevRange ? summarize(eventsIn(events, prevRange)) : null), [events, prevRange]);
  const stock = useMemo(() => stockValue(products), [products]);
  const risks = useMemo(
    () => stockSignals(products, events, deadStockRange(range), now).risks.filter(r => r.reason !== 'out' || r.soldInWindow > 0),
    [products, events, range, now]
  );
  const top = useMemo(() => productBreakdown(periodEvents, productsById).sort((a, b) => b.revenue - a.revenue).slice(0, 5), [periodEvents, productsById]);

  const vs = period === 'today' ? `учора до ${timeFmt.format(now)}` : period === '7d' ? 'попередні 7 днів' : 'попередні 30 днів';
  const hasRevenue = summary.revenue > 0;
  const topMax = Math.max(1, ...top.map(r => r.revenue));
  const outOfStock = risks.filter(r => r.variant.quantity === 0).length;
  // Daily trend for the KPI sparklines (not meaningful for a single day)
  const series = useMemo(() => (period === 'today' ? [] : dailySeries(periodEvents, range)), [period, periodEvents, range]);
  const revenueDelta = prev ? deltaPercent(summary.revenue, prev.revenue) : null;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Hero: greeting + the period at a glance, on the one wine surface of the page */}
      <section className="wine-surface relative overflow-hidden rounded-[2rem] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center gap-8">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-brand-on-primary/70">
                <time dateTime={isoLocalDate(now)}>{capitalize(longDate.format(now))}</time>
                {data.store?.name && <span className="text-brand-on-primary/50"> · {data.store.name}</span>}
              </p>
              <Segmented<PeriodKey>
                onDark
                label="Період"
                value={period}
                onChange={setPeriod}
                options={(Object.keys(PERIOD_LABEL) as PeriodKey[]).map(k => ({ value: k, label: PERIOD_LABEL[k] }))}
              />
            </div>
            <h1 className="mt-5 text-3xl sm:text-[2.6rem] leading-[1.05] font-extrabold tracking-[-0.035em] !text-brand-on-primary truncate">
              Привіт, {firstName(data.currentUser?.name)}!
            </h1>
            <p className="mt-3 max-w-xl text-[0.95rem] leading-relaxed text-brand-on-primary/80">
              {hasRevenue ? (
                <>
                  Виручка за {PERIOD_LABEL[period].toLowerCase()}: <b className="text-brand-on-primary font-bold">{formatCurrency(summary.revenue)}</b>
                  {revenueDelta !== null && Number.isFinite(revenueDelta) && (
                    <>, на {Math.abs(revenueDelta).toFixed(1)}% {revenueDelta >= 0 ? 'більше' : 'менше'}, ніж {vs}</>
                  )}
                  . {risks.length > 0 ? `${risks.length} позицій на складі потребують уваги.` : 'Запасів усього вистачає.'}
                </>
              ) : (
                'За цей період продажів ще немає. Коли з’являться чеки, тут буде короткий підсумок.'
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-paper text-brand-wine text-sm font-semibold shadow-sm hover:bg-paper/90 transition-colors"
              >
                Відкрити склад <ArrowUpRight size={15} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('forecasts')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-paper/35 text-brand-on-primary text-sm font-semibold hover:bg-paper/10 transition-colors"
              >
                Прогнози
              </button>
            </div>
          </div>

          {/* Margin ring */}
          <div className="flex lg:flex-col items-center gap-5 lg:gap-3 shrink-0">
            <MarginRing value={hasRevenue ? summary.marginPercent : null} />
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm lg:text-center">
              <dt className="text-brand-on-primary/60">Чеків</dt>
              <dt className="text-brand-on-primary/60">Прибуток</dt>
              <dd className="font-bold tabular-nums">{summary.orders}</dd>
              <dd className="font-bold tabular-nums">{formatCurrency(summary.profit)}</dd>
            </dl>
          </div>
        </div>
      </section>

      {sales.length === 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900">
          <Info size={18} className="shrink-0" />
          <p className="flex-1">Ще немає жодного чека — показники продажів з’являться після перших продажів.</p>
          {products.length === 0 ? (
            <Button size="sm" onClick={loadDemoCatalog}>
              <Database size={14} className="mr-1" /> Завантажити демо-дані
            </Button>
          ) : (
            <Button size="sm" onClick={seedDemoSales}>
              <Database size={14} className="mr-1" /> Демо-продажі
            </Button>
          )}
        </div>
      )}

      {/* Key KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <Kpi icon={<Wallet size={16} />} spark={series.map(p => p.revenue)} label="Виручка" value={formatCurrency(summary.revenue)} tone={summary.revenue < 0 ? 'text-red-600' : undefined} title="Після знижок, мінус повернення">
          {prev ? <Delta value={deltaPercent(summary.revenue, prev.revenue)} vs={vs} /> : <span>{summary.orders} чеків</span>}
        </Kpi>
        <Kpi icon={<TrendingUp size={16} />} spark={series.map(p => p.profit)} label="Валовий прибуток" value={formatCurrency(summary.profit)} tone={summary.profit < 0 ? 'text-red-600' : undefined} title="Виручка мінус собівартість проданого">
          {prev && <Delta value={deltaPercent(summary.profit, prev.profit)} vs={vs} />}
        </Kpi>
        <Kpi
          icon={<Percent size={16} />}
          label="Середня маржа"
          value={hasRevenue ? fmtPct(summary.marginPercent) : '—'}
          tone={!hasRevenue ? undefined : summary.marginPercent < 0 ? 'text-red-600' : summary.marginPercent < LOW_MARGIN_THRESHOLD ? 'text-orange-600' : 'text-green-700'}
        >
          {prev && <Delta value={hasRevenue && prev.revenue > 0 ? summary.marginPercent - prev.marginPercent : null} suffix=" п.п." vs={vs} />}
        </Kpi>
        <Kpi icon={<Boxes size={16} />} label="Залишки на складі" value={formatCurrency(stock.cost)} onClick={() => onNavigate('inventory')} title="У закупівельних цінах">
          <span>{stock.units} шт. · у роздрібі {formatCurrency(stock.retail)}</span>
        </Kpi>
        <Kpi
          icon={<AlertTriangle size={16} />}
          label="Критичні залишки"
          value={String(risks.length)}
          tone={risks.length ? 'text-orange-600' : 'text-green-700'}
          onClick={() => onNavigate('inventory', { stock: 'low_stock' })}
          title="Варіанти, що закінчились або закінчуються"
        >
          <span>{risks.length ? `з них ${outOfStock} вже немає` : 'усього вистачає'}</span>
        </Kpi>
      </div>

      {/* Compact lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Топ-5 товарів" subtitle={`За виручкою · ${PERIOD_LABEL[period].toLowerCase()}`} icon={<Trophy size={18} className="text-brand-wine-ink" />}>
          {top.length === 0 ? (
            <Empty>Немає продажів за цей період</Empty>
          ) : (
            <ol className="space-y-3">
              {top.map((r, i) => (
                <li key={r.key}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="text-brand-text/40 tabular-nums mr-1.5">{i + 1}.</span>
                      <span className="font-medium">{r.label}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.revenue)}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <ShareBar share={r.revenue / topMax} className="flex-1" />
                    <span className="text-[11px] text-brand-text/50 tabular-nums whitespace-nowrap">{r.units} шт.</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          title="Критичні позиції"
          subtitle="Розміри та кольори, які закінчились або от-от закінчаться"
          icon={<AlertTriangle size={18} className="text-orange-500" />}
          actions={
            <button type="button" onClick={() => onNavigate('forecasts')} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/60 border border-white text-xs font-semibold text-brand-wine-ink hover:bg-white transition-colors">
              Прогнози <ArrowRight size={12} />
            </button>
          }
        >
          {risks.length === 0 ? (
            <Empty>Немає — запасів вистачає.</Empty>
          ) : (
            <ul className="divide-y divide-brand-accent/10">
              {risks.slice(0, 5).map(r => (
                <li key={r.variant.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <button type="button" onClick={() => onNavigate('inventory', { search: r.product.sku })} className="min-w-0 text-left hover:underline">
                    <span className="block text-sm font-medium truncate">{r.product.name}</span>
                    <span className="block text-xs text-brand-text/50">
                      {r.variant.size || '—'}
                      {r.variant.color && ` · ${r.variant.color}`}
                    </span>
                  </button>
                  <span className={cn('shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full', r.variant.quantity === 0 ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700')}>
                    {r.variant.quantity === 0 ? RISK_LABEL[r.reason] : `${r.variant.quantity} шт.${r.runwayDays !== null ? ` · ~${Math.max(1, Math.round(r.runwayDays))} дн.` : ''}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {risks.length > 5 && (
            <button type="button" onClick={() => onNavigate('inventory', { stock: 'low_stock' })} className="mt-3 text-xs font-semibold text-brand-accent-dark hover:underline">
              Усі {risks.length} позицій на складі
            </button>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Оплати" subtitle={`Отримано мінус повернення · ${PERIOD_LABEL[period].toLowerCase()}`} icon={<Wallet size={18} className="text-brand-accent-dark" />}>
          <PaymentTotals breakdown={methodTotals} certSales={{ count: certs.soldCount, amount: certs.soldAmount }} />
        </Card>

        <Card title="Подарункові сертифікати" subtitle="Активні — це зобов’язання перед покупцями" icon={<Ticket size={18} className="text-brand-accent-dark" />}
          actions={
            <button type="button" onClick={() => onNavigate('certificates')} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/60 border border-white text-xs font-semibold text-brand-wine-ink hover:bg-white transition-colors">
              Усі <ArrowRight size={12} />
            </button>
          }
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-brand-text/65">Активні сертифікати</span>
            <span className="text-2xl font-extrabold tabular-nums tracking-[-0.03em]">{formatCurrency(certs.activeAmount)}</span>
          </div>
          <p className="text-xs text-brand-text/50 text-right">{certs.activeCount} шт.</p>
          <dl className="mt-3 pt-3 border-t border-brand-accent/15 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-brand-text/65">Продано за період <span className="text-[11px]">(передоплата, не виручка)</span></dt><dd className="tabular-nums font-semibold">{formatCurrency(certs.soldAmount)} · {certs.soldCount} шт.</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-brand-text/65">Розраховано за товар</dt><dd className="tabular-nums font-semibold">{formatCurrency(certs.usedAmount)} · {certs.usedCount} шт.</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-brand-text/65">Невикористаний залишок, що згорів</dt><dd className="tabular-nums font-semibold">{formatCurrency(certs.lostAmount)}</dd></div>
          </dl>
        </Card>

        <Card title="Одяг за підкатегоріями" subtitle={`Виручка · ${PERIOD_LABEL[period].toLowerCase()}`} icon={<Shirt size={18} className="text-brand-accent-dark" />}>
          {clothing.every(r => r.units === 0 && r.revenue === 0) ? (
            <Empty>Одяг за цей період не продавався</Empty>
          ) : (
            <ul className="space-y-2.5">
              {clothing.filter(r => r.units !== 0 || r.revenue !== 0).map(r => (
                <li key={r.key}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className={cn('min-w-0 truncate font-medium', r.key === NO_SUBCATEGORY && 'text-amber-800')}>{r.label}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className="text-[11px] text-brand-text/50 mr-2">{r.units} шт.</span>
                      <span className="font-semibold">{formatCurrency(r.revenue)}</span>
                    </span>
                  </div>
                  <ShareBar share={Math.max(0, r.revenue) / clothingMax} className="mt-1" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};

export default DashboardPage;
