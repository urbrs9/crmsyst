import React from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { DEFAULT_LABEL_DESIGN, STORE_NAME_MAX, type LabelDesign } from '../../lib/labelDesign';

interface LabelDesignerProps {
  design: LabelDesign;
  onChange: (d: LabelDesign) => void;
  /** data.store.name — used when no custom text is set. */
  storeName: string;
  /** The product has a valid price (> 0). */
  hasPrice: boolean;
  /** The product has an active discount. */
  hasDiscount: boolean;
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean; children?: React.ReactNode }> = ({
  checked, onChange, label, hint, disabled, children,
}) => (
  <div className={cn('rounded-xl border p-3 transition-colors', checked && !disabled ? 'border-brand-accent/40 bg-brand-accent/5' : 'border-brand-accent/15', disabled && 'opacity-50')}>
    <label className="flex items-start justify-between gap-3 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-[11px] text-brand-text/50">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0 mt-0.5">
        <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
        <span className="w-9 h-5 rounded-full bg-brand-accent/25 peer-checked:bg-brand-accent-dark peer-focus-visible:ring-2 peer-focus-visible:ring-brand-accent/50 transition-colors" />
        <span className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
    {checked && !disabled && children && <div className="mt-2.5 space-y-2">{children}</div>}
  </div>
);

const SubCheck: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <label className={cn('flex items-center gap-2 text-xs', disabled ? 'opacity-50' : 'cursor-pointer')}>
    <input type="checkbox" className="size-3.5 accent-brand-primary-dark" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    {label}
  </label>
);

/** Switches for what the label shows; every change applies to the live preview and is remembered. */
const LabelDesigner: React.FC<LabelDesignerProps> = ({ design: d, onChange, storeName, hasPrice, hasDiscount }) => {
  const set = <K extends keyof LabelDesign>(k: K, v: LabelDesign[K]) => onChange({ ...d, [k]: v });
  const autoName = storeName.trim();

  return (
    <div className="space-y-2">
      <Toggle
        checked={d.showStoreName}
        onChange={v => set('showStoreName', v)}
        label="Назва магазину"
        hint={d.storeNameText.trim() ? 'Власний текст' : autoName ? `З налаштувань: «${autoName}»` : 'Назву магазину не задано — введіть текст'}
      >
        <div className="flex gap-2">
          <input
            value={d.storeNameText}
            maxLength={STORE_NAME_MAX}
            onChange={e => set('storeNameText', e.target.value)}
            placeholder={autoName || 'Текст на етикетці'}
            aria-label="Текст назви магазину на етикетці"
            className="flex-1 min-w-0 px-2.5 py-1.5 text-sm bg-white border border-brand-accent/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
          />
          {d.storeNameText && (
            <button type="button" onClick={() => set('storeNameText', '')} title="Повернути назву з налаштувань" className="p-1.5 rounded-lg text-brand-text/60 hover:bg-brand-accent/10">
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </Toggle>

      <Toggle checked={d.showProductName} onChange={v => set('showProductName', v)} label="Назва товару" />

      <Toggle
        checked={d.showVariant || d.showSku}
        onChange={v => onChange({ ...d, showVariant: v, showSku: v ? d.showSku : false })}
        label="Розмір / колір, SKU"
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <SubCheck checked={d.showVariant} onChange={v => set('showVariant', v)} label="Розмір і колір" />
          <SubCheck checked={d.showSku} onChange={v => set('showSku', v)} label="Артикул (SKU)" />
        </div>
      </Toggle>

      <Toggle checked={d.showPrice} onChange={v => set('showPrice', v)} label="Ціна" hint={hasPrice ? undefined : 'У товару не задана ціна — сума не друкується'}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Яку ціну друкувати">
          {(
            [
              ['final', hasDiscount ? 'Зі знижкою' : 'Ціна продажу'],
              ['retail', 'Без знижки'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={d.priceMode === mode}
              onClick={() => set('priceMode', mode)}
              className={cn('px-2.5 py-1 text-xs rounded-lg border', d.priceMode === mode ? 'bg-brand-primary text-brand-on-primary border-brand-primary' : 'border-brand-accent/30 hover:bg-brand-accent/10')}
            >
              {label}
            </button>
          ))}
        </div>
        <SubCheck
          checked={d.showOldPrice}
          onChange={v => set('showOldPrice', v)}
          disabled={d.priceMode !== 'final' || !hasDiscount}
          label={hasDiscount ? 'Показувати стару ціну перекресленою' : 'Стара ціна (лише коли діє знижка)'}
        />
      </Toggle>

      <Toggle checked={d.showBarcode} onChange={v => set('showBarcode', v)} label="Штрихкод" hint="Смужки для сканера">
        <SubCheck checked={d.showBarcodeDigits} onChange={v => set('showBarcodeDigits', v)} label="Цифри під смужками" />
      </Toggle>

      <button type="button" onClick={() => onChange({ ...DEFAULT_LABEL_DESIGN })} className="inline-flex items-center gap-1 text-xs text-brand-text/55 hover:text-brand-text hover:underline">
        <RotateCcw size={12} /> Налаштування за замовчуванням
      </button>
    </div>
  );
};

export default LabelDesigner;
