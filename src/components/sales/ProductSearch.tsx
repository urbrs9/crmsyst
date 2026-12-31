import React, { useId, useMemo, useState } from 'react';
import { Plus, ScanLine, Search } from 'lucide-react';
import type { Product } from '../../types/store';
import { scanBarcode, searchVariants } from '../../lib/cart';
import { cn, formatCurrency } from '../../lib/utils';

interface Props {
  products: Product[];
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** Adds one unit; the parent checks stock and shows the result. */
  onAdd: (productId: string, variantId: string) => void;
  onMessage: (kind: 'error' | 'info', text: string) => void;
  onTyping?: () => void;
  /** Extra filter (category/subcategory) applied before the text search. */
  filter?: (p: Product) => boolean;
}

/**
 * Product search for a sale: name, SKU, brand, size, colour or barcode, filtered as you type.
 * A scanner types the code and presses Enter — an exact barcode adds that variant at once and clears the field.
 */
const ProductSearch: React.FC<Props> = ({ products, inputRef, onAdd, onMessage, onTyping, filter }) => {
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const pool = useMemo(() => (filter ? products.filter(filter) : products), [products, filter]);
  const matches = useMemo(() => searchVariants(pool, query, 12), [pool, query]);
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));
  const open = query.trim().length > 0;

  const add = (productId: string, variantId: string) => {
    onAdd(productId, variantId);
    setQuery('');
    setActive(0);
    inputRef.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!matches.length) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + matches.length) % matches.length);
      return;
    }
    if (e.key === 'Escape') {
      if (query) {
        e.preventDefault();
        setQuery('');
      }
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // Barcodes are searched in the whole stock: a scan must work whatever filter is set.
    const hit = scanBarcode(products, query);
    if (hit) {
      if (hit.variant.quantity <= 0) {
        setQuery('');
        return onMessage('error', `«${hit.product.name}» (${hit.variant.size || '—'}) немає в наявності.`);
      }
      return add(hit.product.id, hit.variant.id);
    }
    const chosen = matches[activeIndex];
    if (chosen && chosen.variant.quantity > 0) return add(chosen.product.id, chosen.variant.id);
    if (chosen) return onMessage('info', 'Цього варіанта немає в наявності — оберіть інший.');
    if (query.trim()) onMessage('info', `Нічого не знайдено за «${query.trim()}».`);
  };

  return (
    <div>
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-text/40 size-5" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[activeIndex] ? `${id}-opt-${matches[activeIndex].variant.id}` : undefined}
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
            onTyping?.();
          }}
          onKeyDown={onKey}
          placeholder="Назва, артикул або штрихкод…"
          aria-label="Пошук товару"
          autoComplete="off"
          className="w-full pl-11 pr-11 py-3 bg-white border border-brand-accent/30 rounded-xl"
        />
        <span
          className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-text/35"
          title="Сканер працює завжди: просто відскануйте товар, натискати нічого не треба"
        >
          <ScanLine className="size-5" aria-hidden />
        </span>
      </div>

      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Знайдені товари" className="mt-2 rounded-xl border border-brand-accent/20 divide-y divide-brand-accent/10 overflow-hidden bg-white">
          {matches.length === 0 ? (
            <li role="presentation" className="px-4 py-3 text-sm text-brand-text/55">Нічого не знайдено. Перевірте назву або додайте товар на Складі.</li>
          ) : (
            matches.map(({ product, variant }, i) => {
              const out = variant.quantity <= 0;
              const price = product.retailPrice * (1 - product.discountPercent / 100);
              return (
                <li
                  key={variant.id}
                  id={`${id}-opt-${variant.id}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  aria-disabled={out}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => !out && add(product.id, variant.id)}
                  className={cn(
                    'grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_6rem_7rem_1rem] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm',
                    out ? 'text-brand-text/40 cursor-not-allowed' : 'cursor-pointer',
                    i === activeIndex && !out && 'bg-brand-accent/12',
                    i === activeIndex && out && 'bg-brand-accent/5'
                  )}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold truncate">{product.name}</span>
                    <span className="block text-xs opacity-70 truncate">
                      {product.sku}
                      {variant.barcode ? ` · ${variant.barcode}` : ''}
                    </span>
                  </span>
                  <span className="text-xs sm:text-sm truncate" title="Розмір">{variant.size || '—'}</span>
                  <span className="text-xs sm:text-sm truncate hidden sm:block" title="Колір">{variant.color || '—'}</span>
                  <span className={cn('text-right font-semibold tabular-nums hidden sm:block', out && 'line-through decoration-1')}>{formatCurrency(price)}</span>
                  <span className={cn('text-right text-xs tabular-nums hidden sm:block', out ? 'font-semibold' : 'text-brand-text/60')}>
                    {out ? 'Немає в наявності' : `${variant.quantity} шт.`}
                  </span>
                  {out ? <span className="hidden sm:block" /> : <Plus size={16} className="text-brand-accent-dark hidden sm:block" aria-hidden />}
                  {/* Compact second line on narrow screens */}
                  <span className="sm:hidden col-span-2 text-xs opacity-80">
                    {variant.color || '—'} · {formatCurrency(price)} · {out ? 'Немає в наявності' : `${variant.quantity} шт.`}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};

export default ProductSearch;
