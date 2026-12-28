import React, { useId, useMemo, useRef, useState } from 'react';
import { Search, UserPlus, X } from 'lucide-react';
import type { Customer } from '../../types/store';
import { formatPhone, searchCustomers } from '../../lib/customers';
import { cn } from '../../lib/utils';

interface Props {
  customers: Customer[];
  /** Selected customer id, '' = sale without a customer. */
  value: string;
  onChange: (id: string) => void;
  /** «Додати клієнта» when nothing matches; receives what was typed. Omit to hide the button. */
  onCreate?: (query: string) => void;
  label?: string;
  placeholder?: string;
}

const MAX_SHOWN = 60;

/** Search-as-you-type customer picker (WAI-ARIA combobox with a listbox popup). */
const CustomerCombobox: React.FC<Props> = ({ customers, value, onChange, onCreate, label = 'Клієнт', placeholder = 'Ім’я або телефон…' }) => {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = customers.find(c => c.id === value);

  const results = useMemo(() => searchCustomers(customers, text), [customers, text]);
  const shown = results.slice(0, MAX_SHOWN);
  const activeIndex = Math.min(active, Math.max(0, shown.length - 1));

  const pick = (c: Customer) => {
    onChange(c.id);
    setText('');
    setOpen(false);
  };

  const clear = () => {
    onChange('');
    setText('');
    setOpen(false);
    // The input appears after the selected chip is gone.
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!shown.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + shown.length) % shown.length);
    } else if (e.key === 'Enter') {
      if (!open) return;
      e.preventDefault();
      if (shown[activeIndex]) pick(shown[activeIndex]);
      else if (onCreate && text.trim()) onCreate(text);
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (text) setText('');
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={`${id}-input`} className="block text-[13px] font-semibold text-brand-text/75 ml-1">
        {label}
      </label>
      {selected ? (
        <div className="flex items-center gap-2 pl-4 pr-1.5 py-1.5 bg-white border border-brand-accent/30 rounded-xl min-h-[2.75rem]">
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold truncate">{selected.name}</span>
            <span className="block text-xs text-brand-text/55 tabular-nums">
              {formatPhone(selected.phone)}
              {selected.discountPercent > 0 && ` · знижка ${selected.discountPercent}%`}
            </span>
          </span>
          <button type="button" onClick={clear} aria-label={`Прибрати клієнта ${selected.name}`} title="Продаж без клієнта" className="p-2 rounded-lg text-brand-text/50 hover:text-brand-text hover:bg-brand-accent/12">
            <X size={16} />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-text/40 size-4" aria-hidden />
          <input
            ref={inputRef}
            id={`${id}-input`}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && shown[activeIndex] ? `${id}-opt-${shown[activeIndex].id}` : undefined}
            autoComplete="off"
            value={text}
            placeholder={placeholder}
            onChange={e => {
              setText(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKey}
            className="w-full pl-10 pr-9 py-2.5 bg-white border border-brand-accent/30 rounded-xl text-sm"
          />
          {text && (
            <button
              type="button"
              aria-label="Очистити пошук"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setText('');
                inputRef.current?.focus();
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-brand-text/45 hover:text-brand-text"
            >
              <X size={14} />
            </button>
          )}
          {open && (
            <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl border border-brand-accent/25 bg-white shadow-lg overflow-hidden" onMouseDown={e => e.preventDefault()}>
              <ul id={listId} role="listbox" aria-label="Клієнти" className="max-h-64 overflow-y-auto py-1">
                {shown.map((c, i) => (
                  <li
                    key={c.id}
                    id={`${id}-opt-${c.id}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(c)}
                    className={cn('flex items-center gap-3 px-3.5 py-2 cursor-pointer text-sm', i === activeIndex && 'bg-brand-accent/15')}
                  >
                    <span className="flex-1 min-w-0 truncate font-medium">{c.name}</span>
                    <span className="text-xs text-brand-text/55 tabular-nums shrink-0">{formatPhone(c.phone)}</span>
                  </li>
                ))}
              </ul>
              {results.length > MAX_SHOWN && <p className="px-3.5 py-2 text-xs text-brand-text/50 border-t border-brand-accent/10">Показано {MAX_SHOWN} з {results.length} — уточніть пошук</p>}
              {shown.length === 0 && (
                <div className="px-3.5 py-3 text-sm">
                  <p className="text-brand-text/60">{customers.length ? 'Клієнта не знайдено' : 'Клієнтів ще немає'}</p>
                  {onCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onCreate(text);
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-primary text-brand-on-primary text-xs font-semibold hover:bg-brand-primary-dark"
                    >
                      <UserPlus size={14} /> Додати клієнта
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CustomerCombobox;
