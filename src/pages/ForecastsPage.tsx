import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarRange, ChevronDown, Info, Snowflake, TrendingDown } from 'lucide-react';
import { Card, Empty, Segmented } from '../components/dashboard/widgets';
import { useAnalyticsBase } from '../hooks/useAnalytics';
import { cn, formatCurrency } from '../lib/utils';
import { LOW_MARGIN_THRESHOLD, type InventoryPreset } from '../lib/inventory';
import type { TabId } from '../lib/navigation';
import {
  LONG_HORIZONS, addDays, leastProfitable, runRateForecast, startOfDay, type ForecastConfidence, type PeriodRange,
} from '../lib/analytics';

interface ForecastsPageProps {
  onNavigate: (tab: TabId, preset?: InventoryPreset) => void;
}

type AnalysisDays = (typeof LONG_HORIZONS)[number]['days'];
const VISIBLE_ROWS = 8;

const CONFIDENCE: Record<ForecastConfidence, { label: string; cls: string }> = {
  none: { label: 'Немає даних', cls: 'bg-brand-accent/15 text-brand-text/70' },
  low: { label: 'Мало історії', cls: 'bg-orange-100 text-orange-700' },
  medium: { label: 'Середня точність', cls: 'bg-amber-50 text-amber-700' },
  high: { label: 'Надійна база', cls: 'bg-status-olive/25 text-green-800' },
};

const fmtPct = (n: number) => `${Number.isFinite(n) ? n.toFixed(1) : '0'}%`;
const marginTone = (m: number, has: boolean) => (!has ? 'text-brand-text/40' : m < 0 ? 'text-red-600' : m < LOW_MARGIN_THRESHOLD ? 'text-orange-600' : 'text-green-700');

const ForecastsPage: React.FC<ForecastsPageProps> = ({ onNavigate }) => {
  const { data, now, events, commissionRate } = useAnalyticsBase();
  const [analysisDays, setAnalysisDays] = useState<AnalysisDays>(30);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);

  const { basis, horizons } = useMemo(() => runRateForecast(events, now), [events, now]);
  const range = useMemo<PeriodRange>(() => {
    const end = addDays(startOfDay(now), 1);
    return { start: addDays(end, -analysisDays), end, days: analysisDays };
  }, [now, analysisDays]);
  const rows = useMemo(() => leastProfitable(data.products, events, range), [data.products, events, range]);

  const dead = rows.filter(r => r.status === 'dead');
  const frozenDead = dead.reduce((a, r) => a + r.frozenCost, 0);
  const visible = showAll ? rows : rows.slice(0, VISIBLE_ROWS);
  const hasSales = basis.confidence !== 'none';
  const periodLabel = LONG_HORIZONS.find(h => h.days === analysisDays)!.label.toLowerCase();

  const toggle = (id: string) => setExpanded(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Прогнози</h1>
          <p className="text-sm text-brand-text/50">Очікувані виручка й прибуток та товари, які варто пустити в розпродаж</p>
        </div>
        <span className={cn('self-start sm:self-auto text-[11px] font-semibold px-2 py-1 rounded-full', CONFIDENCE[basis.confidence].cls)}>
          {CONFIDENCE[basis.confidence].label}
        </span>
      </div>

      {/* ---------- Revenue & profit forecast ---------- */}
      <section className="space-y-3">
        {!hasSales ? (
          <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900">
            <Info size={18} className="shrink-0 mt-0.5" />
            <p>Продажів ще немає — прогноз з’явиться після перших чеків. Нижче вже видно товари на складі, які не продаються.</p>
          </div>
        ) : (
          basis.confidence === 'low' && (
            <div className="flex items-start gap-3 p-3 rounded-xl border border-orange-200 bg-orange-50 text-sm text-orange-800">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <p>Історія коротка ({basis.days} дн., з продажами — {basis.activeDays}). Прогноз орієнтовний і уточнюватиметься з кожним днем.</p>
            </div>
          )
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {horizons.map(h => (
            <div key={h.days} className="card p-5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-brand-accent-dark">
                  <CalendarRange size={15} /> {h.label}
                </span>
                <span className="text-[11px] text-brand-text/45">{h.days} днів</span>
              </div>
              <div className="mt-3 text-[11px] uppercase font-semibold text-brand-text/50">Виручка</div>
              <div className="text-2xl font-bold tabular-nums truncate">{hasSales ? formatCurrency(h.revenue) : '—'}</div>
              {hasSales && h.range > 0 && (
                <div className="text-[11px] text-brand-text/45 tabular-nums">
                  ≈ {formatCurrency(Math.max(0, h.revenue - h.range))} – {formatCurrency(h.revenue + h.range)}
                </div>
              )}
              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-brand-text/60">Валовий прибуток</dt>
                  <dd className={cn('tabular-nums font-medium', h.grossProfit < 0 && 'text-red-600')}>{hasSales ? formatCurrency(h.grossProfit) : '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-brand-text/60" title={commissionRate > 0 ? `Валовий прибуток мінус еквайринг ${commissionRate}% з безготівкових оплат` : 'Комісію еквайрингу не задано — чистий дорівнює валовому'}>
                    Чистий прибуток
                  </dt>
                  <dd className={cn('tabular-nums font-bold', h.netProfit < 0 && 'text-red-600')}>{hasSales ? formatCurrency(h.netProfit) : '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-brand-text/60">Середня маржа</dt>
                  <dd className={cn('tabular-nums font-medium', marginTone(h.marginPercent, h.revenue > 0))}>{h.revenue > 0 ? fmtPct(h.marginPercent) : '—'}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>

        <p className="text-xs text-brand-text/50">
          {hasSales ? (
            <>
              Розрахунок: середньодобові показники за останні <b>{basis.days}</b> дн. (виручка {formatCurrency(basis.avgRevenue)}, валовий прибуток{' '}
              {formatCurrency(basis.avgProfit)}) × кількість днів. Уже враховано знижки, повернення та собівартість
              {commissionRate > 0 ? `; чистий прибуток — після еквайрингу ${commissionRate}%` : ''}. Сезонні піки та акції не прогнозуються.
            </>
          ) : (
            'Прогноз рахується з середньодобових виручки й прибутку за останні до 90 днів.'
          )}
        </p>
      </section>

      {/* ---------- Dead stock & least profitable ---------- */}
      <Card
        title="Неліквід та позиції з найменшим прибутком"
        subtitle="Товари на складі, які не продавалися або заробили найменше — кандидати на розпродаж"
        icon={<TrendingDown size={18} className="text-brand-accent-dark" />}
        actions={
          <Segmented<AnalysisDays>
            label="Період аналізу"
            value={analysisDays}
            onChange={v => {
              setAnalysisDays(v);
              setShowAll(false);
            }}
            options={LONG_HORIZONS.map(h => ({ value: h.days, label: h.label }))}
          />
        }
      >
        {rows.length === 0 ? (
          <Empty>На складі немає товарів із залишком.</Empty>
        ) : (
          <>
            {dead.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 p-3 rounded-xl bg-sky-50 text-sm text-sky-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Snowflake size={15} /> Не продавались за {periodLabel}: {dead.length} {dead.length === 1 ? 'товар' : 'товарів'}
                </span>
                <span>
                  заморожено <b className="tabular-nums">{formatCurrency(frozenDead)}</b> у закупівельних цінах
                </span>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[720px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-brand-text/50 border-b border-brand-accent/15">
                    <th className="py-2 pr-2 font-semibold">Товар</th>
                    <th className="py-2 px-2 font-semibold text-right">Залишок</th>
                    <th className="py-2 px-2 font-semibold text-right">Заморожено</th>
                    <th className="py-2 px-2 font-semibold text-right">Продано</th>
                    <th className="py-2 px-2 font-semibold text-right">Прибуток</th>
                    <th className="py-2 pl-2" />
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {visible.map(r => {
                    const open = expanded.includes(r.product.id);
                    const multi = r.variants.length > 1;
                    return (
                      <React.Fragment key={r.product.id}>
                        <tr className="border-b border-brand-accent/10">
                          <td className="py-2.5 pr-2">
                            <button
                              type="button"
                              onClick={() => multi && toggle(r.product.id)}
                              aria-expanded={multi ? open : undefined}
                              className={cn('flex items-start gap-1.5 text-left', multi ? 'cursor-pointer' : 'cursor-default')}
                            >
                              <ChevronDown size={14} className={cn('mt-1 shrink-0 transition-transform', multi ? 'text-brand-text/50' : 'invisible', open ? 'rotate-0' : '-rotate-90')} />
                              <span className="min-w-0">
                                <span className="font-medium block truncate max-w-[16rem]">{r.product.name}</span>
                                <span className="text-xs text-brand-text/50">
                                  {r.product.category} · {r.product.sku}
                                  {multi && ` · ${r.variants.length} варіантів`}
                                </span>
                              </span>
                            </button>
                          </td>
                          <td className="py-2.5 px-2 text-right">{r.stock} шт.</td>
                          <td className="py-2.5 px-2 text-right font-semibold">{formatCurrency(r.frozenCost)}</td>
                          <td className="py-2.5 px-2 text-right">
                            {r.status === 'dead' ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 whitespace-nowrap">не продавався</span>
                            ) : (
                              `${r.unitsSold} шт.`
                            )}
                          </td>
                          <td className={cn('py-2.5 px-2 text-right font-semibold', r.profit < 0 ? 'text-red-600' : r.status === 'dead' ? 'text-brand-text/40' : '')}>
                            {formatCurrency(r.profit)}
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            <button type="button" onClick={() => onNavigate('inventory', { search: r.product.sku })} className="text-xs text-brand-accent-dark hover:underline whitespace-nowrap">
                              Знижка
                            </button>
                          </td>
                        </tr>
                        {open &&
                          r.variants.map(v => (
                            <tr key={v.variant.id} className="bg-brand-accent/5 text-xs border-b border-brand-accent/5">
                              <td className="py-1.5 pr-2 pl-7 text-brand-text/70">
                                {v.variant.size || '—'}
                                {v.variant.color && ` · ${v.variant.color}`}
                              </td>
                              <td className="py-1.5 px-2 text-right">{v.stock} шт.</td>
                              <td className="py-1.5 px-2 text-right">{formatCurrency(v.frozenCost)}</td>
                              <td className="py-1.5 px-2 text-right">{v.unitsSold > 0 ? `${v.unitsSold} шт.` : <span className="text-sky-700">0</span>}</td>
                              <td className={cn('py-1.5 px-2 text-right', v.profit < 0 && 'text-red-600')}>{formatCurrency(v.profit)}</td>
                              <td />
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > VISIBLE_ROWS && (
              <button type="button" onClick={() => setShowAll(s => !s)} className="mt-3 text-xs font-semibold text-brand-accent-dark hover:underline">
                {showAll ? 'Згорнути' : `Показати всі (${rows.length})`}
              </button>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

export default ForecastsPage;
