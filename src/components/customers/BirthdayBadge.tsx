import React from 'react';
import { cn } from '../../lib/utils';

/** Round counter in the accent colour (sidebar, tabs). `dot` = small corner badge on a collapsed-sidebar icon. */
const BirthdayBadge: React.FC<{ count: number; title?: string; dot?: boolean; className?: string }> = ({ count, title, dot, className }) =>
  count > 0 ? (
    <span
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-brand-primary text-brand-on-primary font-bold tabular-nums leading-none',
        dot ? 'absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 text-[10px] ring-2 ring-[var(--color-surface-sidebar)]' : 'min-w-5 h-5 px-1.5 text-[11px]',
        className
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

export default BirthdayBadge;
