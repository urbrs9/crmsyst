import React, { useState } from 'react';
import { Store, Truck } from 'lucide-react';
import type { Customer } from '../../types/store';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { cn } from '../../lib/utils';
import {
  CHANNEL_LABEL, customerToDraft, draftToCustomer, emptyCustomerDraft, formatPhone, normalizePhone, validateCustomer,
  type CustomerDraft, type CustomerErrors,
} from '../../lib/customers';
import { MONTHS, daysInMonth } from '../../lib/birthdays';

const selectCls = 'w-full px-3 py-2.5 bg-white border border-brand-accent/30 rounded-xl text-brand-text text-sm';

/** Day + month + optional year. The year can be left empty — then the age isn't shown. */
const BirthdayFields: React.FC<{ draft: CustomerDraft; error?: string; onChange: (k: 'bdDay' | 'bdMonth' | 'bdYear', v: string) => void }> = ({ draft, error, onChange }) => {
  const id = React.useId();
  const month = Number(draft.bdMonth) || 0;
  const year = /^\d{4}$/.test(draft.bdYear) ? Number(draft.bdYear) : undefined;
  const maxDay = month ? daysInMonth(month, year) : 31;
  return (
    <fieldset className="space-y-1.5" aria-describedby={error ? `${id}-err` : `${id}-hint`}>
      <legend className="block text-[13px] font-semibold text-brand-text/75 ml-1 mb-1.5">Дата народження</legend>
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
        <select aria-label="День" value={draft.bdDay} onChange={e => onChange('bdDay', e.target.value)} className={cn(selectCls, error && 'border-red-400')}>
          <option value="">День</option>
          {Array.from({ length: maxDay }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select aria-label="Місяць" value={draft.bdMonth} onChange={e => onChange('bdMonth', e.target.value)} className={cn(selectCls, error && 'border-red-400')}>
          <option value="">Місяць</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input
          aria-label="Рік (необов’язково)"
          inputMode="numeric"
          maxLength={4}
          placeholder="Рік"
          value={draft.bdYear}
          onChange={e => onChange('bdYear', e.target.value.replace(/\D/g, '').slice(0, 4))}
          className={cn(selectCls, error && 'border-red-400')}
        />
      </div>
      {error ? (
        <p id={`${id}-err`} className="text-xs font-medium text-red-600 ml-1">{error}</p>
      ) : (
        <p id={`${id}-hint`} className="text-xs text-brand-text/50 ml-1">Необов’язково. Рік можна не вказувати — тоді вік не показується.</p>
      )}
    </fieldset>
  );
};

const CustomerForm: React.FC<{
  initial?: Customer;
  /** Values to start a new customer with (e.g. the name typed in the sale search). */
  prefill?: Partial<CustomerDraft>;
  others: Customer[];
  onSave: (c: Customer) => void;
  onCancel: () => void;
}> = ({ initial, prefill, others, onSave, onCancel }) => {
  const [draft, setDraft] = useState<CustomerDraft>(() => (initial ? customerToDraft(initial) : { ...emptyCustomerDraft(), ...prefill }));
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [submitted, setSubmitted] = useState(false);

  const set = <K extends keyof CustomerDraft>(k: K, v: CustomerDraft[K]) => {
    const next = { ...draft, [k]: v };
    // A day that doesn't exist in the newly chosen month is cleared rather than silently changed.
    if ((k === 'bdMonth' || k === 'bdYear') && next.bdDay && next.bdMonth) {
      const y = /^\d{4}$/.test(next.bdYear) ? Number(next.bdYear) : undefined;
      if (Number(next.bdDay) > daysInMonth(Number(next.bdMonth), y)) next.bdDay = '';
    }
    setDraft(next);
    if (submitted) setErrors(validateCustomer(next, others));
  };

  const submit = (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setSubmitted(true);
    const e = validateCustomer(draft, others);
    setErrors(e);
    if (Object.keys(e).length === 0) onSave(draftToCustomer(draft, initial));
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Input label="Ім’я та прізвище *" value={draft.name} onChange={e => set('name', e.target.value)} error={errors.name} autoFocus={!prefill?.phone} />

      <div className="space-y-1.5">
        <span className="text-sm font-medium text-brand-text/80 ml-1">Формат покупки</span>
        <div role="radiogroup" aria-label="Формат покупки" className="grid grid-cols-2 gap-2">
          {(['offline', 'online'] as const).map(ch => {
            const Icon = ch === 'offline' ? Store : Truck;
            const active = draft.channel === ch;
            return (
              <button
                key={ch}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set('channel', ch)}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm transition-colors',
                  active ? 'border-brand-accent-dark bg-brand-accent/10 ring-1 ring-brand-accent-dark font-semibold' : 'border-brand-accent/25 hover:bg-brand-accent/5'
                )}
              >
                <Icon size={16} className="text-brand-accent-dark shrink-0" />
                <span className="truncate">{CHANNEL_LABEL[ch]}</span>
              </button>
            );
          })}
        </div>
      </div>
      {draft.channel === 'online' && (
        <Input
          label="Куди саме *"
          placeholder="Місто, служба доставки / відділення або адреса"
          value={draft.deliveryInfo}
          onChange={e => set('deliveryInfo', e.target.value)}
          error={errors.deliveryInfo}
          autoFocus={!initial}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Телефон *"
          type="tel"
          inputMode="tel"
          placeholder="067 123 45 67"
          value={draft.phone}
          onChange={e => set('phone', e.target.value)}
          onBlur={() => draft.phone && set('phone', formatPhone(normalizePhone(draft.phone)))}
          error={errors.phone}
          autoFocus={!!prefill?.phone}
        />
        <Input label="Email" type="email" placeholder="необов’язково" value={draft.email} onChange={e => set('email', e.target.value)} error={errors.email} />
      </div>
      <BirthdayFields draft={draft} error={errors.birthday} onChange={set} />
      <Input label="Персональна знижка, %" type="number" min={0} max={100} placeholder="0" value={draft.discountPercent} onChange={e => set('discountPercent', e.target.value)} error={errors.discountPercent} />
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-brand-text/80 ml-1">Нотатка</label>
        <textarea
          rows={3}
          value={draft.note}
          onChange={e => set('note', e.target.value)}
          placeholder="Розміри, вподобання, побажання…"
          className="w-full px-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30 text-sm"
        />
      </div>
      <div className="flex gap-3 pt-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>Скасувати</Button>
        <Button type="submit" className="flex-1">Зберегти</Button>
      </div>
    </form>
  );
};

export default CustomerForm;
