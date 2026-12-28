import React from 'react';
import { Plus, QrCode, Trash2 } from 'lucide-react';
import type { PaymentMethod } from '../../types/store';
import { Segmented } from '../dashboard/widgets';
import { cn, formatCurrency } from '../../lib/utils';
import { METHOD_SHORT, fromCents, toCents } from '../../lib/payments';
import { PART_METHODS, newPart, parseAmount, remainingCents, type DraftPart, type PaymentMode } from '../../lib/cart';

const MODE_LABEL: Record<PaymentMode, string> = { cash: 'Готівка', card: 'Картка', qr: 'QR-переказ', combined: 'Комбінована' };

interface Props {
  mode: PaymentMode;
  parts: DraftPart[];
  total: number;
  onMode: (m: PaymentMode) => void;
  onParts: (parts: DraftPart[]) => void;
  /** Uploaded QR image of the shop, if any. */
  qrImage?: string;
  onShowQr: () => void;
  /** Extra rows (certificate parts) rendered inside the combined list. */
  renderPart?: (p: DraftPart, update: (patch: Partial<DraftPart>) => void, remove: () => void) => React.ReactNode | null;
  /** Buttons to add special parts (e.g. «Сертифікат»). */
  extraAdd?: React.ReactNode;
  /** Amount each part contributes (certificate parts may be capped); defaults to the typed amount. */
  amountOf?: (p: DraftPart) => number;
}

const PaymentPicker: React.FC<Props> = ({ mode, parts, total, onMode, onParts, qrImage, onShowQr, renderPart, extraAdd, amountOf }) => {
  const left = remainingCents(parts, total, amountOf);
  const usesQr = mode === 'qr' || (mode === 'combined' && parts.some(p => p.method === 'qr'));

  const update = (id: string, patch: Partial<DraftPart>) => onParts(parts.map(p => (p.id === id ? { ...p, ...patch } : p)));
  const remove = (id: string) => onParts(parts.filter(p => p.id !== id));
  /** Puts the rest of the amount into this part. */
  const fillRest = (p: DraftPart) => {
    const others = remainingCents(parts.filter(x => x.id !== p.id), total, amountOf);
    if (others > 0) update(p.id, { amount: fromCents(others).toFixed(2).replace(/\.00$/, '') });
  };

  return (
    <div className="space-y-2">
      <span className="block text-[13px] font-semibold text-brand-text/75 ml-1">Оплата</span>
      <Segmented<PaymentMode> label="Спосіб оплати" value={mode} onChange={onMode} options={(Object.keys(MODE_LABEL) as PaymentMode[]).map(k => ({ value: k, label: MODE_LABEL[k] }))} />

      {mode === 'combined' && (
        <div className="rounded-xl border border-brand-accent/25 bg-white/60 p-2.5 space-y-2">
          {parts.map(p => {
            const special = renderPart?.(p, patch => update(p.id, patch), () => remove(p.id));
            if (special) return <React.Fragment key={p.id}>{special}</React.Fragment>;
            return (
              <div key={p.id} className="flex items-center gap-1.5">
                <select
                  aria-label="Спосіб"
                  value={p.method}
                  onChange={e => update(p.id, { method: e.target.value as PaymentMethod })}
                  className="w-[7.5rem] px-2 py-2 bg-white border border-brand-accent/30 rounded-lg text-xs"
                >
                  {PART_METHODS.map(m => <option key={m} value={m}>{METHOD_SHORT[m]}</option>)}
                </select>
                <input
                  aria-label={`Сума: ${METHOD_SHORT[p.method]}`}
                  inputMode="decimal"
                  placeholder="0"
                  value={p.amount}
                  onChange={e => update(p.id, { amount: e.target.value.replace(/[^\d.,]/g, '') })}
                  className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-brand-accent/30 rounded-lg text-sm tabular-nums text-right"
                />
                <button type="button" title="Решту сюди" onClick={() => fillRest(p)} disabled={left <= 0 && toCents(parseAmount(p.amount) || 0) === 0} className="px-2 py-2 rounded-lg text-[11px] font-semibold text-brand-wine-ink hover:bg-brand-accent/12 disabled:opacity-30 whitespace-nowrap">
                  решта
                </button>
                <button type="button" aria-label="Прибрати частину" onClick={() => remove(p.id)} className="p-2 rounded-lg text-red-400 hover:bg-red-50">
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onParts([...parts, newPart(PART_METHODS.find(m => !parts.some(p => p.method === m)) ?? 'cash', left > 0 ? fromCents(left).toFixed(2).replace(/\.00$/, '') : '')])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-brand-accent/35 hover:bg-brand-accent/12"
            >
              <Plus size={13} /> Частина оплати
            </button>
            {extraAdd}
          </div>
          <p
            role="status"
            className={cn(
              'flex justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums',
              left === 0 ? 'bg-green-50 text-green-800' : left > 0 ? 'bg-amber-50 text-amber-900' : 'bg-red-50 text-red-700'
            )}
          >
            <span>{left === 0 ? 'Суму розподілено повністю' : left > 0 ? 'Залишилось розподілити' : 'Більше, ніж до сплати'}</span>
            {left !== 0 && <span>{formatCurrency(fromCents(Math.abs(left)))}</span>}
          </p>
        </div>
      )}

      {usesQr && (
        <div className="flex items-center gap-3 rounded-xl border border-brand-accent/25 bg-white/60 p-2.5">
          {qrImage ? (
            <>
              <img src={qrImage} alt="QR-код для оплати" className="size-14 rounded-md bg-paper object-contain p-0.5" />
              <span className="flex-1 text-xs text-brand-text/65">Покажіть покупцю QR-код для переказу.</span>
              <button type="button" onClick={onShowQr} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-primary text-brand-on-primary text-xs font-semibold hover:bg-brand-primary-dark">
                <QrCode size={14} /> Показати покупцю
              </button>
            </>
          ) : (
            <span className="text-xs text-brand-text/65">
              <QrCode size={14} className="inline mr-1 -mt-0.5 text-brand-accent-dark" />
              QR-код магазину ще не завантажено — додайте його в Налаштуваннях → «Оплата й чеки».
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default PaymentPicker;
