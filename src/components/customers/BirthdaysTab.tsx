import React, { useState } from 'react';
import { CalendarDays, CalendarPlus, Cake, ChevronDown, Copy, Gift, PartyPopper } from 'lucide-react';
import type { Customer } from '../../types/store';
import type { CustomerStats } from '../../lib/customers';
import { formatPhone } from '../../lib/customers';
import { cn, formatCurrency } from '../../lib/utils';
import { copyText } from '../../lib/clipboard';
import { fillGreeting, formatBirthday, groupBirthdays, plural, turningText, whenText, type BirthdayEntry } from '../../lib/birthdays';

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });

interface Props {
  customers: Customer[];
  stats: Map<string, CustomerStats>;
  today: number;
  storeName: string;
  greetingTemplate?: string;
  onEdit: (c: Customer) => void;
}

const ActionButton: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void; primary?: boolean }> = ({ icon, label, onClick, primary }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap',
      primary ? 'bg-brand-primary text-brand-on-primary hover:bg-brand-primary-dark' : 'border border-brand-accent/35 text-brand-text hover:bg-brand-accent/12'
    )}
  >
    {icon}
    {label}
  </button>
);

const BirthdaysTab: React.FC<Props> = ({ customers, stats, today, storeName, greetingTemplate, onEdit }) => {
  const g = groupBirthdays(customers, today);
  const [copied, setCopied] = useState<string | null>(null);
  const [showNoDate, setShowNoDate] = useState(false);

  const copy = async (text: string, what: string) => {
    const ok = await copyText(text);
    setCopied(ok ? what : 'Не вдалося скопіювати — виділіть текст вручну');
    window.setTimeout(() => setCopied(null), 2500);
  };

  const row = (e: BirthdayEntry, showWhen: boolean) => {
    const c = e.customer;
    const st = stats.get(c.id);
    return (
      <li key={c.id} className="flex flex-col lg:flex-row lg:items-center gap-3 py-3 px-4 border-b border-brand-accent/10 last:border-b-0">
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-brand-text truncate">{c.name}</div>
          <div className="text-xs text-brand-text/60 mt-0.5">
            {formatBirthday(e.birthday)}
            {showWhen && <span className="font-semibold text-brand-wine-ink"> — {whenText(e.daysUntil)}</span>}
            {e.turning !== null && <span>, {turningText(e.turning)}</span>}
          </div>
        </div>
        <div className="text-xs text-brand-text/70 lg:w-36 tabular-nums">{formatPhone(c.phone)}</div>
        <div className="text-xs lg:w-44">
          <div className="text-brand-text/70">
            {st?.lastPurchase ? <>Остання покупка {dateFmt.format(st.lastPurchase)}</> : <span className="text-brand-text/45">Ще не купував(-ла)</span>}
          </div>
          <div className="font-semibold tabular-nums">Усього: {formatCurrency(st?.spent ?? 0)}</div>
        </div>
        <div className="flex gap-2">
          <ActionButton icon={<Copy size={13} />} label="Скопіювати телефон" onClick={() => copy(formatPhone(c.phone), `Телефон ${c.name} скопійовано`)} />
          <ActionButton
            primary
            icon={<Gift size={13} />}
            label="Привітати"
            onClick={() => copy(fillGreeting(greetingTemplate, c.name, storeName), `Привітання для ${c.name} скопійовано — вставте його в месенджер`)}
          />
        </div>
      </li>
    );
  };

  const section = (title: string, icon: React.ReactNode, entries: BirthdayEntry[], showWhen: boolean) =>
    entries.length > 0 && (
      <section className="card overflow-hidden">
        <h2 className="flex items-center gap-2 px-4 pt-4 pb-2 text-sm font-bold">
          {icon}
          {title}
          <span className="text-brand-text/45 font-semibold">{entries.length}</span>
        </h2>
        <ul>{entries.map(e => row(e, showWhen))}</ul>
      </section>
    );

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="min-h-0">
        {copied && <div className="rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm px-4 py-2.5">{copied}</div>}
      </div>

      {g.today.length > 0 ? (
        <section className="rounded-[1.25rem] border-2 border-brand-primary/45 bg-brand-primary/[0.06] overflow-hidden">
          <h2 className="flex items-center gap-2 px-4 pt-4 pb-2 text-base font-bold text-brand-text">
            <Cake size={20} className="text-brand-wine-ink" />
            Сьогодні
            <span className="text-sm font-semibold text-brand-text/55">
              {g.today.length} {plural(g.today.length, ['іменинник', 'іменинники', 'іменинників'])}
            </span>
          </h2>
          <ul>{g.today.map(e => row(e, false))}</ul>
        </section>
      ) : (
        <div className="card p-6 flex items-center gap-4">
          <div className="size-11 rounded-2xl bg-brand-accent/15 flex items-center justify-center shrink-0">
            <Cake size={22} className="text-brand-accent-dark" />
          </div>
          <div>
            <p className="font-semibold">Сьогодні іменинників немає</p>
            <p className="text-sm text-brand-text/60">
              {g.nearest
                ? <>Найближчий день народження — {g.nearest.customer.name}, {formatBirthday(g.nearest.birthday)} ({whenText(g.nearest.daysUntil)}).</>
                : 'Додайте клієнтам дати народження, щоб бачити тут іменинників.'}
            </p>
          </div>
        </div>
      )}

      {section('Найближчі 7 днів', <PartyPopper size={17} className="text-brand-accent-dark" />, g.week, true)}
      {section('Цього місяця', <CalendarDays size={17} className="text-brand-accent-dark" />, g.month, true)}

      {g.noDate.length > 0 && (
        <section className="card overflow-hidden">
          <button
            type="button"
            aria-expanded={showNoDate}
            onClick={() => setShowNoDate(v => !v)}
            className="w-full flex items-center gap-2 px-4 py-3.5 text-sm font-bold text-left hover:bg-brand-accent/6"
          >
            <CalendarPlus size={17} className="text-brand-accent-dark" />
            Без дати народження
            <span className="text-brand-text/45 font-semibold">{g.noDate.length}</span>
            <ChevronDown size={16} className={cn('ml-auto text-brand-text/50 transition-transform', showNoDate ? 'rotate-180' : '')} />
          </button>
          {showNoDate && (
            <ul className="border-t border-brand-accent/10">
              {g.noDate.map(c => (
                <li key={c.id} className="flex items-center gap-3 py-2.5 px-4 border-b border-brand-accent/10 last:border-b-0">
                  <span className="flex-1 min-w-0 truncate font-medium">{c.name}</span>
                  <span className="text-xs text-brand-text/60 tabular-nums hidden sm:block">{formatPhone(c.phone)}</span>
                  <ActionButton icon={<CalendarPlus size={13} />} label="Додати дату" onClick={() => onEdit(c)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};

export default BirthdaysTab;
