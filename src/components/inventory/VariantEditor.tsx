import React, { useMemo, useState } from 'react';
import { Barcode as BarcodeIcon, Eye, EyeOff, Layers, Minus, Plus, RefreshCw, ScanLine, Trash2, Wand2 } from 'lucide-react';
import type { Category, ProductVariant } from '../../types/store';
import {
  SIZE_PRESETS,
  STOCK_STATUS_CLASS,
  STOCK_STATUS_LABEL,
  createVariant,
  getStockStatus,
  getTotalStock,
  variantKey,
} from '../../lib/inventory';
import { generateEan13, normalizeBarcode, variantBarcodeErrors } from '../../lib/barcode';
import { cn } from '../../lib/utils';
import Button from '../ui/Button';
import BarcodeLabel from '../barcode/BarcodeLabel';
import { buildLabelContent, loadLabelDesign, type LabelSource } from '../../lib/labelDesign';

interface VariantEditorProps {
  variants: ProductVariant[];
  category: Category;
  onChange: (variants: ProductVariant[]) => void;
  error?: string;
  /** Barcodes used by *other* products (for uniqueness). */
  takenBarcodes: Set<string>;
  /** For the label preview (uses the saved label design). */
  labelProduct: LabelSource['product'];
  storeName: string;
}

const cellInput =
  'w-full px-3 py-2 text-sm bg-white border border-brand-accent/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30';

const VariantEditor: React.FC<VariantEditorProps> = ({ variants, category, onChange, error, takenBarcodes, labelProduct, storeName }) => {
  // The label designer's saved settings; the barcode is always shown here since this preview sits next to the code field.
  const [labelDesign] = useState(() => ({ ...loadLabelDesign(), showBarcode: true }));
  const [bulkColor, setBulkColor] = useState('');
  const [bulkSizes, setBulkSizes] = useState<string[]>([]);
  const [showBulk, setShowBulk] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);

  const total = getTotalStock(variants);
  const status = getStockStatus(variants);
  const presets = SIZE_PRESETS[category];
  const withoutCode = variants.filter(v => !normalizeBarcode(v.barcode ?? '')).length;

  const duplicateIds = useMemo(() => {
    const seen = new Map<string, string>();
    const dups = new Set<string>();
    for (const v of variants) {
      if (!v.size.trim()) continue;
      const key = variantKey(v);
      const first = seen.get(key);
      if (first) {
        dups.add(first);
        dups.add(v.id);
      } else seen.set(key, v.id);
    }
    return dups;
  }, [variants]);

  const barcodeErrors = useMemo(() => variantBarcodeErrors(variants, takenBarcodes), [variants, takenBarcodes]);

  /** All codes currently in use: other products + this form. */
  const takenNow = () => {
    const set = new Set(takenBarcodes);
    variants.forEach(v => v.barcode && set.add(normalizeBarcode(v.barcode)));
    return set;
  };

  const update = (id: string, patch: Partial<ProductVariant>) => onChange(variants.map(v => (v.id === id ? { ...v, ...patch } : v)));

  const setQty = (id: string, raw: number) => update(id, { quantity: Math.max(0, Math.floor(Number.isFinite(raw) ? raw : 0)) });

  const remove = (id: string) => onChange(variants.filter(v => v.id !== id));

  const add = () => {
    const last = variants[variants.length - 1];
    onChange([...variants, createVariant({ color: last?.color ?? '' })]);
  };

  const generate = (id: string) => update(id, { barcode: generateEan13(takenNow()) });

  const reissue = (v: ProductVariant) => {
    const old = normalizeBarcode(v.barcode ?? '');
    if (
      old &&
      !window.confirm(
        `Перевипустити штрихкод для «${v.size || 'варіанта'}${v.color ? ' · ' + v.color : ''}»?\n\nСтарий код ${old} перестане розпізнаватися — уже надруковані етикетки доведеться замінити.`
      )
    )
      return;
    const taken = takenNow();
    taken.add(old); // never hand the same code back
    update(v.id, { barcode: generateEan13(taken) });
  };

  const generateAll = () => {
    const taken = takenNow();
    onChange(variants.map(v => (normalizeBarcode(v.barcode ?? '') ? v : { ...v, barcode: generateEan13(taken) })));
  };

  const applyBulk = () => {
    const existing = new Set(variants.map(variantKey));
    const fresh = bulkSizes.map(size => createVariant({ size, color: bulkColor.trim() })).filter(v => !existing.has(variantKey(v)));
    // Replace a single empty placeholder row instead of keeping it.
    const base = variants.filter(v => v.size.trim() || v.color.trim() || v.quantity > 0 || v.barcode);
    onChange([...base, ...fresh]);
    setBulkSizes([]);
    setShowBulk(false);
  };

  const togglePreview = (id: string) => setPreviews(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="font-bold text-brand-accent-dark">Варіанти</h4>
          <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full', STOCK_STATUS_CLASS[status])}>{STOCK_STATUS_LABEL[status]}</span>
          <span className="text-xs text-brand-text/60">
            Всього: <b className="text-brand-text">{total}</b> шт. · {variants.length} комб.
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={generateAll} disabled={withoutCode === 0} title="Присвоїти EAN-13 усім варіантам без штрихкоду">
            <Wand2 size={14} className="mr-1" /> Штрихкоди для всіх{withoutCode > 0 ? ` (${withoutCode})` : ''}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowBulk(s => !s)}>
            <Layers size={14} className="mr-1" /> Сітка розмірів
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <Plus size={14} className="mr-1" /> Додати
          </Button>
        </div>
      </div>

      {showBulk && (
        <div className="p-4 rounded-xl border border-brand-accent/20 bg-white space-y-3">
          <p className="text-xs text-brand-text/60">Оберіть розміри та колір — буде створено комбінації (наявні пропускаються).</p>
          <div className="flex flex-wrap gap-1.5">
            {presets.map(size => {
              const active = bulkSizes.includes(size);
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setBulkSizes(prev => (active ? prev.filter(s => s !== size) : [...prev, size]))}
                  className={cn('px-2.5 py-1 text-xs rounded-lg border transition-colors', active ? 'bg-brand-primary text-brand-on-primary border-brand-primary' : 'border-brand-accent/30 hover:bg-brand-accent/10')}
                >
                  {size}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input className={cellInput} placeholder="Колір (напр. Чорний)" value={bulkColor} onChange={e => setBulkColor(e.target.value)} />
            <Button type="button" size="sm" disabled={bulkSizes.length === 0} onClick={applyBulk}>
              Створити ({bulkSizes.length})
            </Button>
          </div>
        </div>
      )}

      {variants.length === 0 ? (
        <p className="text-sm text-brand-text/50 py-4 text-center border border-dashed border-brand-accent/30 rounded-xl">Немає варіантів — товар відображатиметься як відсутній.</p>
      ) : (
        <div className="space-y-2">
          <datalist id="variant-size-presets">
            {presets.map(s => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {variants.map(v => {
            const dup = duplicateIds.has(v.id);
            const code = normalizeBarcode(v.barcode ?? '');
            const codeError = barcodeErrors.get(v.id);
            const preview = previews.includes(v.id) && code && !codeError;
            return (
              <div
                key={v.id}
                className={cn('p-2.5 rounded-xl border space-y-2', dup || codeError ? 'bg-red-50/60 border-red-200' : v.quantity === 0 ? 'bg-brand-accent/5 border-brand-accent/10' : 'border-brand-accent/15')}
              >
                <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_9rem_2.5rem] gap-2 items-center">
                  <input className={cellInput} list="variant-size-presets" placeholder="Розмір" aria-label="Розмір" value={v.size} onChange={e => update(v.id, { size: e.target.value })} />
                  <input className={cellInput} placeholder="Колір" aria-label="Колір" value={v.color} onChange={e => update(v.id, { color: e.target.value })} />
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setQty(v.id, v.quantity - 1)} className="p-2 rounded-lg hover:bg-brand-accent/10" aria-label="Менше">
                      <Minus size={14} />
                    </button>
                    <input type="number" min={0} step={1} aria-label="Кількість" className={cn(cellInput, 'text-center px-1')} value={v.quantity} onChange={e => setQty(v.id, e.target.valueAsNumber)} />
                    <button type="button" onClick={() => setQty(v.id, v.quantity + 1)} className="p-2 rounded-lg hover:bg-brand-accent/10" aria-label="Більше">
                      <Plus size={14} />
                    </button>
                  </div>
                  <button type="button" onClick={() => remove(v.id)} className="justify-self-end sm:justify-self-center p-2 rounded-lg text-red-400 hover:bg-red-50" title="Видалити варіант">
                    <Trash2 size={18} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[12rem]">
                    <ScanLine size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-brand-text/40" />
                    <input
                      className={cn(cellInput, 'pl-8 font-mono tracking-wide', codeError && 'border-red-400')}
                      placeholder="Штрихкод: відскануйте, введіть або згенеруйте"
                      aria-label="Штрихкод"
                      inputMode="text"
                      value={v.barcode ?? ''}
                      // Scanners send Enter after the code — don't submit the whole form.
                      onKeyDown={e => e.key === 'Enter' && e.preventDefault()}
                      onChange={e => update(v.id, { barcode: e.target.value.replace(/\s+/g, '') || undefined })}
                    />
                  </div>
                  {code ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => reissue(v)} title="Замінити на новий унікальний EAN-13">
                      <RefreshCw size={14} className="mr-1" /> Перевипустити
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => generate(v.id)} title="Створити унікальний EAN-13">
                      <BarcodeIcon size={14} className="mr-1" /> Згенерувати
                    </Button>
                  )}
                  <button
                    type="button"
                    disabled={!code || !!codeError}
                    onClick={() => togglePreview(v.id)}
                    className="p-2 rounded-lg text-brand-accent-dark hover:bg-brand-accent/10 disabled:opacity-30 disabled:pointer-events-none"
                    title={preview ? 'Сховати етикетку' : 'Показати етикетку'}
                    aria-pressed={!!preview}
                  >
                    {preview ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {preview && <BarcodeLabel content={buildLabelContent(labelDesign, { product: labelProduct, variant: { ...v, barcode: code }, storeName })} />}
                {dup && <p className="text-[11px] text-red-500 px-1">Така комбінація розміру й кольору вже існує</p>}
                {codeError && <p className="text-[11px] text-red-500 px-1">{codeError}</p>}
              </div>
            );
          })}
        </div>
      )}
      {error && <p className="text-xs text-red-500 ml-1">{error}</p>}
    </div>
  );
};

export default VariantEditor;
