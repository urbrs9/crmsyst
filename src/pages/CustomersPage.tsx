import React, { useMemo, useState } from 'react';
import { Cake, Edit2, Mail, Phone, Plus, Search, Store, Trash2, Truck, UserPlus, Users, Wallet, Repeat } from 'lucide-react';
import type { Customer, PurchaseChannel } from '../types/store';
import { useStore } from '../context/StoreContext';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { cn, formatCurrency } from '../lib/utils';
import { channelText, customerStats, formatPhone } from '../lib/customers';
import CustomerForm from '../components/customers/CustomerForm';
import BirthdaysTab from '../components/customers/BirthdaysTab';
import BirthdayBadge from '../components/customers/BirthdayBadge';
import { birthdayBadgeTitle, isBirthdayToday, todaysBirthdays } from '../lib/birthdays';
import { useToday } from '../hooks/useToday';

type SortKey = 'recent' | 'name' | 'spent' | 'orders';
const SORT_LABEL: Record<SortKey, string> = { recent: 'Остання покупка', name: 'За ім’ям', spent: 'Сума покупок', orders: 'Кількість покупок' };
const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });
const DAY = 86_400_000;

type ChannelFilter = 'all' | PurchaseChannel;
type View = 'all' | 'birthdays';

const CustomersPage: React.FC = () => {
  const { data, addCustomer, updateCustomer, deleteCustomer } = useStore();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const [view, setView] = useState<View>('all');
  const today = useToday();
  const birthdaysToday = useMemo(() => todaysBirthdays(data.customers, today).length, [data.customers, today]);

  const stats = useMemo(() => customerStats(data.sales), [data.sales]);
  const statOf = (id: string) => stats.get(id) ?? { orders: 0, spent: 0, lastPurchase: null };

  const summary = useMemo(() => {
    const list = data.customers.map(c => stats.get(c.id));
    const buyers = list.filter(s => s && s.orders > 0).length;
    const active = list.filter(s => s?.lastPurchase && now - s.lastPurchase <= 30 * DAY).length;
    const totalSpent = list.reduce((a, s) => a + (s?.spent ?? 0), 0);
    const repeat = list.filter(s => (s?.orders ?? 0) >= 2).length;
    return { buyers, active, avgLtv: buyers ? totalSpent / buyers : 0, repeat };
  }, [data.customers, stats, now]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const list = data.customers.filter(c => {
      if (channel !== 'all' && c.channel !== channel) return false;
      if (!q) return true;
      if ([c.name, c.email, c.note, c.deliveryInfo].join(' ').toLowerCase().includes(q)) return true;
      return qDigits.length >= 3 && c.phone.replace(/\D/g, '').includes(qDigits);
    });
    const s = (c: Customer) => stats.get(c.id);
    const sorters: Record<SortKey, (a: Customer, b: Customer) => number> = {
      recent: (a, b) => (s(b)?.lastPurchase ?? b.createdAt) - (s(a)?.lastPurchase ?? a.createdAt),
      name: (a, b) => a.name.localeCompare(b.name, 'uk'),
      spent: (a, b) => (s(b)?.spent ?? 0) - (s(a)?.spent ?? 0),
      orders: (a, b) => (s(b)?.orders ?? 0) - (s(a)?.orders ?? 0),
    };
    return [...list].sort(sorters[sort]);
  }, [data.customers, query, sort, stats, channel]);

  const open = (c?: Customer) => {
    setEditing(c ?? null);
    setFormOpen(true);
  };
  const close = () => {
    setFormOpen(false);
    setEditing(null);
  };
  const save = (c: Customer) => {
    if (editing) updateCustomer(c);
    else addCustomer(c);
    close();
  };
  const remove = (c: Customer) => {
    const st = statOf(c.id);
    const extra = st.orders ? ` Його ${st.orders} покупок залишаться в історії продажів без прив’язки до клієнта.` : '';
    if (window.confirm(`Видалити клієнта «${c.name}»?${extra}`)) deleteCustomer(c.id);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Клієнти</h1>
          <p className="text-sm text-brand-text/50">База покупців, контакти та історія покупок</p>
        </div>
        <Button onClick={() => open()}>
          <UserPlus size={18} className="mr-2" /> Додати клієнта
        </Button>
      </div>

      <div role="tablist" aria-label="Розділи клієнтів" className="inline-flex rounded-full p-1 gap-0.5 border border-white/70 bg-[var(--color-glass)] backdrop-blur">
        {([
          ['all', 'Усі клієнти'],
          ['birthdays', 'Дні народження'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full transition-colors',
              view === id ? 'bg-white text-brand-text shadow-sm' : 'text-brand-text/65 hover:text-brand-text hover:bg-brand-accent/12'
            )}
          >
            {label}
            {id === 'birthdays' && <BirthdayBadge count={birthdaysToday} title={birthdayBadgeTitle(birthdaysToday)} />}
          </button>
        ))}
      </div>

      {view === 'birthdays' ? (
        <BirthdaysTab
          customers={data.customers}
          stats={stats}
          today={today}
          storeName={data.store?.name ?? ''}
          greetingTemplate={data.store?.greetingTemplate}
          onEdit={c => open(c)}
        />
      ) : (
      <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: <Users size={15} />, label: 'Усього клієнтів', value: String(data.customers.length), hint: `${summary.buyers} з покупками` },
          { icon: <Phone size={15} />, label: 'Активні (30 днів)', value: String(summary.active), hint: 'купували за останній місяць' },
          { icon: <Wallet size={15} />, label: 'Середня сума покупок', value: formatCurrency(summary.avgLtv), hint: 'на клієнта з покупками' },
          { icon: <Repeat size={15} />, label: 'Повторні покупці', value: String(summary.repeat), hint: '2 і більше покупок' },
        ].map(k => (
          <div key={k.label} className="card p-4 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-brand-accent-dark">{k.icon}<span className="truncate">{k.label}</span></div>
            <div className="mt-1 text-xl font-bold tabular-nums truncate">{k.value}</div>
            <div className="text-xs text-brand-text/50">{k.hint}</div>
          </div>
        ))}
      </div>

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/40 size-5" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Пошук: ім’я, телефон, email, адреса, нотатка…"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
          />
        </div>
        <select value={channel} onChange={e => setChannel(e.target.value as ChannelFilter)} aria-label="Формат покупки" className="px-3 py-2.5 bg-white border border-brand-accent/20 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-accent/30">
          <option value="all">Усі формати</option>
          <option value="offline">У магазині</option>
          <option value="online">Онлайн</option>
        </select>
        <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Сортування" className="px-3 py-2.5 bg-white border border-brand-accent/20 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-accent/30">
          {(Object.keys(SORT_LABEL) as SortKey[]).map(k => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
        </select>
      </div>

      <div className="card">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-brand-text/45 text-center px-4">
            <Users size={44} strokeWidth={1.5} />
            <p className="mt-3 text-sm font-medium">{data.customers.length === 0 ? 'Клієнтів ще немає' : `Нікого не знайдено за «${query}»`}</p>
            {data.customers.length === 0 && (
              <Button size="sm" className="mt-4" onClick={() => open()}>
                <Plus size={14} className="mr-1" /> Додати першого клієнта
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[880px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-brand-text/50 border-b border-brand-accent/15">
                  <th className="py-3 px-4 font-semibold">Клієнт</th>
                  <th className="py-3 px-4 font-semibold">Контакти</th>
                  <th className="py-3 px-4 font-semibold">Формат покупки</th>
                  <th className="py-3 px-4 font-semibold text-right">Покупок</th>
                  <th className="py-3 px-4 font-semibold text-right">Сума</th>
                  <th className="py-3 px-4 font-semibold">Остання покупка</th>
                  <th className="py-3 px-4 font-semibold text-center">Дії</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => {
                  const st = statOf(c.id);
                  const daysAgo = st.lastPurchase ? Math.floor((now - st.lastPurchase) / DAY) : null;
                  return (
                    <tr key={c.id} className="border-b border-brand-accent/10 hover:bg-brand-accent/5 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-brand-text">
                          {c.name}
                          {isBirthdayToday(c, today) && (
                            <span title="Сьогодні день народження" className="inline-flex align-[-2px] ml-1.5 text-brand-wine-ink">
                              <Cake size={15} aria-label="Сьогодні день народження" />
                            </span>
                          )}
                          {c.discountPercent > 0 && <span className="ml-2 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-status-powder/50">−{c.discountPercent}%</span>}
                        </div>
                        {c.note && <div className="text-xs text-brand-text/50 truncate max-w-[16rem]">{c.note}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 text-brand-text hover:underline whitespace-nowrap"><Phone size={12} /> {formatPhone(c.phone)}</a>
                        {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-brand-text/60 hover:underline mt-0.5"><Mail size={12} /> {c.email}</a>}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          title={channelText(c)}
                          className={cn(
                            'inline-flex items-start gap-1.5 px-2 py-1 rounded-lg max-w-[15rem]',
                            c.channel === 'online' ? 'bg-sky-50 text-sky-800' : 'bg-brand-accent/10 text-brand-text'
                          )}
                        >
                          {c.channel === 'online' ? <Truck size={13} className="shrink-0 mt-px" /> : <Store size={13} className="shrink-0 mt-px" />}
                          <span className="line-clamp-2">{channelText(c)}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{st.orders}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatCurrency(st.spent)}</td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {st.lastPurchase ? (
                          <>
                            {dateFmt.format(st.lastPurchase)}
                            <span className={cn('block', daysAgo !== null && daysAgo > 60 ? 'text-orange-600' : 'text-brand-text/45')}>
                              {daysAgo === 0 ? 'сьогодні' : `${daysAgo} дн. тому`}
                            </span>
                          </>
                        ) : (
                          <span className="text-brand-text/40">ще не купував(-ла)</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" title="Редагувати" onClick={() => open(c)} className="p-1.5 rounded-lg text-brand-accent-dark hover:bg-brand-accent/15"><Edit2 size={16} /></button>
                          <button type="button" title="Видалити" onClick={() => remove(c)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      </>
      )}

      <Modal isOpen={formOpen} onClose={close} title={editing ? 'Редагувати клієнта' : 'Новий клієнт'} className="max-w-lg">
        <CustomerForm
          key={editing?.id ?? 'new'}
          initial={editing ?? undefined}
          others={data.customers.filter(c => c.id !== editing?.id)}
          onSave={save}
          onCancel={close}
        />
      </Modal>
    </div>
  );
};

export default CustomersPage;
