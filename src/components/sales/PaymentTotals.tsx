import React from 'react';
import { Banknote, CreditCard, QrCode, Ticket } from 'lucide-react';
import type { PaymentMethod } from '../../types/store';
import { METHOD_SHORT, type PaymentBreakdown } from '../../lib/payments';
import { cn, formatCurrency } from '../../lib/utils';

export const METHOD_ICON: Record<PaymentMethod, React.ComponentType<{ size?: number; className?: string }>> = {
  cash: Banknote,
  card: CreditCard,
  qr: QrCode,
  certificate: Ticket,
};

/** Net money by payment method for a period (received minus refunds), plus old sales without a split. */
const PaymentTotals: React.FC<{
  breakdown: PaymentBreakdown;
  className?: string;
  compact?: boolean;
  /** Certificates sold in the period: money in the till, but a prepayment rather than revenue. */
  certSales?: { count: number; amount: number };
}> = ({ breakdown, className, compact, certSales }) => (
  <div className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2', className)}>
    {breakdown.rows.map(r => {
      const Icon = METHOD_ICON[r.method];
      return (
        <div key={r.method} className="rounded-xl border border-brand-accent/20 bg-white/60 px-3 py-2 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-brand-text/60">
            <Icon size={13} className="text-brand-accent-dark shrink-0" />
            <span className="truncate">{r.method === 'certificate' ? 'Сертифікатами' : METHOD_SHORT[r.method]}</span>
          </div>
          <div className={cn('font-bold tabular-nums truncate', compact ? 'text-sm' : 'text-base')}>{formatCurrency(r.net)}</div>
          {r.refunded > 0 && <div className="text-[11px] text-brand-text/50 tabular-nums">повернено {formatCurrency(r.refunded)}</div>}
        </div>
      );
    })}
    {certSales && certSales.count > 0 && (
      <p className={cn('text-[11px] text-brand-text/55', compact ? 'col-span-2 sm:col-span-4' : 'col-span-2')}>
        Окремо продано сертифікатів: {certSales.count} на {formatCurrency(certSales.amount)} — це передоплата, у виручку вона потрапить, коли сертифікатом розрахуються.
      </p>
    )}
    {breakdown.unknown.sales > 0 && (
      <p className={cn('text-[11px] text-brand-text/55', compact ? 'col-span-2 sm:col-span-4' : 'col-span-2')}>
        Ще {formatCurrency(breakdown.unknown.net)} — старі продажі зі «Змішаною» оплатою без розбивки за способами.
      </p>
    )}
  </div>
);

export default PaymentTotals;
