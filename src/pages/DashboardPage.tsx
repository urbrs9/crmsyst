import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Boxes, Database, Info, Percent, TrendingUp, Trophy, Wallet } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Card, Delta, Empty, Kpi, Segmented, ShareBar } from '../components/dashboard/widgets';
import Button from '../components/ui/Button';
import { useAnalyticsBase } from '../hooks/useAnalytics';
import { cn, formatCurrency } from '../lib/utils';
import { LOW_MARGIN_THRESHOLD, type InventoryPreset } from '../lib/inventory';
import type { TabId } from '../lib/navigation';
import {
  PERIOD_LABEL, RISK_LABEL, deadStockRange, deltaPercent, eventsIn, periodRange, previousRange, productBreakdown, stockSignals,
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

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Greeting */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-brand-text truncate">Привіт, {firstName(data.currentUser?.name)}!</h1>
          <p className="mt-1 text-sm text-brand-text/55">
            <time dateTime={isoLocalDate(now)}>{capitalize(longDate.format(now))}</time>
            {data.store?.name && <span className="text-brand-text/40"> · {data.store.name}</span>}
          </p>
        </div>
        <Segmented<PeriodKey>
          label="Період"
          value={period}
          onChange={setPeriod}
          options={(Object.keys(PERIOD_LABEL) as PeriodKey[]).map(k => ({ value: k, label: PERIOD_LABEL[k] }))}
        />
      </div>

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
        <Kpi icon={<Wallet size={15} />} label="Виручка" value={formatCurrency(summary.revenue)} tone={summary.revenue < 0 ? 'text-red-600' : undefined} title="Після знижок, мінус повернення">
          {prev ? <Delta value={deltaPercent(summary.revenue, prev.revenue)} vs={vs} /> : <span>{summary.orders} чеків</span>}
        </Kpi>
        <Kpi icon={<TrendingUp size={15} />} label="Валовий прибуток" value={formatCurrency(summary.profit)} tone={summary.profit < 0 ? 'text-red-600' : undefined} title="Виручка мінус собівартість проданого">
          {prev && <Delta value={deltaPercent(summary.profit, prev.profit)} vs={vs} />}
        </Kpi>
        <Kpi
          icon={<Percent size={15} />}
          label="Середня маржа"
          value={hasRevenue ? fmtPct(summary.marginPercent) : '—'}
          tone={!hasRevenue ? undefined : summary.marginPercent < 0 ? 'text-red-600' : summary.marginPercent < LOW_MARGIN_THRESHOLD ? 'text-orange-600' : 'text-green-700'}
        >
          {prev && <Delta value={hasRevenue && prev.revenue > 0 ? summary.marginPercent - prev.marginPercent : null} suffix=" п.п." vs={vs} />}
        </Kpi>
        <Kpi icon={<Boxes size={15} />} label="Залишки на складі" value={formatCurrency(stock.cost)} onClick={() => onNavigate('inventory')} title="У закупівельних цінах">
          <span>{stock.units} шт. · у роздрібі {formatCurrency(stock.retail)}</span>
        </Kpi>
        <Kpi
          icon={<AlertTriangle size={15} />}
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
        <Card title="Топ-5 товарів" subtitle={`За виручкою · ${PERIOD_LABEL[period].toLowerCase()}`} icon={<Trophy size={18} className="text-brand-accent-dark" />}>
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
            <button type="button" onClick={() => onNavigate('forecasts')} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline">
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
    </div>
  );
};

export default DashboardPage;
