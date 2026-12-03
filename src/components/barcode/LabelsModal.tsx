import React, { useMemo, useState } from 'react';
import { Barcode as BarcodeIcon, Check, Copy, Printer, RefreshCw, Wand2 } from 'lucide-react';
import type { Product } from '../../types/store';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Barcode from './Barcode';
import { collectBarcodes, generateEan13 } from '../../lib/barcode';
import { productPricing } from '../../lib/inventory';
import { printLabels } from '../../lib/labelPrint';
import { cn, formatCurrency } from '../../lib/utils';

interface LabelsModalProps {
  product: Product | null;
  allProducts: Product[];
  onClose: () => void;
  /** Persists barcode changes (generate / reissue) immediately. */
  onSave: (product: Product) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for insecure contexts (http on a LAN IP).
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const LabelsContent: React.FC<{ product: Product; allProducts: Product[]; onSave: (p: Product) => void; onClose: () => void }> = ({ product, allProducts, onSave, onClose }) => {
  // Default number of labels = current stock of each variant.
  const [copies, setCopies] = useState<Record<string, string>>(() => Object.fromEntries(product.variants.map(v => [v.id, String(Math.max(0, v.quantity))])));
  const [copied, setCopied] = useState<string | null>(null);
  const [printed, setPrinted] = useState<number | null>(null);

  const pricing = productPricing(product);
  const price = formatCurrency(pricing.finalPrice);
  const oldPrice = pricing.discountAmount > 0 ? formatCurrency(product.retailPrice) : undefined;

  const taken = useMemo(() => collectBarcodes(allProducts), [allProducts]);
  const count = (id: string) => Math.max(0, Math.min(500, Math.floor(Number(copies[id]) || 0)));
  const withCode = product.variants.filter(v => v.barcode);
  const missing = product.variants.length - withCode.length;
  const totalLabels = withCode.reduce((a, v) => a + count(v.id), 0);

  const setCodeFor = (variantId: string, code: string) =>
    onSave({ ...product, variants: product.variants.map(v => (v.id === variantId ? { ...v, barcode: code } : v)) });

  const generate = (variantId: string) => setCodeFor(variantId, generateEan13(new Set(taken)));

  const reissue = (variantId: string) => {
    const v = product.variants.find(x => x.id === variantId);
    if (!v?.barcode) return generate(variantId);
    const label = `${v.size || 'варіант'}${v.color ? ' · ' + v.color : ''}`;
    if (!window.confirm(`Перевипустити штрихкод для «${label}»?\n\nСтарий код ${v.barcode} перестане розпізнаватися на касі — уже надруковані етикетки треба замінити.`)) return;
    setCodeFor(variantId, generateEan13(new Set(taken))); // `taken` includes the old code → never reused
  };

  const generateMissing = () => {
    const set = new Set(taken);
    onSave({ ...product, variants: product.variants.map(v => (v.barcode ? v : { ...v, barcode: generateEan13(set) })) });
  };

  const copy = async (code: string) => {
    if (await copyText(code)) {
      setCopied(code);
      window.setTimeout(() => setCopied(c => (c === code ? null : c)), 1500);
    }
  };

  const setAll = (fn: (stock: number) => number) =>
    setCopies(Object.fromEntries(product.variants.map(v => [v.id, String(fn(Math.max(0, v.quantity)))])));

  const print = () => {
    const n = printLabels(
      withCode.map(v => ({ name: product.name, size: v.size, color: v.color, price, oldPrice, barcode: v.barcode!, copies: count(v.id) })),
      `Етикетки — ${product.name}`
    );
    setPrinted(n);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-brand-text/70">
          <b className="text-brand-text">{product.sku}</b> · {price}
          {oldPrice && <span className="ml-1 line-through text-brand-text/40">{oldPrice}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAll(s => s)}>За залишком</Button>
          <Button size="sm" variant="ghost" onClick={() => setAll(() => 1)}>По 1</Button>
          <Button size="sm" variant="ghost" onClick={() => setAll(() => 0)}>Обнулити</Button>
        </div>
      </div>

      {missing > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <span>Без штрихкоду: {missing} з {product.variants.length} варіантів — вони не друкуються.</span>
          <Button size="sm" variant="outline" onClick={generateMissing}>
            <Wand2 size={14} className="mr-1" /> Згенерувати для всіх
          </Button>
        </div>
      )}

      {product.variants.length === 0 ? (
        <p className="text-sm text-center text-brand-text/50 py-6">У товару немає варіантів.</p>
      ) : (
        <ul className="space-y-2">
          {product.variants.map(v => (
            <li key={v.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-brand-accent/15 bg-white">
              <div className="sm:w-32 shrink-0">
                <div className="font-semibold text-sm">{v.size || '—'}{v.color && <span className="font-normal text-brand-text/60"> · {v.color}</span>}</div>
                <div className={cn('text-xs', v.quantity === 0 ? 'text-red-500' : 'text-brand-text/50')}>залишок {v.quantity} шт.</div>
              </div>

              <div className="flex-1 min-w-0 flex items-center gap-2">
                {v.barcode ? (
                  <>
                    <div className="bg-white rounded border border-brand-accent/10 px-1">
                      <Barcode value={v.barcode} height={32} barWidth={1.2} fontSize={11} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <button type="button" onClick={() => copy(v.barcode!)} className="inline-flex items-center gap-1 text-xs text-brand-accent-dark hover:underline" title="Копіювати код">
                        {copied === v.barcode ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
                        {copied === v.barcode ? 'Скопійовано' : 'Копіювати'}
                      </button>
                      <button type="button" onClick={() => reissue(v.id)} className="inline-flex items-center gap-1 text-xs text-brand-text/60 hover:text-brand-text hover:underline" title="Замінити на новий EAN-13">
                        <RefreshCw size={13} /> Перевипустити
                      </button>
                    </div>
                  </>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => generate(v.id)}>
                    <BarcodeIcon size={14} className="mr-1" /> Згенерувати
                  </Button>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-brand-text/60 shrink-0">
                Етикеток
                <input
                  type="number"
                  min={0}
                  max={500}
                  disabled={!v.barcode}
                  value={copies[v.id] ?? '0'}
                  onChange={e => setCopies(prev => ({ ...prev, [v.id]: e.target.value }))}
                  className="w-20 px-2 py-1.5 text-sm text-center bg-white border border-brand-accent/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30 disabled:opacity-40"
                />
              </label>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-brand-accent/10">
        <p className="text-sm text-brand-text/60" role="status">
          {printed !== null ? `Надіслано на друк: ${printed} етикеток` : `До друку: ${totalLabels} етикеток (58×40 мм)`}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>Закрити</Button>
          <Button onClick={print} disabled={totalLabels === 0}>
            <Printer size={16} className="mr-2" /> Друкувати етикетки
          </Button>
        </div>
      </div>
    </div>
  );
};

/** Barcodes & labels of one product: generate / reissue codes, choose copies, print. */
const LabelsModal: React.FC<LabelsModalProps> = ({ product, allProducts, onClose, onSave }) => (
  <Modal isOpen={!!product} onClose={onClose} title={product ? `Штрихкоди та етикетки — ${product.name}` : ''} className="max-w-3xl">
    {product && <LabelsContent key={product.id} product={product} allProducts={allProducts} onSave={onSave} onClose={onClose} />}
  </Modal>
);

export default LabelsModal;
