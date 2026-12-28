import React from 'react';
import { Ticket, Trash2 } from 'lucide-react';
import type { DraftPart } from '../../lib/cart';
import { CERT_STATUS_CLASS, CERT_STATUS_LABEL, type CertCoverage } from '../../lib/certificates';
import { cn, formatCurrency } from '../../lib/utils';

/** «Сертифікат» part of a combined payment: number → face value, status and the amount it covers. */
const CertificatePartRow: React.FC<{ part: DraftPart; info?: CertCoverage; onNumber: (n: string) => void; onRemove: () => void }> = ({ part, info, onNumber, onRemove }) => {
  const id = React.useId();
  const typed = part.certificateNo ?? '';
  return (
    <div className="rounded-lg border border-brand-accent/25 bg-white p-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 w-[7.5rem] px-2 text-xs font-semibold text-brand-text/75">
          <Ticket size={13} className="text-brand-accent-dark" /> Сертифікат
        </span>
        <input
          aria-label="Номер сертифіката"
          aria-describedby={`${id}-info`}
          inputMode="numeric"
          placeholder="№ 0001"
          maxLength={4}
          value={typed}
          onChange={e => onNumber(e.target.value.replace(/\D/g, '').slice(0, 4))}
          className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-brand-accent/30 rounded-lg text-sm tabular-nums"
        />
        <span className="w-[4.2rem] text-right text-sm font-semibold tabular-nums">{info && info.amount > 0 ? formatCurrency(info.amount) : '—'}</span>
        <button type="button" aria-label="Прибрати сертифікат" onClick={onRemove} className="p-2 rounded-lg text-red-400 hover:bg-red-50">
          <Trash2 size={14} />
        </button>
      </div>
      <div id={`${id}-info`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] pl-1" aria-live="polite">
        {info?.cert && (
          <>
            <span className="font-semibold">Номінал {formatCurrency(info.cert.nominal)}</span>
            <span className={cn('px-1.5 py-0.5 rounded-full border font-semibold', CERT_STATUS_CLASS[info.cert.status])}>{CERT_STATUS_LABEL[info.cert.status]}</span>
          </>
        )}
        {typed && info?.error && <span className="text-red-600 font-medium">{info.error}</span>}
        {!typed && <span className="text-brand-text/50">Введіть номер із бланка</span>}
      </div>
    </div>
  );
};

export default CertificatePartRow;
