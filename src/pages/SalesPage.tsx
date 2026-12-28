import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, History, Minus, PackageOpen, Plus, ReceiptText, RotateCcw, ScanLine, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import type { PaymentType, Sale } from '../types/store';
import { useStore } from '../context/StoreContext';
import { Card, Empty, Segmented } from '../components/dashboard/widgets';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { cn, formatCurrency } from '../lib/utils';
import {
  addToCart, cartRows, emptyCart, fromLocalInput, loadCart, saleNetTotal, saleSummary, saveCart, scanBarcode, searchVariants, toLocalInput,
  type CartDraft,
} from '../lib/cart';
import { addDays, startOfDay } from '../lib/analytics';
import { useNow } from '../hooks/useAnalytics';
import CustomerCombobox from '../components/customers/CustomerCombobox';
import CustomerForm from '../components/customers/CustomerForm';
import { prefillFromQuery } from '../lib/customers';

const PAYMENT_LABEL: Record<PaymentType, string> = { cash: 'Готівка', card: 'Картка', mixed: 'Змішана' };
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

const RefundDialog: React.FC<{ sale: Sale | null; onClose: () => void }> = ({ sale, onClose }) => {
  const { refundSale } = useStore();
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

  const confirm = () => {
    if (!sale) return;
    const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([variantId, quantity]) => ({ variantId, quantity }));
    const r = refundSale(sale.id, lines);
    if (!r.ok) return setError(r.error ?? 'Не вдалося оформити повернення');
    onClose();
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
  const [query, setQuery] = useState('');
  const [note, setNote] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [timeMode, setTimeMode] = useState<'now' | 'custom'>('now');
  const [customTime, setCustomTime] = useState(() => toLocalInput(Date.now()));
  const searchRef = useRef<HTMLInputElement>(null);

  // History
  const [period, setPeriod] = useState<HistoryPeriod>('7d');
  const [historyQuery, setHistoryQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [refundId, setRefundId] = useState<string | null>(null);
  /** Text typed in the customer picker when «Додати клієнта» was pressed; null = form closed. */
  const [newCustomer, setNewCustomer] = useState<string | null>(null);

  const customer = customers.find(c => c.id === cart.customerId);
  const rows = useMemo(() => cartRows(cart.lines, products, customer), [cart.lines, products, customer]);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const units = rows.reduce((a, r) => a + r.line.quantity, 0);
  const matches = useMemo(() => searchVariants(products, query), [products, query]);

  const setLines = (lines: CartDraft['lines']) => setCart(c => ({ ...c, lines }));

  const add = (productId: string, variantId: string) => {
    const product = products.find(p => p.id === productId);
    const variant = product?.variants.find(v => v.id === variantId);
    if (!product || !variant) return;
    if (variant.quantity <= 0) return setNote({ kind: 'error', text: `«${product.name}» (${variant.size || '—'}) немає на складі.` });
    const r = addToCart(cart.lines, product, variant);
    setLines(r.lines);
    setNote(r.capped ? { kind: 'info', text: `На складі лише ${variant.quantity} шт. «${product.name}» (${variant.size || '—'}).` } : null);
    setQuery('');
    searchRef.current?.focus();
  };

  // A scanner types the code and presses Enter → the exact variant goes into the cart.
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const hit = scanBarcode(products, query);
    if (hit) return add(hit.product.id, hit.variant.id);
    if (matches.length === 1) return add(matches[0].product.id, matches[0].variant.id);
    if (query.trim()) setNote({ kind: 'info', text: matches.length ? 'Оберіть товар зі списку.' : `Нічого не знайдено за «${query.trim()}».` });
  };

  const setQty = (variantId: string, quantity: number, stock: number) => {
    const q = Math.max(0, Math.min(stock, Math.floor(quantity)));
    setLines(q === 0 ? cart.lines.filter(l => l.variantId !== variantId) : cart.lines.map(l => (l.variantId === variantId ? { ...l, quantity: q } : l)));
  };

  const submit = () => {
    let soldAt: number | undefined;
    if (timeMode === 'custom') {
      const ts = fromLocalInput(customTime);
      if (ts === null) return setNote({ kind: 'error', text: 'Вкажіть коректні дату й час продажу.' });
      soldAt = ts;
    }
    const r = addSale(
      rows.map(rw => ({ productId: rw.product.id, variantId: rw.variant.id, quantity: rw.line.quantity })),
      cart.paymentType,
      cart.customerId || undefined,
      soldAt
    );
    if (!r.ok) return setNote({ kind: 'error', text: r.error });
    setNote({ kind: 'ok', text: `Продаж ${r.sale.orderNumber} на ${formatCurrency(r.sale.totalAmount)} збережено. Залишки на складі оновлено.` });
    setCart({ ...emptyCart(), paymentType: cart.paymentType });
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
  const refundSale = sales.find(s => s.id === refundId) ?? null;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Продажі</h1>
        <p className="mt-1 text-sm text-brand-text/60">Внесіть, що продано і коли. Залишки на складі, огляд і прогнози оновлюються одразу.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        {/* ---------- New sale ---------- */}
        <Card title="Новий продаж" icon={<ShoppingBag size={18} className="text-brand-accent-dark" />} subtitle="Знайдіть товар або відскануйте штрихкод і натисніть Enter">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-text/40 size-5" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setNote(null);
              }}
              onKeyDown={onSearchKey}
              placeholder="Назва, артикул, розмір, колір або штрихкод…"
              aria-label="Пошук товару"
              autoComplete="off"
              className="w-full pl-11 pr-11 py-3 bg-white border border-brand-accent/30 rounded-xl"
            />
            <ScanLine className="absolute right-3.5 top-1/2 -translate-y-1/2 text-brand-text/35 size-5" aria-hidden />
          </div>

          {query.trim() && (
            <ul className="mt-2 rounded-xl border border-brand-accent/20 divide-y divide-brand-accent/10 overflow-hidden">
              {matches.length === 0 ? (
                <li className="px-4 py-3 text-sm text-brand-text/55">Нічого не знайдено. Перевірте назву або додайте товар на Складі.</li>
              ) : (
                matches.map(({ product, variant }) => {
                  const out = variant.quantity <= 0;
                  return (
                    <li key={variant.id}>
                      <button
                        type="button"
                        disabled={out}
                        onClick={() => add(product.id, variant.id)}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-brand-accent/10 disabled:opacity-45 disabled:hover:bg-transparent"
                      >
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold truncate">{product.name}</span>
                          <span className="block text-xs text-brand-text/55 truncate">
                            {[variant.size, variant.color].filter(Boolean).join(' · ') || '—'} · {product.sku}
                          </span>
                        </span>
                        <span className={cn('text-xs tabular-nums shrink-0', out ? 'text-red-600' : 'text-brand-text/55')}>{out ? 'немає' : `${variant.quantity} шт.`}</span>
                        <span className="text-sm font-semibold tabular-nums shrink-0 w-24 text-right">
                          {formatCurrency(product.retailPrice * (1 - product.discountPercent / 100))}
                        </span>
                        {!out && <Plus size={16} className="text-brand-accent-dark shrink-0" />}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          )}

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
              <span className="flex-1">{note.text}</span>
              <button type="button" aria-label="Закрити" onClick={() => setNote(null)} className="opacity-60 hover:opacity-100">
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

            <div className="space-y-1.5">
              <span className="block text-[13px] font-semibold text-brand-text/75 ml-1">Оплата</span>
              <Segmented<PaymentType>
                label="Спосіб оплати"
                value={cart.paymentType}
                onChange={v => setCart(c => ({ ...c, paymentType: v }))}
                options={(Object.keys(PAYMENT_LABEL) as PaymentType[]).map(k => ({ value: k, label: PAYMENT_LABEL[k] }))}
              />
            </div>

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

            <Button className="w-full py-3" disabled={rows.length === 0} onClick={submit}>
              <CheckCircle2 size={17} className="mr-2" /> Оформити продаж
            </Button>
            {rows.length > 0 && (
              <button type="button" onClick={() => setCart({ ...emptyCart(), paymentType: cart.paymentType })} className="w-full text-xs text-brand-text/55 hover:text-red-600">
                Очистити чек
              </button>
            )}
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
                        <td className="py-2.5 px-2 text-brand-text/70">{PAYMENT_LABEL[s.paymentType]}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold">{formatCurrency(net)}</div>
                          {net !== s.totalAmount && <div className="text-[11px] text-brand-text/45 line-through">{formatCurrency(s.totalAmount)}</div>}
                        </td>
                        <td className="py-2.5 px-2">
                          <span className={cn('inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', STATUS[s.status].cls)}>{STATUS[s.status].label}</span>
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          {s.status !== 'refunded' && (
                            <button type="button" onClick={() => setRefundId(s.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline whitespace-nowrap">
                              <RotateCcw size={13} /> Повернення
                            </button>
                          )}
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

      <RefundDialog key={refundId ?? 'none'} sale={refundSale} onClose={() => setRefundId(null)} />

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
