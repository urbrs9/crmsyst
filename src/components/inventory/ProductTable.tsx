import React, { useState } from 'react';
import { Edit2, Trash2, PackageOpen, Zap, Check, X, ImageOff, Barcode as BarcodeIcon } from 'lucide-react';
import { barcodeCoverage } from '../../lib/barcode';
import type { Product } from '../../types/store';
import { formatCurrency, cn } from '../../lib/utils';
import PhotoImg from '../ui/PhotoImg';
import {
  MARGIN_BADGE_CLASS,
  MARGIN_TEXT_CLASS,
  STOCK_STATUS_CLASS,
  STOCK_STATUS_LABEL,
  calcPricing,
  clampDiscount,
  getStockStatus,
  getTotalStock,
  parsePrice,
  productPricing,
} from '../../lib/inventory';

interface ProductTableProps {
  products: Product[];
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
  onQuickSave: (product: Product) => void;
  onLabels: (product: Product) => void;
  /** A scanned / searched barcode: the matching variant chip is highlighted. */
  highlightBarcode?: string;
}

const Thumb: React.FC<{ src?: string }> = ({ src }) => {
  const [broken, setBroken] = useState(false);
  return (
    <div className="w-11 h-11 rounded-lg bg-brand-accent/15 flex items-center justify-center overflow-hidden shrink-0">
      {src && !broken ? (
        <PhotoImg src={src} alt="" className="w-full h-full object-cover" onError={() => setBroken(true)} />
      ) : src ? (
        <ImageOff size={16} className="text-brand-accent-dark" />
      ) : (
        <PackageOpen size={18} className="text-brand-accent-dark" />
      )}
    </div>
  );
};

const smallInput =
  'w-full px-2 py-1.5 text-sm bg-white border border-brand-accent/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30';

/** Inline editor for the most frequent changes: prices, discount and stock per variant. */
const QuickEditRow: React.FC<{ product: Product; onSave: (p: Product) => void; onCancel: () => void }> = ({ product, onSave, onCancel }) => {
  const [cost, setCost] = useState(String(product.costPrice));
  const [retail, setRetail] = useState(String(product.retailPrice));
  const [discount, setDiscount] = useState(String(product.discountPercent));
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(product.variants.map(v => [v.id, String(v.quantity)]))
  );

  const pricing = calcPricing(parsePrice(cost), parsePrice(retail), parsePrice(discount));
  const retailInvalid = parsePrice(retail) <= 0;

  const save = () => {
    if (retailInvalid) return;
    onSave({
      ...product,
      costPrice: Math.max(0, parsePrice(cost)),
      retailPrice: Math.max(0, parsePrice(retail)),
      discountPercent: clampDiscount(parsePrice(discount)),
      variants: product.variants.map(v => ({ ...v, quantity: Math.max(0, Math.floor(parsePrice(qty[v.id] ?? '0'))) })),
    });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') onCancel();
  };

  return (
    <tr className="bg-brand-accent/5 border-b border-brand-accent/15">
      <td colSpan={6} className="px-4 py-4" onKeyDown={onKey}>
        <div className="flex flex-col lg:flex-row gap-5">
          <div className="grid grid-cols-3 gap-3 lg:w-96 shrink-0">
            <label className="text-[11px] font-semibold uppercase text-brand-text/60 space-y-1">
              <span>Закупівля</span>
              <input className={smallInput} type="number" min={0} value={cost} onChange={e => setCost(e.target.value)} autoFocus />
            </label>
            <label className="text-[11px] font-semibold uppercase text-brand-text/60 space-y-1">
              <span>Роздріб</span>
              <input className={cn(smallInput, retailInvalid && 'border-red-400')} type="number" min={0} value={retail} onChange={e => setRetail(e.target.value)} />
            </label>
            <label className="text-[11px] font-semibold uppercase text-brand-text/60 space-y-1">
              <span>Знижка %</span>
              <input className={smallInput} type="number" min={0} max={100} value={discount} onChange={e => setDiscount(e.target.value)} />
            </label>
            <div className="col-span-3 text-xs text-brand-text/70">
              Продаж: <b>{formatCurrency(pricing.finalPrice)}</b> · Прибуток:{' '}
              <b className={MARGIN_TEXT_CLASS[pricing.level]}>{formatCurrency(pricing.profit)}</b> · Маржа:{' '}
              <b className={MARGIN_TEXT_CLASS[pricing.level]}>{pricing.marginPercent.toFixed(1)}%</b>
            </div>
          </div>

          <div className="flex-1">
            <div className="text-[11px] font-semibold uppercase text-brand-text/60 mb-1">Залишки по варіантах</div>
            {product.variants.length === 0 ? (
              <p className="text-xs text-brand-text/50">Немає варіантів — додайте їх через повне редагування.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {product.variants.map(v => (
                  <label key={v.id} className="flex items-center gap-1.5 bg-white border border-brand-accent/20 rounded-lg pl-2 pr-1 py-1 text-xs">
                    <span className="font-medium whitespace-nowrap">
                      {v.size}
                      {v.color && <span className="text-brand-text/50"> · {v.color}</span>}
                    </span>
                    <input
                      type="number"
                      min={0}
                      className="w-16 px-1.5 py-1 text-sm text-center border border-brand-accent/20 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
                      value={qty[v.id] ?? ''}
                      onChange={e => setQty(prev => ({ ...prev, [v.id]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex lg:flex-col gap-2 justify-end">
            <button type="button" onClick={save} disabled={retailInvalid} className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-brand-primary text-brand-on-primary text-sm hover:bg-brand-primary-dark disabled:opacity-50">
              <Check size={16} /> Зберегти
            </button>
            <button type="button" onClick={onCancel} className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-brand-accent/30 text-sm hover:bg-white">
              <X size={16} /> Скасувати
            </button>
          </div>
        </div>
      </td>
    </tr>
  );
};

const ProductTable: React.FC<ProductTableProps> = ({ products, onEdit, onDelete, onQuickSave, onLabels, highlightBarcode }) => {
  const [quickEditId, setQuickEditId] = useState<string | null>(null);

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-brand-text/40">
        <PackageOpen size={48} strokeWidth={1.5} />
        <p className="mt-3 text-sm font-medium">Товарів не знайдено</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[860px]">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-brand-text/50 border-b border-brand-accent/15">
            <th className="py-3 px-4 font-semibold">Товар</th>
            <th className="py-3 px-4 font-semibold">Категорія</th>
            <th className="py-3 px-4 font-semibold">Залишки</th>
            <th className="py-3 px-4 font-semibold text-right">Ціна</th>
            <th className="py-3 px-4 font-semibold text-right">Прибуток / Маржа</th>
            <th className="py-3 px-4 font-semibold text-center">Дії</th>
          </tr>
        </thead>
        <tbody>
          {products.map(p => {
            const totalQty = getTotalStock(p.variants);
            const status = getStockStatus(p.variants);
            const pricing = productPricing(p);
            const isQuick = quickEditId === p.id;

            return (
              <React.Fragment key={p.id}>
                <tr className={cn('border-b border-brand-accent/10 hover:bg-brand-accent/5 transition-colors', isQuick && 'bg-brand-accent/5')}>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <Thumb key={(p.photos[0] ?? '').slice(-48)} src={p.photos[0]} />
                      <div className="min-w-0">
                        <div className="font-semibold text-brand-text truncate max-w-[16rem]">{p.name}</div>
                        <div className="text-xs text-brand-text/50">
                          {p.sku} · {p.brand || '—'}
                          {p.photos.length > 1 && <span> · {p.photos.length} фото</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-status-powder/40 text-brand-text">{p.category}</span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap', STOCK_STATUS_CLASS[status])}>
                        {STOCK_STATUS_LABEL[status]}
                      </span>
                      <span className="text-xs font-semibold text-brand-text">{totalQty} шт.</span>
                    </div>
                    <div className="flex flex-wrap gap-1 max-w-[18rem]">
                      {p.variants.map(v => (
                        <span
                          key={v.id}
                          title={`${v.size}${v.color ? ' · ' + v.color : ''}: ${v.quantity} шт.${v.barcode ? ` · ${v.barcode}` : ' · без штрихкоду'}`}
                          className={cn(
                            'text-[11px] px-1.5 py-0.5 rounded',
                            v.quantity > 0 ? 'bg-status-olive/20 text-brand-text' : 'bg-red-100 text-red-500 line-through',
                            highlightBarcode && v.barcode === highlightBarcode && 'ring-2 ring-brand-accent-dark font-semibold'
                          )}
                        >
                          {v.size}
                          {v.color && <span className="opacity-60">/{v.color.slice(0, 3)}</span>}·{v.quantity}
                        </span>
                      ))}
                    </div>
                    {p.variants.length > 0 && (() => {
                      const { withCode, total } = barcodeCoverage(p);
                      return (
                        <button
                          type="button"
                          onClick={() => onLabels(p)}
                          className={cn('mt-1 inline-flex items-center gap-1 text-[11px] hover:underline', withCode === total ? 'text-brand-text/50' : 'text-amber-700')}
                          title="Штрихкоди та етикетки"
                        >
                          <BarcodeIcon size={12} /> {withCode === total ? 'штрихкоди: усі' : `штрихкоди: ${withCode}/${total}`}
                        </button>
                      );
                    })()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="font-semibold text-brand-text">{formatCurrency(pricing.finalPrice)}</div>
                    {p.discountPercent > 0 && (
                      <div className="text-xs text-brand-text/40">
                        <span className="line-through">{formatCurrency(p.retailPrice)}</span>
                        <span className="ml-1 text-status-terracotta font-semibold">−{p.discountPercent}%</span>
                      </div>
                    )}
                    <div className="text-[11px] text-brand-text/40">закуп. {formatCurrency(p.costPrice)}</div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className={cn('font-semibold', MARGIN_TEXT_CLASS[pricing.level])}>{formatCurrency(pricing.profit)}</div>
                    <span className={cn('inline-block mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded', MARGIN_BADGE_CLASS[pricing.level])}>
                      {pricing.marginPercent.toFixed(1)}%
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        title="Швидке редагування"
                        onClick={() => setQuickEditId(isQuick ? null : p.id)}
                        className={cn('p-1.5 rounded-lg transition-colors', isQuick ? 'bg-brand-primary text-brand-on-primary' : 'text-amber-600 hover:bg-amber-50')}
                      >
                        <Zap size={16} />
                      </button>
                      <button type="button" title="Штрихкоди / Етикетки" onClick={() => onLabels(p)} className="p-1.5 rounded-lg text-brand-text/70 hover:bg-brand-accent/15 transition-colors">
                        <BarcodeIcon size={16} />
                      </button>
                      <button type="button" title="Редагувати" onClick={() => onEdit(p)} className="p-1.5 rounded-lg text-brand-accent-dark hover:bg-brand-accent/15 transition-colors">
                        <Edit2 size={16} />
                      </button>
                      <button type="button" title="Видалити" onClick={() => onDelete(p)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 transition-colors">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
                {isQuick && (
                  <QuickEditRow
                    product={p}
                    onCancel={() => setQuickEditId(null)}
                    onSave={updated => {
                      onQuickSave(updated);
                      setQuickEditId(null);
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default ProductTable;
