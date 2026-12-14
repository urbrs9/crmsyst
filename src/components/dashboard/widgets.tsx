import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export const Segmented = <T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) => (
  <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl border border-brand-accent/30 bg-white/80 p-1 gap-0.5 shadow-[inset_0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_5%,_transparent)]">
    {options.map(o => (
      <button
        key={String(o.value)}
        type="button"
        onClick={() => onChange(o.value)}
        aria-pressed={o.value === value}
        className={cn(
          'px-3 py-1.5 text-xs font-semibold rounded-lg transition-[background-color,color,box-shadow] whitespace-nowrap',
          o.value === value ? 'bg-brand-primary text-brand-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_2px_6px_-2px_color-mix(in_oklab,_var(--color-brand-primary-dark)_70%,_transparent)]' : 'text-brand-text/65 hover:text-brand-text hover:bg-brand-accent/12'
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

export const Kpi: React.FC<{
  icon: React.ReactNode; label: string; value: string; tone?: string; children?: React.ReactNode; onClick?: () => void; title?: string;
}> = ({ icon, label, value, tone, children, onClick, title }) => {
  const body = (
    <>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-brand-accent-dark">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className={cn('mt-2 text-[1.65rem] leading-tight font-extrabold tracking-[-0.03em] tabular-nums truncate', tone ?? 'text-brand-text')}>{value}</div>
      {children && <div className="mt-1.5 space-y-0.5 text-xs text-brand-text/60">{children}</div>}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} title={title} className="card p-5 text-left hover:border-brand-accent/60 min-w-0">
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
  <section className={cn('card p-5 min-w-0', className)}>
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
  <p className="text-sm text-brand-text/50 py-6 text-center border border-dashed border-brand-accent/25 rounded-xl">{children}</p>
);

/** Horizontal one-hue bar with the value as text (never colour alone). */
export const ShareBar: React.FC<{ share: number; negative?: boolean; className?: string }> = ({ share, negative, className }) => (
  <div className={cn('h-2 rounded-full bg-brand-accent/15 overflow-hidden', className)}>
    <div
      className={cn('h-full rounded-full transition-[width] duration-500', negative ? 'bg-red-400' : 'bg-gradient-to-r from-brand-primary to-brand-primary-dark')}
      style={{ width: `${Math.min(100, Math.max(0, Number.isFinite(share) ? share * 100 : 0))}%` }}
    />
  </div>
);
