import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, History, Minus, PackageOpen, Plus, ReceiptText, RotateCcw, Search, ShoppingBag, Ticket, Trash2, X } from 'lucide-react';
import type { Product, Sale } from '../types/store';
import { useStore } from '../context/StoreContext';
import { Card, Empty, Segmented } from '../components/dashboard/widgets';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { cn, formatCurrency } from '../lib/utils';
import {
  addToCart, cartRows, draftPayments, scanBarcode, emptyCart, newPart, parseAmount, remainingCents, type DraftPart, fromLocalInput, loadCart, saleNetTotal, saleSummary, saveCart, toLocalInput,
  type CartDraft,
} from '../lib/cart';
import { addDays, startOfDay } from '../lib/analytics';
import { useNow } from '../hooks/useAnalytics';
import ProductSearch from '../components/sales/ProductSearch';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import PaymentPicker from '../components/sales/PaymentPicker';
import CertificatePartRow from '../components/certificates/CertificatePartRow';
import SellCertificateDialog from '../components/certificates/SellCertificateDialog';
import { certLabel, certificateCoverage, certificateSummary, type CertCoverage } from '../lib/certificates';
import PaymentTotals from '../components/sales/PaymentTotals';
import QrModal from '../components/sales/QrModal';
import ReceiptModal from '../components/receipt/ReceiptModal';
import type { ReceiptKind } from '../lib/receipt';
import { METHOD_SHORT, paymentBreakdown, paymentSplit, refundAllocation, salePaymentLabel, salePayments } from '../lib/payments';
import CategoryFilterSelect from '../components/inventory/CategoryFilterSelect';
import { matchesCategoryFilter, type CategoryFilter } from '../lib/inventory';
import CustomerCombobox from '../components/customers/CustomerCombobox';
import CustomerForm from '../components/customers/CustomerForm';
import { prefillFromQuery } from '../lib/customers';

const STATUS: Record<Sale['status'], { label: string; cls: string }> = {
  completed: { label: 'Продано', cls: 'bg-green-50 text-green-800 border-green-200' },
  partial_refund: { label: 'Частково повернено', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  refunded: { label: 'Повернено', cls: 'bg-red-50 text-red-700 border-red-200' },
};
type HistoryPeriod = 'today' | '7d' | '30d' | 'all';
const HISTORY_LABEL: Record<HistoryPeriod, string> = { today: 'Сьогодні', '7d': '7 днів', '30d': '30 днів', all: 'Весь час' };
const PAGE = 30;

const dateTimeFmt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* ======================================================================
 * Refund dialog
 * ==================================================================== */

const RefundDialog: React.FC<{ sale: Sale | null; onClose: () => void; onDone: (saleId: string) => void }> = ({ sale, onClose, onDone }) => {
  const { data, refundSale } = useStore();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const left = (variantId: string) => {
    const it = sale?.items.find(i => i.variantId === variantId);
    if (!it || !sale) return 0;
    const already = sale.status === 'partial_refund' ? Math.max(0, it.refundedQuantity ?? 0) : 0;
    return Math.max(0, it.quantity - already);
  };

  const total = sale ? sale.items.reduce((a, it) => a + it.price * (1 - it.discount / 100) * (qty[it.variantId] ?? 0), 0) : 0;
  const any = Object.values(qty).some(n => n > 0);
  // How the money goes back: a full refund returns certificates (active again); the rest by the sale's methods.
  const parts = sale ? salePayments(sale) : null;
  const willBeFull = !!sale && sale.items.every(it => (qty[it.variantId] ?? 0) >= left(it.variantId));
  const certParts = parts?.filter(p => p.method === 'certificate') ?? [];
  const certBack = willBeFull ? certParts.reduce((a, p) => a + p.amount, 0) : 0;
  const moneyBack = parts && any ? refundAllocation(parts, Math.max(0, total - certBack), false) : [];
  const certNo = (id?: string) => data.certificates.find(c => c.id === id);

  const confirm = () => {
    if (!sale) return;
    const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([variantId, quantity]) => ({ variantId, quantity }));
    const r = refundSale(sale.id, lines);
    if (!r.ok) return setError(r.error ?? 'Не вдалося оформити повернення');
    onDone(sale.id);
  };

  return (
    <Modal isOpen={!!sale} onClose={onClose} title={sale ? `Повернення · чек ${sale.orderNumber}` : ''} className="max-w-lg">
      {sale && (
        <div className="space-y-4 text-sm">
          <p className="text-brand-text/65">Вкажіть, скільки одиниць повертає покупець. Товар повернеться на склад, а сума — відніметься від виручки сьогоднішнього дня.</p>
          <ul className="space-y-2">
            {sale.items.map(it => {
              const max = left(it.variantId);
              const n = qty[it.variantId] ?? 0;
              return (
                <li key={it.variantId} className="flex items-center gap-3 p-3 rounded-xl border border-brand-accent/20">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{it.name}</div>
                    <div className="text-xs text-brand-text/55">
                      {[it.size, it.color].filter(Boolean).join(' · ') || '—'} · {formatCurrency(it.price * (1 - it.discount / 100))} · можна повернути {max} з {it.quantity}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label="Менше" disabled={n <= 0} onClick={() => setQty(q => ({ ...q, [it.variantId]: n - 1 }))} className="p-1.5 rounded-lg hover:bg-brand-accent/12 disabled:opacity-30">
                      <Minus size={14} />
                    </button>
                    <span className="w-7 text-center font-semibold tabular-nums">{n}</span>
                    <button type="button" aria-label="Більше" disabled={n >= max} onClick={() => setQty(q => ({ ...q, [it.variantId]: n + 1 }))} className="p-1.5 rounded-lg hover:bg-brand-accent/12 disabled:opacity-30">
                      <Plus size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => setQty(Object.fromEntries(sale.items.map(i => [i.variantId, left(i.variantId)])))} className="text-xs font-semibold text-brand-accent-dark hover:underline">
            Повернути все
          </button>
          {any && (
            <div className="rounded-xl bg-brand-accent/8 border border-brand-accent/20 px-3 py-2.5 text-xs space-y-1">
              <div className="font-semibold">Як повернути гроші</div>
              {!parts && <p className="text-brand-text/65">Старий продаж зі «Змішаною» оплатою — способи невідомі, поверніть як домовитеся з покупцем.</p>}
              {moneyBack.map(p => (
                <p key={p.method} className="flex justify-between gap-3">
                  <span>{p.method === 'cash' && certParts.length && !willBeFull ? 'Готівкою (частина, оплачена сертифікатом)' : METHOD_SHORT[p.method]}</span>
                  <b className="tabular-nums">{formatCurrency(p.amount)}</b>
                </p>
              ))}
              {willBeFull && certParts.map(p => (
                <p key={p.certificateId} className="text-green-800">Сертифікат {certNo(p.certificateId) ? certLabel(certNo(p.certificateId)!) : ''} знову стане активним.</p>
              ))}
              {!willBeFull && certParts.length > 0 && <p className="text-brand-text/60">При частковому поверненні сертифікат лишається використаним.</p>}
            </div>
          )}
          {error && <p className="text-red-600" role="alert">{error}</p>}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-brand-accent/15">
            <span>
              До повернення: <b className="tabular-nums">{formatCurrency(total)}</b>
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose}>Скасувати</Button>
              <Button variant="danger" disabled={!any} onClick={confirm}>Оформити повернення</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};

/* ======================================================================
 * Page
 * ==================================================================== */

const SalesPage: React.FC = () => {
  const { data, addSale, addCustomer } = useStore();
  const { products, customers, sales } = data;
  const clock = useNow();

  // Draft sale (kept for the browser session)
  const [cart, setCart] = useState<CartDraft>(loadCart);
  useEffect(() => saveCart(cart), [cart]);
  const [note, setNote] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [timeMode, setTimeMode] = useState<'now' | 'custom'>('now');
  const [customTime, setCustomTime] = useState(() => toLocalInput(Date.now()));
  const searchRef = useRef<HTMLInputElement>(null);

  // History
  const [period, setPeriod] = useState<HistoryPeriod>('7d');
  const [historyQuery, setHistoryQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [refundId, setRefundId] = useState<string | null>(null);
  /** Receipt shown in the preview dialog. */
  const [receipt, setReceipt] = useState<{ saleId: string; kind: ReceiptKind } | null>(null);
  /** The sale just recorded: «Товарний чек» next to the confirmation. */
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  /** Category/subcategory narrowing of the product search. */
  const [productFilter, setProductFilter] = useState<CategoryFilter>('all');
  const filterFn = useCallback((p: Product) => matchesCategoryFilter(p, productFilter), [productFilter]);
  /** Text typed in the customer picker when «Додати клієнта» was pressed; null = form closed. */
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  const customer = customers.find(c => c.id === cart.customerId);
  const rows = useMemo(() => cartRows(cart.lines, products, customer), [cart.lines, products, customer]);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const units = rows.reduce((a, r) => a + r.line.quantity, 0);
  const qrAmount = cart.parts.filter(p => p.method === 'qr').reduce((a, p) => a + (parseAmount(p.amount) || 0), 0);
  // Certificates cover what the money parts leave, each up to its face value.
  const coverage = useMemo(
    () => (cart.payment === 'combined' ? certificateCoverage(cart.parts, total, data.certificates, parseAmount) : new Map<string, CertCoverage>()),
    [cart.payment, cart.parts, total, data.certificates]
  );
  const amountOf = (p: DraftPart) => (p.method === 'certificate' ? coverage.get(p.id)?.amount ?? 0 : parseAmount(p.amount) || 0);
  const left = cart.payment === 'combined' ? remainingCents(cart.parts, total, amountOf) : 0;
  const certIssue = cart.payment === 'combined' && cart.parts.some(p => p.method === 'certificate' && coverage.get(p.id)?.error);
  const lost = [...coverage.values()].filter(c => c.cert && !c.error && c.lost > 0);
  const canSubmit = rows.length > 0 && left === 0 && !certIssue;
  const [sellCertOpen, setSellCertOpen] = useState(false);

  const setLines = (lines: CartDraft['lines']) => setCart(c => ({ ...c, lines }));

  const add = (productId: string, variantId: string) => {
    const product = products.find(p => p.id === productId);
    const variant = product?.variants.find(v => v.id === variantId);
    if (!product || !variant) return;
    if (variant.quantity <= 0) return setNote({ kind: 'error', text: `«${product.name}» (${variant.size || '—'}) немає на складі.` });
    const r = addToCart(cart.lines, product, variant);
    setLines(r.lines);
    setNote(r.capped ? { kind: 'info', text: `На складі лише ${variant.quantity} шт. «${product.name}» (${variant.size || '—'}).` } : null);
  };

  // A scanner works anywhere on this page — no need to click the search field first.
  useBarcodeScanner(
    code => {
      const hit = scanBarcode(products, code);
      if (!hit) return setNote({ kind: 'info', text: `Товар зі штрихкодом ${code} не знайдено на складі.` });
      add(hit.product.id, hit.variant.id);
    },
    { ignore: el => el === searchRef.current }
  );

  const setQty = (variantId: string, quantity: number, stock: number) => {
    const q = Math.max(0, Math.min(stock, Math.floor(quantity)));
    setLines(q === 0 ? cart.lines.filter(l => l.variantId !== variantId) : cart.lines.map(l => (l.variantId === variantId ? { ...l, quantity: q } : l)));
  };

  const submit = () => {
    if (lost.length) {
      const text = lost.map(c => `${certLabel(c.cert!)}: згорить ${formatCurrency(c.lost)}`).join('\n');
      if (!window.confirm(`Покупка дешевша за номінал сертифіката. Залишок не повертається і не зберігається:\n${text}\n\nПровести продаж?`)) return;
    }
    let soldAt: number | undefined;
    if (timeMode === 'custom') {
      const ts = fromLocalInput(customTime);
      if (ts === null) return setNote({ kind: 'error', text: 'Вкажіть коректні дату й час продажу.' });
      soldAt = ts;
    }
    const r = addSale(
      rows.map(rw => ({ productId: rw.product.id, variantId: rw.variant.id, quantity: rw.line.quantity })),
      cart.payment === 'combined'
        ? cart.parts
            .map(p =>
              p.method === 'certificate'
                ? { method: 'certificate' as const, amount: coverage.get(p.id)?.amount ?? 0, certificateId: coverage.get(p.id)?.cert?.id }
                : { method: p.method, amount: parseAmount(p.amount) || 0 }
            )
            // Empty money rows are dropped; certificate rows are always kept (they are validated).
            .filter(p => p.method === 'certificate' || p.amount > 0)
        : draftPayments(cart, total),
      cart.customerId || undefined,
      soldAt
    );
    if (!r.ok) return setNote({ kind: 'error', text: r.error });
    setNote({ kind: 'ok', text: `Продаж ${r.sale.orderNumber} на ${formatCurrency(r.sale.totalAmount)} збережено. Залишки на складі оновлено.` });
    setLastSaleId(r.sale.id);
    setCart(emptyCart(cart.payment));
    setTimeMode('now');
    searchRef.current?.focus();
  };

  // History list
  const history = useMemo(() => {
    const now = clock;
    const start = period === 'all' ? -Infinity : period === 'today' ? startOfDay(now) : addDays(startOfDay(now), period === '7d' ? -6 : -29);
    const q = historyQuery.trim().toLowerCase();
    const custName = new Map(customers.map(c => [c.id, c.name]));
    return sales
      .filter(s => s.timestamp >= start)
      .filter(s => !q || [s.orderNumber, saleSummary(s), s.customerId ? custName.get(s.customerId) ?? '' : ''].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [sales, period, historyQuery, customers, clock]);
  const historyTotal = history.reduce((a, s) => a + saleNetTotal(s), 0);
  // Money by method for the period (the search box doesn't narrow it: it's the till total).
  const methodTotals = useMemo(() => {
    const start = period === 'all' ? -Infinity : period === 'today' ? startOfDay(clock) : addDays(startOfDay(clock), period === '7d' ? -6 : -29);
    const c = certificateSummary(data.certificates, start, Infinity);
    return { breakdown: paymentBreakdown(sales, start, Infinity, s => s.totalAmount - saleNetTotal(s)), certSales: { count: c.soldCount, amount: c.soldAmount } };
  }, [sales, period, clock, data.certificates]);
  const refundSale = sales.find(s => s.id === refundId) ?? null;
  const receiptSale = receipt ? sales.find(s => s.id === receipt.saleId) ?? null : null;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Продажі</h1>
        <p className="mt-1 text-sm text-brand-text/60">Внесіть, що продано і коли. Залишки на складі, огляд і прогнози оновлюються одразу.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        {/* ---------- New sale ---------- */}
        <Card title="Новий продаж" icon={<ShoppingBag size={18} className="text-brand-accent-dark" />} subtitle="Скануйте штрихкод у будь-який момент або знайдіть товар за назвою">
          <div className="flex justify-end -mt-1 mb-2">
            <CategoryFilterSelect value={productFilter} onChange={setProductFilter} className="py-1.5 text-xs" />
          </div>
          <ProductSearch
            filter={productFilter === 'all' ? undefined : filterFn}
            products={products}
            inputRef={searchRef}
            onAdd={add}
            onMessage={(kind, text) => setNote({ kind, text })}
            onTyping={() => setNote(null)}
          />

          {note && (
            <p
              role={note.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm',
                note.kind === 'ok' && 'bg-green-50 border-green-200 text-green-800',
                note.kind === 'error' && 'bg-red-50 border-red-200 text-red-700',
                note.kind === 'info' && 'bg-amber-50 border-amber-200 text-amber-900'
              )}
            >
              {note.kind === 'ok' && <CheckCircle2 size={16} className="shrink-0 mt-0.5" />}
              <span className="flex-1">
                {note.text}
                {note.kind === 'ok' && lastSaleId && sales.some(s => s.id === lastSaleId) && (
                  <button type="button" onClick={() => setReceipt({ saleId: lastSaleId, kind: 'sale' })} className="ml-2 inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                    <ReceiptText size={14} /> Товарний чек
                  </button>
                )}
              </span>
              <button type="button" aria-label="Закрити" onClick={() => { setNote(null); setLastSaleId(null); }} className="opacity-60 hover:opacity-100">
                <X size={14} />
              </button>
            </p>
          )}

          <div className="mt-5">
            {rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-brand-text/45 border border-dashed border-brand-accent/30 rounded-xl">
                <PackageOpen size={36} strokeWidth={1.5} />
                <p className="mt-2 text-sm">Чек порожній. Додайте товари через пошук вище.</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {rows.map(r => (
                  <li key={r.variant.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-3 rounded-xl border border-brand-accent/20 bg-white">
                    <div className="flex-1 min-w-[10rem]">
                      <div className="text-sm font-semibold truncate">{r.product.name}</div>
                      <div className="text-xs text-brand-text/55">
                        {[r.variant.size, r.variant.color].filter(Boolean).join(' · ') || '—'} · на складі {r.stock}
                      </div>
                    </div>
                    <div className="text-right text-sm tabular-nums">
                      <div className="font-semibold">{formatCurrency(r.unitPrice)}</div>
                      {r.discount > 0 && (
                        <div className="text-[11px] text-brand-text/45">
                          <span className="line-through">{formatCurrency(r.retail)}</span> −{r.discount}%
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label="Менше" onClick={() => setQty(r.variant.id, r.line.quantity - 1, r.stock)} className="p-1.5 rounded-lg hover:bg-brand-accent/12">
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={r.stock}
                        aria-label="Кількість"
                        value={r.line.quantity}
                        onChange={e => setQty(r.variant.id, e.target.valueAsNumber || 0, r.stock)}
                        className="w-14 px-1 py-1.5 text-sm text-center bg-white border border-brand-accent/25 rounded-lg tabular-nums"
                      />
                      <button
                        type="button"
                        aria-label="Більше"
                        disabled={r.line.quantity >= r.stock}
                        onClick={() => setQty(r.variant.id, r.line.quantity + 1, r.stock)}
                        className="p-1.5 rounded-lg hover:bg-brand-accent/12 disabled:opacity-30"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <div className="w-24 text-right text-sm font-bold tabular-nums">{formatCurrency(r.total)}</div>
                    <button type="button" aria-label="Прибрати з чека" onClick={() => setQty(r.variant.id, 0, r.stock)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50">
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* ---------- Checkout ---------- */}
        <Card title="Оформлення" icon={<ReceiptText size={18} className="text-brand-accent-dark" />} className="xl:sticky xl:top-24">
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <CustomerCombobox
                customers={customers}
                value={cart.customerId}
                onChange={id => setCart(c => ({ ...c, customerId: id }))}
                onCreate={q => setNewCustomer(q)}
              />
              {customer && customer.discountPercent > 0 && (
                <p className="text-xs text-brand-text/55 ml-1">Діє більша зі знижок: товару або клієнта ({customer.discountPercent}%).</p>
              )}
            </div>

            <PaymentPicker
              mode={cart.payment}
              parts={cart.parts}
              total={total}
              onMode={m => setCart(c => ({ ...c, payment: m }))}
              onParts={parts => setCart(c => ({ ...c, parts }))}
              qrImage={data.store?.paymentQr}
              onShowQr={() => setQrOpen(true)}
              amountOf={amountOf}
              extraAdd={
                <button type="button" onClick={() => setCart(c => ({ ...c, parts: [...c.parts, { ...newPart('certificate'), certificateNo: '' }] }))} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-brand-accent/35 hover:bg-brand-accent/12">
                  <Ticket size={13} /> Сертифікат
                </button>
              }
              renderPart={(p, update, remove) =>
                p.method === 'certificate' ? (
                  <CertificatePartRow part={p} info={coverage.get(p.id)} onNumber={no => update({ certificateNo: no })} onRemove={remove} />
                ) : null
              }
            />
            {lost.length > 0 && (
              <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs px-3 py-2.5 space-y-0.5">
                {lost.map(c => (
                  <p key={c.cert!.id}>
                    <b>{certLabel(c.cert!)}</b>: покупка дешевша за номінал. Залишок <b>{formatCurrency(c.lost)}</b> не повертається і не зберігається — сертифікат одноразовий.
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-[13px] font-semibold text-brand-text/75 ml-1">Коли продано</span>
              <Segmented<'now' | 'custom'>
                label="Час продажу"
                value={timeMode}
                onChange={v => {
                  setTimeMode(v);
                  if (v === 'custom') setCustomTime(toLocalInput(Date.now()));
                }}
                options={[{ value: 'now', label: 'Зараз' }, { value: 'custom', label: 'Інша дата' }]}
              />
              {timeMode === 'custom' && (
                <input
                  type="datetime-local"
                  aria-label="Дата й час продажу"
                  value={customTime}
                  max={toLocalInput(clock)}
                  onChange={e => setCustomTime(e.target.value)}
                  className="w-full mt-1.5 px-4 py-2.5 bg-white border border-brand-accent/30 rounded-xl"
                />
              )}
            </div>

            <dl className="pt-4 border-t border-brand-accent/15 space-y-1">
              <div className="flex justify-between text-brand-text/60">
                <dt>Позицій / одиниць</dt>
                <dd className="tabular-nums">
                  {rows.length} / {units}
                </dd>
              </div>
              <div className="flex justify-between items-baseline">
                <dt className="font-semibold">До сплати</dt>
                <dd className="text-2xl font-extrabold tracking-[-0.03em] tabular-nums">{formatCurrency(total)}</dd>
              </div>
            </dl>

            {rows.length > 0 && cart.payment === 'combined' && (left !== 0 || certIssue) && (
              <p className="text-xs text-amber-800 text-center">Продаж можна провести, коли сума частин оплати дорівнюватиме сумі до сплати.</p>
            )}
            <Button className="w-full py-3" disabled={!canSubmit} onClick={submit}>
              <CheckCircle2 size={17} className="mr-2" /> Оформити продаж
            </Button>
            {rows.length > 0 && (
              <button type="button" onClick={() => setCart(emptyCart(cart.payment))} className="w-full text-xs text-brand-text/55 hover:text-red-600">
                Очистити чек
              </button>
            )}
            <div className="pt-3 border-t border-brand-accent/15">
              <Button variant="secondary" className="w-full" onClick={() => setSellCertOpen(true)}>
                <Ticket size={16} className="mr-2" /> Продати сертифікат
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* ---------- History ---------- */}
      <Card
        title="Історія продажів"
        icon={<History size={18} className="text-brand-accent-dark" />}
        subtitle={`${history.length} чеків · ${formatCurrency(historyTotal)} після повернень`}
        actions={
          <Segmented<HistoryPeriod>
            label="Період"
            value={period}
            onChange={v => {
              setPeriod(v);
              setShown(PAGE);
            }}
            options={(Object.keys(HISTORY_LABEL) as HistoryPeriod[]).map(k => ({ value: k, label: HISTORY_LABEL[k] }))}
          />
        }
      >
        <PaymentTotals breakdown={methodTotals.breakdown} certSales={methodTotals.certSales} compact className="mb-4" />
        <div className="relative mb-4">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-text/40 size-4" />
          <input
            type="search"
            value={historyQuery}
            onChange={e => {
              setHistoryQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Номер чека, товар або клієнт…"
            aria-label="Пошук в історії"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-brand-accent/30 rounded-xl text-sm"
          />
        </div>

        {history.length === 0 ? (
          <Empty>{sales.length === 0 ? 'Продажів ще немає. Оформіть перший продаж вище.' : 'За цей період продажів немає.'}</Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-brand-text/50 border-b border-brand-accent/15">
                    <th className="py-2 pr-2 font-semibold">Чек</th>
                    <th className="py-2 px-2 font-semibold">Коли</th>
                    <th className="py-2 px-2 font-semibold">Що продано</th>
                    <th className="py-2 px-2 font-semibold">Клієнт</th>
                    <th className="py-2 px-2 font-semibold">Оплата</th>
                    <th className="py-2 px-2 font-semibold text-right">Сума</th>
                    <th className="py-2 px-2 font-semibold">Статус</th>
                    <th className="py-2 pl-2" />
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, shown).map(s => {
                    const net = saleNetTotal(s);
                    const cust = s.customerId ? customers.find(c => c.id === s.customerId) : undefined;
                    return (
                      <tr key={s.id} className="border-b border-brand-accent/10 align-top">
                        <td className="py-2.5 pr-2 font-semibold tabular-nums">{s.orderNumber}</td>
                        <td className="py-2.5 px-2 whitespace-nowrap tabular-nums text-brand-text/70">{dateTimeFmt.format(s.timestamp)}</td>
                        <td className="py-2.5 px-2 max-w-[18rem]">
                          <span className="line-clamp-2">{saleSummary(s)}</span>
                        </td>
                        <td className="py-2.5 px-2 text-brand-text/70">{cust?.name ?? '—'}</td>
                        <td className="py-2.5 px-2 text-brand-text/70">
                          <div className="whitespace-nowrap">{salePaymentLabel(s)}</div>
                          {(salePayments(s)?.length ?? 0) > 1 && (
                            <div className="text-[11px] text-brand-text/50 whitespace-nowrap">
                              {paymentSplit(salePayments(s)!).map(p => `${METHOD_SHORT[p.method]} ${formatCurrency(p.amount)}`).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold">{formatCurrency(net)}</div>
                          {net !== s.totalAmount && <div className="text-[11px] text-brand-text/45 line-through">{formatCurrency(s.totalAmount)}</div>}
                        </td>
                        <td className="py-2.5 px-2">
                          <span className={cn('inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', STATUS[s.status].cls)}>{STATUS[s.status].label}</span>
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <div className="flex flex-col items-end gap-1">
                          <button type="button" onClick={() => setReceipt({ saleId: s.id, kind: 'sale' })} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline whitespace-nowrap">
                            <ReceiptText size={13} /> Чек
                          </button>
                          {s.status !== 'completed' && (
                            <button type="button" onClick={() => setReceipt({ saleId: s.id, kind: 'refund' })} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline whitespace-nowrap">
                              <ReceiptText size={13} /> Документ повернення
                            </button>
                          )}
                          {s.status !== 'refunded' && (
                            <button type="button" onClick={() => setRefundId(s.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline whitespace-nowrap">
                              <RotateCcw size={13} /> Повернення
                            </button>
                          )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {history.length > shown && (
              <button type="button" onClick={() => setShown(n => n + PAGE)} className="mt-3 text-xs font-semibold text-brand-accent-dark hover:underline">
                Показати ще ({history.length - shown})
              </button>
            )}
          </>
        )}
      </Card>

      <SellCertificateDialog
        key={sellCertOpen ? 'open' : 'closed'}
        open={sellCertOpen}
        onClose={() => setSellCertOpen(false)}
        customerId={cart.customerId}
        onSold={c => setNote({ kind: 'ok', text: `Сертифікат ${certLabel(c)} на ${formatCurrency(c.nominal)} продано. Він активний — ним можна розрахуватися.` })}
      />

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} image={data.store?.paymentQr} amount={cart.payment === 'combined' ? qrAmount : total} storeName={data.store?.name ?? ''} />

      <RefundDialog
        key={refundId ?? 'none'}
        sale={refundSale}
        onClose={() => setRefundId(null)}
        onDone={id => {
          setRefundId(null);
          setReceipt({ saleId: id, kind: 'refund' });
        }}
      />

      <ReceiptModal sale={receiptSale} kind={receipt?.kind ?? 'sale'} onClose={() => setReceipt(null)} />

      <Modal isOpen={newCustomer !== null} onClose={() => setNewCustomer(null)} title="Новий клієнт" className="max-w-lg">
        {newCustomer !== null && (
          <CustomerForm
            prefill={prefillFromQuery(newCustomer)}
            others={customers}
            onCancel={() => setNewCustomer(null)}
            onSave={c => {
              addCustomer(c);
              setCart(cur => ({ ...cur, customerId: c.id }));
              setNewCustomer(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
};

export default SalesPage;
