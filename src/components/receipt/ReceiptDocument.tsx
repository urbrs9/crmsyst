import React from 'react';
import type { ReceiptDoc, ReceiptFormat } from '../../lib/receipt';
import { formatCurrency } from '../../lib/utils';

const dt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * The printable document. Always black on white (paper), independent of the app theme,
 * so the screen preview matches what comes out of the printer.
 */
const ReceiptDocument: React.FC<{ doc: ReceiptDoc; format: ReceiptFormat }> = ({ doc, format }) => {
  const narrow = format === '80mm';
  const money = (n: number) => formatCurrency(n);
  const row = (label: React.ReactNode, value: React.ReactNode, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums text-right">{value}</span>
    </div>
  );
  return (
    <article className={`receipt-doc bg-paper text-[#000] ${narrow ? 'receipt-80 text-[11px] leading-snug' : 'receipt-a4 text-[13px] leading-normal'}`} style={{ fontFamily: 'var(--font-sans)' }}>
      <header className={narrow ? 'text-center' : 'flex justify-between items-start gap-6'}>
        <div>
          <div className={narrow ? 'text-[13px] font-bold' : 'text-lg font-bold'}>{doc.store.name}</div>
          {(doc.store.address || doc.store.city) && <div>{[doc.store.address, doc.store.city].filter(Boolean).join(', ')}</div>}
        </div>
        <div className={narrow ? 'mt-2' : 'text-right'}>
          <div className={narrow ? 'text-[13px] font-bold' : 'text-xl font-extrabold'}>{doc.title}</div>
          <div>
            {doc.kind === 'refund' ? 'До продажу' : 'Продаж'} {doc.orderNumber}
          </div>
          <div>{dt.format(doc.at)}</div>
          {doc.soldAt !== undefined && <div>Куплено: {dt.format(doc.soldAt)}</div>}
        </div>
      </header>

      <hr className="my-2 border-0 border-t border-dashed border-[#000]" />

      {narrow ? (
        <ul className="space-y-1.5">
          {doc.lines.map((l, i) => (
            <li key={i}>
              <div className="font-semibold">{l.name}</div>
              <div className="text-[10px]">{[l.size, l.color].filter(Boolean).join(', ') || '—'}</div>
              {row(`${l.quantity} × ${money(l.price)}`, money(l.sum))}
            </li>
          ))}
        </ul>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left border-b border-[#000]">
              <th className="py-1.5 pr-2 font-semibold">Назва</th>
              <th className="py-1.5 px-2 font-semibold">Розмір</th>
              <th className="py-1.5 px-2 font-semibold">Колір</th>
              <th className="py-1.5 px-2 font-semibold text-right">К-сть</th>
              <th className="py-1.5 px-2 font-semibold text-right">Ціна</th>
              <th className="py-1.5 pl-2 font-semibold text-right">Сума</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l, i) => (
              <tr key={i} className="border-b border-[#0003]">
                <td className="py-1.5 pr-2">{l.name}</td>
                <td className="py-1.5 px-2">{l.size || '—'}</td>
                <td className="py-1.5 px-2">{l.color || '—'}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{l.quantity}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{money(l.price)}</td>
                <td className="py-1.5 pl-2 text-right tabular-nums">{money(l.sum)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className={`mt-2 space-y-0.5 ${narrow ? '' : 'ml-auto w-72'}`}>
        {doc.discount > 0 && (
          <>
            {row('Сума без знижки', money(doc.subtotal))}
            {row('Знижка', `−${money(doc.discount)}`)}
          </>
        )}
        <div className={narrow ? 'text-[13px]' : 'text-base'}>{row(doc.kind === 'sale' ? 'Разом до сплати' : 'Сума повернення', money(doc.total), true)}</div>
      </div>

      <hr className="my-2 border-0 border-t border-dashed border-[#000]" />

      <section className={`space-y-0.5 ${narrow ? '' : 'w-96'}`}>
        <div className="font-semibold">{doc.kind === 'sale' ? 'Оплата' : 'Як повернуто гроші'}</div>
        {doc.payments.map((p, i) => <React.Fragment key={i}>{row(p.label, p.amount === null ? 'без розбивки' : money(p.amount))}</React.Fragment>)}
        {doc.certificates.map((c, i) => (
          <div key={`c${i}`}>
            {row(`${c.label} (номінал ${money(c.nominal)})`, doc.kind === 'sale' ? `списано ${money(c.applied)}` : '')}
            {c.note && <div className="text-[0.9em]">{c.note}</div>}
          </div>
        ))}
      </section>

      <section className="mt-2 space-y-0.5">
        {row('Продавець', doc.seller)}
        {doc.customer && row('Клієнт', doc.customer)}
      </section>

      <footer className="mt-3 pt-2 border-t border-dashed border-[#000] text-center font-semibold">Не є фіскальним документом</footer>
    </article>
  );
};

export default ReceiptDocument;
