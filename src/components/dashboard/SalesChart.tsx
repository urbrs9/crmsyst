import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ForecastDay, SeriesPoint } from '../../lib/analytics';
import { formatCurrency } from '../../lib/utils';
import { useTheme, type ThemeId } from '../../lib/theme';
import { useColorsVersion } from '../../lib/appearance';

/** "#rrggbb" + alpha → rgba(); other colour strings are returned as they are. */
const alpha = (c: string, a: number) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.trim());
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : c;
};

/**
 * Chart colours from the current CSS variables (theme + Settings → «Вигляд»). SVG attributes can't take
 * var(), so the resolved values are read once per theme/colour change.
 */
function readPalette(theme: ThemeId) {
  const fb = FALLBACK[theme];
  if (typeof window === 'undefined') return fb;
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const accent = v('--color-brand-accent', fb.forecast);
  const accentDark = v('--color-brand-accent-dark', fb.revenue);
  const text = v('--color-brand-text', fb.profit);
  return {
    revenue: theme === 'dark' ? accent : accentDark,
    forecast: theme === 'dark' ? alpha(accent, 0.55) : accent,
    forecastFill: alpha(accent, theme === 'dark' ? 0.18 : 0.45),
    profit: text,
    grid: alpha(text, 0.08),
    axis: alpha(text, 0.55),
    surface: v('--color-brand-card', fb.surface),
  };
}

interface SalesChartProps {
  history: SeriesPoint[];
  forecast: ForecastDay[];
  /** History points are hours of one day (the "Today" period). */
  hourly?: boolean;
}

interface Bucket {
  start: number;
  end: number; // inclusive last day
  revenue: number;
  profit: number;
  orders: number;
  kind: 'actual' | 'forecast';
}

const HEIGHT = 260;
const M = { top: 16, right: 12, bottom: 28, left: 64 };
/** Fallback palette per theme, used only if the CSS variables can't be read. */
const FALLBACK = {
  beige: {
    revenue: '#A4907C', // brand-accent-dark
    forecast: '#C8B6A6', // brand-accent
    forecastFill: 'rgba(200,182,166,0.45)',
    profit: '#2C2623', // brand-text
    grid: 'rgba(44,38,35,0.08)',
    axis: 'rgba(44,38,35,0.55)',
    surface: '#FDFBF7',
  },
  dark: {
    revenue: '#C8B6A6', // brand accent: the latte bar reads well on espresso
    forecast: '#8C7B6C',
    forecastFill: 'rgba(200,182,166,0.18)',
    profit: '#EEE6DC', // brand-text in dark
    grid: 'rgba(238,230,220,0.08)',
    axis: 'rgba(238,230,220,0.55)',
    surface: '#221E1B', // brand-card in dark
  },
} as const;

const dayFmt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', day: 'numeric', month: 'long' });
const hourFmt = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' });

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${(n / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
}

function niceStep(range: number, ticks: number) {
  const raw = range / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}

/** Groups days into weeks when there are too many bars to read. */
function toBuckets(history: SeriesPoint[], forecast: ForecastDay[]): { buckets: Bucket[]; weekly: boolean } {
  const weekly = history.length + forecast.length > 62;
  const actual: Bucket[] = history.map(d => ({ start: d.start, end: d.start, revenue: d.revenue, profit: d.profit, orders: d.orders, kind: 'actual' }));
  const fc: Bucket[] = forecast.map(d => ({ start: d.start, end: d.start, revenue: d.revenue, profit: d.profit, orders: 0, kind: 'forecast' }));
  if (!weekly) return { buckets: [...actual, ...fc], weekly };

  const group = (list: Bucket[], fromEnd: boolean) => {
    const out: Bucket[] = [];
    const src = fromEnd ? [...list].reverse() : list;
    for (let i = 0; i < src.length; i += 7) {
      const chunk = src.slice(i, i + 7);
      const dates = chunk.map(c => c.start);
      out.push({
        start: Math.min(...dates),
        end: Math.max(...dates),
        revenue: chunk.reduce((a, c) => a + c.revenue, 0),
        profit: chunk.reduce((a, c) => a + c.profit, 0),
        orders: chunk.reduce((a, c) => a + c.orders, 0),
        kind: chunk[0].kind,
      });
    }
    return fromEnd ? out.reverse() : out;
  };
  // History is grouped from the most recent day backwards so the last week is complete.
  return { buckets: [...group(actual, true), ...group(fc, false)], weekly };
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => setWidth(Math.max(280, Math.floor(entries[0].contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const barPath = (x: number, y: number, w: number, h: number, r: number) => {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

const SalesChart: React.FC<SalesChartProps> = ({ history, forecast, hourly = false }) => {
  const theme = useTheme();
  const colorsVersion = useColorsVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- colorsVersion: re-read the CSS colours when the user changes them
  const COLORS = useMemo(() => readPalette(theme), [theme, colorsVersion]);
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const { buckets, weekly } = useMemo(
    () => (hourly ? { buckets: toBuckets(history, []).buckets, weekly: false } : toBuckets(history, forecast)),
    [history, forecast, hourly]
  );

  const innerW = width - M.left - M.right;
  const innerH = HEIGHT - M.top - M.bottom;
  const hasData = buckets.some(b => b.revenue !== 0 || b.profit !== 0);

  const finite = (v: number) => (Number.isFinite(v) ? v : 0);
  const maxV = Math.max(0, ...buckets.map(b => Math.max(finite(b.revenue), finite(b.profit))));
  // Refund-only buckets can be negative.
  const minV = Math.min(0, ...buckets.filter(b => b.kind === 'actual').map(b => Math.min(finite(b.profit), finite(b.revenue))));
  const step = niceStep(Math.max(1, maxV - minV) || 1000, 4);
  const yMax = maxV > 0 ? Math.ceil(maxV / step) * step : step * 4;
  const yMin = minV < 0 ? Math.floor(minV / step) * step : 0;
  const y = (v: number) => M.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;
  const ticks: number[] = [];
  for (let t = yMin; t <= yMax + 1e-9; t += step) ticks.push(t);

  const n = Math.max(1, buckets.length);
  const band = innerW / n;
  const barW = Math.max(2, Math.min(28, band - 2)); // ≥2px gap between bars
  const cx = (i: number) => M.left + band * i + band / 2;

  const firstForecast = buckets.findIndex(b => b.kind === 'forecast');
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));

  const actualIdx = buckets.map((b, i) => (b.kind === 'actual' ? i : -1)).filter(i => i >= 0);
  const profitPath = actualIdx.map((i, k) => `${k ? 'L' : 'M'}${cx(i)},${y(buckets[i].profit)}`).join('');

  const hb = hover !== null ? buckets[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(cx(hover) - 90, 0), width - 180) : 0;

  const rangeLabel = (b: Bucket) =>
    hourly
      ? `${hourFmt.format(b.start)} – ${hourFmt.format(b.start + 3_600_000)}`
      : b.start === b.end
        ? fullFmt.format(b.start)
        : `${dayFmt.format(b.start)} – ${dayFmt.format(b.end)}`;
  const axisLabel = (b: Bucket) => (hourly ? String(new Date(b.start).getHours()).padStart(2, '0') : dayFmt.format(b.start));

  return (
    <div ref={wrapRef} className="relative w-full select-none" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={HEIGHT} role="img" aria-label="Динаміка виручки та прибутку з прогнозом" className="block">
        {ticks.map(t => (
          <g key={`tick${t}`}>
            <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? COLORS.axis : COLORS.grid} strokeWidth={t === 0 ? 1 : 1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={COLORS.axis}>
              {compactMoney(t)}
            </text>
          </g>
        ))}

        {firstForecast > 0 && (
          <g>
            <rect x={M.left + band * firstForecast} y={M.top} width={band * (n - firstForecast)} height={innerH} fill="rgba(200,182,166,0.08)" />
            <line x1={M.left + band * firstForecast} x2={M.left + band * firstForecast} y1={M.top} y2={M.top + innerH} stroke={COLORS.axis} strokeDasharray="3 3" />
            <text x={M.left + band * firstForecast + 6} y={M.top + 10} fontSize={11} fill={COLORS.axis}>
              прогноз →
            </text>
          </g>
        )}

        {buckets.map((b, i) => {
          const top = y(Math.max(0, b.revenue));
          const h = y(Math.min(0, b.revenue)) - top;
          const x = cx(i) - barW / 2;
          const isF = b.kind === 'forecast';
          return (
            <path
              key={`bar${i}`}
              d={barPath(x, top, barW, h, 4)}
              fill={isF ? COLORS.forecast : COLORS.revenue}
              fillOpacity={isF ? 0.45 : hover === null || hover === i ? 1 : 0.55}
              stroke={isF ? COLORS.revenue : 'none'}
              strokeDasharray={isF ? '3 2' : undefined}
              strokeWidth={isF ? 1 : 0}
            />
          );
        })}

        {actualIdx.length > 1 && <path d={profitPath} fill="none" stroke={COLORS.profit} strokeWidth={2} strokeLinejoin="round" />}

        {buckets.map((b, i) =>
          i % labelEvery === 0 || i === firstForecast ? (
            <text key={`lbl${i}`} x={cx(i)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill={COLORS.axis}>
              {axisLabel(b)}
            </text>
          ) : null
        )}

        {hover !== null && hb && (
          <g pointerEvents="none">
            <line x1={cx(hover)} x2={cx(hover)} y1={M.top} y2={M.top + innerH} stroke={COLORS.axis} strokeOpacity={0.4} />
            {hb.kind === 'actual' && <circle cx={cx(hover)} cy={y(hb.profit)} r={4.5} fill={COLORS.profit} stroke={COLORS.surface} strokeWidth={2} />}
          </g>
        )}

        {/* Hit targets wider than the bars */}
        {buckets.map((_, i) => (
          <rect key={`hit${i}`} x={M.left + band * i} y={M.top} width={band} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}

        {!hasData && (
          <text x={M.left + innerW / 2} y={M.top + innerH / 2} textAnchor="middle" fontSize={13} fill={COLORS.axis}>
            {hourly ? 'Сьогодні ще немає продажів' : 'Немає продажів за обраний період'}
          </text>
        )}
      </svg>

      {hb && (
        <div className="pointer-events-none absolute top-0 z-10 w-[180px] rounded-xl border border-brand-accent/20 bg-white/95 shadow-lg p-3 text-xs" style={{ left: tipLeft }}>
          <div className="font-semibold text-brand-text mb-1">
            {rangeLabel(hb)}
            {hb.kind === 'forecast' && <span className="ml-1 text-brand-accent-dark">(прогноз)</span>}
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-brand-text/60">Виручка</span>
            <span className="font-semibold tabular-nums">{formatCurrency(hb.revenue)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-brand-text/60">Прибуток</span>
            <span className="font-semibold tabular-nums">{formatCurrency(hb.profit)}</span>
          </div>
          {hb.kind === 'actual' && (
            <div className="flex justify-between gap-2">
              <span className="text-brand-text/60">Чеків</span>
              <span className="font-semibold tabular-nums">{hb.orders}</span>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-brand-text/70">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ background: COLORS.revenue }} /> Виручка
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-0.5" style={{ background: COLORS.profit }} /> Валовий прибуток
        </span>
        {forecast.length > 0 && !hourly && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm border border-dashed" style={{ background: COLORS.forecastFill, borderColor: COLORS.revenue }} /> Прогноз виручки
          </span>
        )}
        {weekly && <span className="text-brand-text/50">· згруповано по тижнях</span>}
      </div>
    </div>
  );
};

export default SalesChart;
