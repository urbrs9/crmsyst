import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export const Segmented = <T extends string | number>({ value, options, onChange, label, onDark }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
  /** Translucent variant for use on the wine hero. */
  onDark?: boolean;
}) => (
  <div
    role="group"
    aria-label={label}
    className={cn(
      'inline-flex max-w-full overflow-x-auto rounded-full p-1 gap-0.5',
      onDark ? 'bg-paper/12 border border-paper/20' : 'border border-white/70 bg-[var(--color-glass)] backdrop-blur shadow-[inset_0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_5%,_transparent)]'
    )}
  >
    {options.map(o => (
      <button
        key={String(o.value)}
        type="button"
        onClick={() => onChange(o.value)}
        aria-pressed={o.value === value}
        className={cn(
          'px-3 py-1.5 text-xs font-semibold rounded-full transition-[background-color,color,box-shadow] whitespace-nowrap',
          onDark
            ? o.value === value ? 'bg-paper text-brand-wine shadow-sm' : 'text-brand-on-primary/75 hover:text-brand-on-primary hover:bg-paper/10'
            : o.value === value ? 'bg-brand-primary text-brand-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_2px_6px_-2px_color-mix(in_oklab,_var(--color-brand-primary-dark)_70%,_transparent)]' : 'text-brand-text/65 hover:text-brand-text hover:bg-brand-accent/12'
        )}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const Delta: React.FC<{ value: number | null; suffix?: string; vs: string }> = ({ value, suffix = '%', vs }) => {
  if (value === null || !Number.isFinite(value)) return <span className="text-[11px] text-brand-text/40">немає даних для порівняння</span>;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center text-[11px] font-semibold', up ? 'text-green-700' : 'text-red-600')} title={`Порівняно з: ${vs}`}>
      <Icon size={13} />
      {up ? '+' : ''}
      {value.toFixed(1)}
      {suffix}
      <span className="ml-1 font-normal text-brand-text/40 truncate">vs {vs}</span>
    </span>
  );
};

/** Tiny trend line for a KPI card; draws nothing when there is no variation. */
export const Sparkline: React.FC<{ values: number[]; className?: string }> = ({ values, className }) => {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return null;
  const W = 72, H = 26;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - ((v - min) / (max - min)) * (H - 4)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className={cn('overflow-visible', className)} aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const Kpi: React.FC<{
  icon: React.ReactNode; label: string; value: string; tone?: string; children?: React.ReactNode; onClick?: () => void; title?: string; spark?: number[];
}> = ({ icon, label, value, tone, children, onClick, title, spark }) => {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="size-9 rounded-full bg-white/75 border border-white text-brand-wine-ink flex items-center justify-center shadow-[0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_8%,_transparent)]">
          {icon}
        </span>
        {spark && <Sparkline values={spark} className="text-brand-wine-ink/70" />}
      </div>
      <div className={cn('mt-4 text-[1.35rem] leading-tight font-extrabold tracking-[-0.03em] tabular-nums truncate', tone ?? 'text-brand-text')}>{value}</div>
      <div className="mt-0.5 text-xs font-semibold text-brand-text/70 truncate">{label}</div>
      {children && <div className="mt-1.5 space-y-0.5 text-xs text-brand-text/55">{children}</div>}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} title={title} className="card p-5 text-left min-w-0">
      {body}
    </button>
  ) : (
    <div className="card p-5 min-w-0" title={title}>
      {body}
    </div>
  );
};

export const Card: React.FC<{ title: string; icon?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; subtitle?: string }> = ({
  title, icon, actions, children, className, subtitle,
}) => (
  <section className={cn('card p-5 sm:p-6 min-w-0', className)}>
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-bold tracking-[-0.015em] text-brand-text">
          {icon}
          {title}
        </h2>
        {subtitle && <p className="text-xs text-brand-text/50 mt-0.5">{subtitle}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>
);

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm text-brand-text/50 py-6 text-center border border-dashed border-brand-accent/30 rounded-2xl">{children}</p>
);

/** Horizontal one-hue bar with the value as text (never colour alone). */
export const ShareBar: React.FC<{ share: number; negative?: boolean; className?: string }> = ({ share, negative, className }) => (
  <div className={cn('h-2 rounded-full bg-brand-accent/15 overflow-hidden', className)}>
    <div
      className={cn('h-full rounded-full transition-[width] duration-500', negative ? 'bg-red-400' : 'bg-gradient-to-r from-brand-rose to-brand-wine')}
      style={{ width: `${Math.min(100, Math.max(0, Number.isFinite(share) ? share * 100 : 0))}%` }}
    />
  </div>
);
