import React, { useMemo, useState } from 'react';
import { Ban, Search, Ticket, TicketCheck, Wallet } from 'lucide-react';
import type { CertificateStatus, GiftCertificate } from '../types/store';
import { useStore } from '../context/StoreContext';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { Segmented } from '../components/dashboard/widgets';
import SellCertificateDialog from '../components/certificates/SellCertificateDialog';
import { CERT_STATUS_CLASS, CERT_STATUS_LABEL, certLabel, certificateSummary, normalizeCertNumber } from '../lib/certificates';
import { METHOD_SHORT, paymentSplit } from '../lib/payments';
import { cn, formatCurrency } from '../lib/utils';

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });
type StatusFilter = 'all' | CertificateStatus;
const FILTER_LABEL: Record<StatusFilter, string> = { all: 'Усі', active: 'Активні', used: 'Використані', void: 'Анульовані' };

const VoidDialog: React.FC<{ cert: GiftCertificate | null; onClose: () => void }> = ({ cert, onClose }) => {
  const { voidCertificate } = useStore();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cert) return;
    const r = voidCertificate(cert.id, reason);
    if (!r.ok) return setError(r.error);
    onClose();
  };
  return (
    <Modal isOpen={!!cert} onClose={onClose} title={cert ? `Анулювати сертифікат ${certLabel(cert)}` : ''} className="max-w-md">
      {cert && (
        <form onSubmit={submit} noValidate className="space-y-4 text-sm">
          <p className="text-brand-text/65">
            Номінал {formatCurrency(cert.nominal)}. Після анулювання ним не можна буде розрахуватися. Гроші за нього автоматично не повертаються.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="void-reason" className="block text-[13px] font-semibold text-brand-text/75 ml-1">Причина *</label>
            <textarea
              id="void-reason"
              rows={3}
              autoFocus
              value={reason}
              onChange={e => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="Наприклад: бланк зіпсовано, покупець повернув гроші"
              className="w-full px-4 py-2.5 bg-white border border-brand-accent/30 rounded-xl"
            />
          </div>
          {error && <p role="alert" className="text-red-600 font-medium">{error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>Скасувати</Button>
            <Button type="submit" variant="danger" className="flex-1" disabled={reason.trim().length < 3}>Анулювати</Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

const CertificatesPage: React.FC = () => {
  const { data } = useStore();
  const { certificates, customers, sales } = data;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sellOpen, setSellOpen] = useState(false);
  const [voiding, setVoiding] = useState<GiftCertificate | null>(null);

  const summary = useMemo(() => certificateSummary(certificates, -Infinity, Infinity), [certificates]);
  const custName = useMemo(() => new Map(customers.map(c => [c.id, c.name])), [customers]);
  const saleNo = useMemo(() => new Map(sales.map(s => [s.id, s.orderNumber])), [sales]);

  const list = useMemo(() => {
    const digits = query.replace(/\D/g, '');
    const exact = normalizeCertNumber(query);
    return certificates
      .filter(c => status === 'all' || c.status === status)
      .filter(c => !digits || c.number.includes(digits) || c.number === exact)
      .sort((a, b) => b.soldAt - a.soldAt);
  }, [certificates, query, status]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Сертифікати</h1>
          <p className="text-sm text-brand-text/50">Подарункові сертифікати: продаж, використання й анулювання</p>
        </div>
        <Button onClick={() => setSellOpen(true)}>
          <Ticket size={18} className="mr-2" /> Продати сертифікат
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-brand-accent-dark"><Wallet size={15} /> Активні</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatCurrency(summary.activeAmount)}</div>
          <div className="text-xs text-brand-text/50">{summary.activeCount} шт. — зобов’язання перед покупцями</div>
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-brand-accent-dark"><TicketCheck size={15} /> Використані</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatCurrency(summary.usedAmount)}</div>
          <div className="text-xs text-brand-text/50">{summary.usedCount} шт. · залишок, що згорів: {formatCurrency(summary.lostAmount)}</div>
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-brand-accent-dark"><Ticket size={15} /> Продано за весь час</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatCurrency(summary.soldAmount)}</div>
          <div className="text-xs text-brand-text/50">{summary.soldCount} шт. · передоплата, не виручка</div>
        </div>
      </div>

      <div className="card p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/40 size-5" />
          <input
            type="search"
            inputMode="numeric"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Пошук за номером, наприклад 0057"
            aria-label="Пошук сертифіката за номером"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl"
          />
        </div>
        <Segmented<StatusFilter> label="Статус" value={status} onChange={setStatus} options={(Object.keys(FILTER_LABEL) as StatusFilter[]).map(k => ({ value: k, label: FILTER_LABEL[k] }))} />
      </div>

      <div className="card">
        {list.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-brand-text/45 text-center px-4">
            <Ticket size={44} strokeWidth={1.5} />
            <p className="mt-3 text-sm font-medium">{certificates.length === 0 ? 'Сертифікатів ще немає' : 'Нічого не знайдено'}</p>
            {certificates.length === 0 && (
              <Button size="sm" className="mt-4" onClick={() => setSellOpen(true)}>Продати перший сертифікат</Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-brand-text/50 border-b border-brand-accent/15">
                  <th className="py-3 px-4 font-semibold">Номер</th>
                  <th className="py-3 px-4 font-semibold text-right">Номінал</th>
                  <th className="py-3 px-4 font-semibold">Статус</th>
                  <th className="py-3 px-4 font-semibold">Продано</th>
                  <th className="py-3 px-4 font-semibold">Використано</th>
                  <th className="py-3 px-4 font-semibold">Покупець</th>
                  <th className="py-3 px-4" />
                </tr>
              </thead>
              <tbody>
                {list.map(c => (
                  <tr key={c.id} className="border-b border-brand-accent/10 align-top">
                    <td className="py-3 px-4 font-bold tabular-nums">{certLabel(c)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatCurrency(c.nominal)}</td>
                    <td className="py-3 px-4">
                      <span className={cn('inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border', CERT_STATUS_CLASS[c.status])}>{CERT_STATUS_LABEL[c.status]}</span>
                      {c.status === 'void' && c.voidReason && <div className="mt-1 text-xs text-brand-text/55 max-w-[14rem]">{c.voidReason}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {dateFmt.format(c.soldAt)}
                      {c.payments.length > 0 && (
                        <div className="text-brand-text/50">{paymentSplit(c.payments).map(p => METHOD_SHORT[p.method]).join(' + ')}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {c.status === 'used' && c.usedAt ? (
                        <>
                          {dateFmt.format(c.usedAt)}
                          <div className="text-brand-text/55">
                            чек {c.usedSaleId ? saleNo.get(c.usedSaleId) ?? '—' : '—'} · {formatCurrency(c.usedAmount ?? c.nominal)}
                            {(c.usedAmount ?? c.nominal) < c.nominal && <span className="text-amber-800"> (згоріло {formatCurrency(c.nominal - (c.usedAmount ?? c.nominal))})</span>}
                          </div>
                        </>
                      ) : c.status === 'void' && c.voidedAt ? (
                        <span className="text-brand-text/50">анульовано {dateFmt.format(c.voidedAt)}</span>
                      ) : (
                        <span className="text-brand-text/40">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">{c.customerId ? custName.get(c.customerId) ?? '—' : <span className="text-brand-text/40">не вказано</span>}</td>
                    <td className="py-3 px-4 text-right">
                      {c.status === 'active' && (
                        <button type="button" onClick={() => setVoiding(c)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline whitespace-nowrap">
                          <Ban size={13} /> Анулювати
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SellCertificateDialog key={sellOpen ? 'open' : 'closed'} open={sellOpen} onClose={() => setSellOpen(false)} />
      <VoidDialog key={voiding?.id ?? 'none'} cert={voiding} onClose={() => setVoiding(null)} />
    </div>
  );
};

export default CertificatesPage;
