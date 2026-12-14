import React, { useMemo, useState } from 'react';
import { AlertTriangle, Barcode as BarcodeIcon, Check, Copy, Printer, RefreshCw, SlidersHorizontal, Wand2 } from 'lucide-react';
import type { Product } from '../../types/store';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Barcode from './Barcode';
import BarcodeLabel from './BarcodeLabel';
import LabelDesigner from './LabelDesigner';
import { collectBarcodes, generateEan13 } from '../../lib/barcode';
import { productPricing } from '../../lib/inventory';
import { anyElementOn, buildLabelContent, isEmptyLabel, loadLabelDesign, saveLabelDesign, type LabelDesign } from '../../lib/labelDesign';
import { MAX_COPIES, printLabels } from '../../lib/labelPrint';
import { cn } from '../../lib/utils';

interface LabelsModalProps {
  product: Product | null;
  allProducts: Product[];
  storeName: string;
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

const LabelsContent: React.FC<{ product: Product; allProducts: Product[]; storeName: string; onSave: (p: Product) => void; onClose: () => void }> = ({
  product, allProducts, storeName, onSave, onClose,
}) => {
  const [design, setDesignState] = useState<LabelDesign>(loadLabelDesign);
  // Default number of labels = current stock of each variant.
  const [copies, setCopies] = useState<Record<string, string>>(() => Object.fromEntries(product.variants.map(v => [v.id, String(Math.max(0, v.quantity))])));
  const [previewId, setPreviewId] = useState<string>(() => (product.variants.find(v => v.barcode) ?? product.variants[0])?.id ?? '');
  const [copied, setCopied] = useState<string | null>(null);
  const [printed, setPrinted] = useState<number | null>(null);

  // Every change is remembered for next time.
  const setDesign = (d: LabelDesign) => {
    setDesignState(d);
    saveLabelDesign(d);
    setPrinted(null);
  };

  const pricing = productPricing(product);
  const hasPrice = Number.isFinite(product.retailPrice) && product.retailPrice > 0;
  const taken = useMemo(() => collectBarcodes(allProducts), [allProducts]);
  const count = (id: string) => Math.max(0, Math.min(MAX_COPIES, Math.floor(Number(copies[id]) || 0)));
  const contentFor = (variantId: string) =>
    buildLabelContent(design, { product, variant: product.variants.find(v => v.id === variantId), storeName });

  // With the barcode switched on, a variant without a code can't get a usable label.
  const printable = product.variants.filter(v => !design.showBarcode || v.barcode);
  const blockedByBarcode = product.variants.length - printable.length;
  const missingCodes = product.variants.filter(v => !v.barcode).length;
  const totalLabels = printable.reduce((a, v) => a + (isEmptyLabel(contentFor(v.id)) ? 0 : count(v.id)), 0);
  const preview = product.variants.find(v => v.id === previewId) ?? product.variants[0];
  const previewContent = buildLabelContent(design, { product, variant: preview, storeName });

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

  const setAll = (fn: (stock: number) => number) => setCopies(Object.fromEntries(product.variants.map(v => [v.id, String(fn(Math.max(0, v.quantity)))])));

  const print = () => {
    setPrinted(printLabels(printable.map(v => ({ content: contentFor(v.id), copies: count(v.id) })), `Етикетки — ${product.name}`));
  };

  return (
    <div className="space-y-6">
      {/* Designer + live preview */}
      <section className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_15rem] gap-5">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-brand-accent-dark mb-3">
            <SlidersHorizontal size={16} /> Конструктор етикетки
          </h4>
          <LabelDesigner design={design} onChange={setDesign} storeName={storeName} hasPrice={hasPrice} hasDiscount={pricing.discountAmount > 0} />
        </div>
        <div className="md:sticky md:top-0 self-start">
          <div className="text-[11px] font-semibold uppercase text-brand-text/50 mb-2">Прев'ю · 58×40 мм</div>
          {product.variants.length > 1 && (
            <select
              value={preview?.id ?? ''}
              onChange={e => setPreviewId(e.target.value)}
              aria-label="Варіант для прев'ю"
              className="w-full mb-2 px-2.5 py-1.5 text-sm bg-white border border-brand-accent/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
            >
              {product.variants.map(v => (
                <option key={v.id} value={v.id}>
                  {[v.size, v.color].filter(Boolean).join(' · ') || 'Варіант'}
                  {v.barcode ? '' : ' (без коду)'}
                </option>
              ))}
            </select>
          )}
          <BarcodeLabel content={previewContent} className="w-full" />
          {design.showBarcode && preview && !preview.barcode && (
            <p className="mt-2 text-[11px] text-amber-700">У цього варіанта немає штрихкоду — він не друкуватиметься.</p>
          )}
          <p className="mt-2 text-[11px] text-brand-text/45">Налаштування зберігаються для наступних разів.</p>
        </div>
      </section>

      {/* Variants */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-brand-accent-dark">Варіанти та кількість етикеток</h4>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" onClick={() => setAll(s => s)}>За залишком</Button>
            <Button size="sm" variant="ghost" onClick={() => setAll(() => 1)}>По 1</Button>
            <Button size="sm" variant="ghost" onClick={() => setAll(() => 0)}>Обнулити</Button>
          </div>
        </div>

        {missingCodes > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
            <span>
              Без штрихкоду: {missingCodes} з {product.variants.length}
              {design.showBarcode ? ' — вони не друкуються, поки ввімкнено штрихкод.' : '.'}
            </span>
            <Button size="sm" variant="outline" onClick={generateMissing}>
              <Wand2 size={14} className="mr-1" /> Згенерувати для всіх
            </Button>
          </div>
        )}

        {product.variants.length === 0 ? (
          <p className="text-sm text-center text-brand-text/50 py-6">У товару немає варіантів.</p>
        ) : (
          <ul className="space-y-2">
            {product.variants.map(v => {
              const canPrint = !design.showBarcode || !!v.barcode;
              return (
                <li key={v.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-brand-accent/15 bg-white">
                  <button type="button" onClick={() => setPreviewId(v.id)} className="sm:w-32 shrink-0 text-left" title="Показати в прев'ю">
                    <div className={cn('font-semibold text-sm', previewId === v.id && 'underline decoration-brand-accent-dark underline-offset-4')}>
                      {v.size || '—'}
                      {v.color && <span className="font-normal text-brand-text/60"> · {v.color}</span>}
                    </div>
                    <div className={cn('text-xs', v.quantity === 0 ? 'text-red-500' : 'text-brand-text/50')}>залишок {v.quantity} шт.</div>
                  </button>

                  <div className="flex-1 min-w-0 flex items-center gap-2">
                    {v.barcode ? (
                      <>
                        <div className="bg-[#fff] rounded border border-brand-accent/10 px-1">
                          <Barcode value={v.barcode} height={30} barWidth={1.15} fontSize={10} />
                        </div>
                        <div className="flex flex-col gap-1">
                          <button type="button" onClick={() => copy(v.barcode!)} className="inline-flex items-center gap-1 text-xs text-brand-accent-dark hover:underline">
                            {copied === v.barcode ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
                            {copied === v.barcode ? 'Скопійовано' : 'Копіювати'}
                          </button>
                          <button type="button" onClick={() => reissue(v.id)} className="inline-flex items-center gap-1 text-xs text-brand-text/60 hover:text-brand-text hover:underline">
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

                  <label className="flex items-center gap-2 text-xs text-brand-text/60 shrink-0" title={canPrint ? undefined : 'Немає штрихкоду — вимкніть штрихкод у конструкторі або згенеруйте код'}>
                    Етикеток
                    <input
                      type="number"
                      min={0}
                      max={MAX_COPIES}
                      disabled={!canPrint}
                      value={copies[v.id] ?? '0'}
                      onChange={e => {
                        setCopies(prev => ({ ...prev, [v.id]: e.target.value }));
                        setPrinted(null);
                      }}
                      className="w-20 px-2 py-1.5 text-sm text-center bg-white border border-brand-accent/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent/30 disabled:opacity-40"
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-brand-accent/10">
        <p className="text-sm text-brand-text/60" role="status">
          {!anyElementOn(design) ? (
            <span className="inline-flex items-center gap-1 text-red-600"><AlertTriangle size={14} /> Увімкніть хоча б один елемент етикетки</span>
          ) : printed !== null ? (
            `Надіслано на друк: ${printed} етикеток`
          ) : (
            <>
              До друку: <b>{totalLabels}</b> етикеток
              {blockedByBarcode > 0 && <span className="text-brand-text/45"> · {blockedByBarcode} вар. без коду пропущено</span>}
            </>
          )}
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

/** Barcodes & labels of one product: label designer, generate / reissue codes, copies, print. */
const LabelsModal: React.FC<LabelsModalProps> = ({ product, allProducts, storeName, onClose, onSave }) => (
  <Modal isOpen={!!product} onClose={onClose} title={product ? `Штрихкоди та етикетки — ${product.name}` : ''} className="max-w-4xl">
    {product && <LabelsContent key={product.id} product={product} allProducts={allProducts} storeName={storeName} onSave={onSave} onClose={onClose} />}
  </Modal>
);

export default LabelsModal;
