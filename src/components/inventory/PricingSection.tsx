import React from 'react';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import { LOW_MARGIN_THRESHOLD, MARGIN_TEXT_CLASS, calcPricing, parsePrice } from '../../lib/inventory';
import { cn, formatCurrency } from '../../lib/utils';
import Input from '../ui/Input';

export interface PriceDraft {
  costPrice: string;
  retailPrice: string;
  discountPercent: string;
}

interface PricingSectionProps {
  value: PriceDraft;
  onChange: (value: PriceDraft) => void;
  errors?: Partial<Record<keyof PriceDraft, string>>;
}

const PricingSection: React.FC<PricingSectionProps> = ({ value, onChange, errors }) => {
  const pricing = calcPricing(parsePrice(value.costPrice), parsePrice(value.retailPrice), parsePrice(value.discountPercent));
  const set = (field: keyof PriceDraft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [field]: e.target.value });

  const tone = MARGIN_TEXT_CLASS[pricing.level];
  const boxTone =
    pricing.level === 'negative'
      ? 'border-red-300 bg-red-50'
      : pricing.level === 'low'
        ? 'border-orange-200 bg-orange-50'
        : 'border-brand-accent/10 bg-white';

  return (
    <div className="p-5 bg-brand-accent/5 rounded-2xl space-y-5">
      <h4 className="font-bold text-brand-accent-dark">Ціноутворення</h4>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Input label="Закупівельна ціна, грн" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" value={value.costPrice} onChange={set('costPrice')} error={errors?.costPrice} />
        <Input label="Роздрібна ціна, грн" type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" value={value.retailPrice} onChange={set('retailPrice')} error={errors?.retailPrice} />
        <Input label="Знижка, %" type="number" min={0} max={100} step="1" inputMode="decimal" placeholder="0" value={value.discountPercent} onChange={set('discountPercent')} error={errors?.discountPercent} />
      </div>

      <div className={cn('grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl border transition-colors', boxTone)}>
        <div className="flex flex-col">
          <span className="text-[11px] text-brand-text/60 uppercase font-semibold">Ціна продажу</span>
          <span className="text-lg font-bold text-brand-text">{formatCurrency(pricing.finalPrice)}</span>
          {pricing.discountAmount > 0 && (
            <span className="text-[11px] text-brand-text/50">знижка −{formatCurrency(pricing.discountAmount)}</span>
          )}
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] text-brand-text/60 uppercase font-semibold">Прибуток / од.</span>
          <span className={cn('text-lg font-bold flex items-center gap-1', tone)}>
            {pricing.profit >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
            {formatCurrency(pricing.profit)}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] text-brand-text/60 uppercase font-semibold">Маржа</span>
          <span className={cn('text-lg font-bold', tone)}>{pricing.marginPercent.toFixed(1)}%</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] text-brand-text/60 uppercase font-semibold">Націнка</span>
          <span className="text-lg font-bold text-brand-text">{pricing.markupPercent.toFixed(1)}%</span>
        </div>
      </div>

      {pricing.level !== 'ok' && (
        <p className={cn('flex items-start gap-2 text-xs font-medium', tone)}>
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {pricing.level === 'negative'
            ? 'Від’ємна маржа: ціна продажу нижча за закупівельну — товар продається у збиток.'
            : `Низька маржа (менше ${LOW_MARGIN_THRESHOLD}%). Перевірте знижку або роздрібну ціну.`}
        </p>
      )}
    </div>
  );
};

export default PricingSection;
