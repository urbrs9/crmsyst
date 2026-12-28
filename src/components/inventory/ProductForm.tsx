import React, { useState } from 'react';
import type { Product, ProductVariant, Category } from '../../types/store';
import { generateId } from '../../lib/utils';
import { CATEGORIES, SUBCATEGORIES, clampDiscount, createVariant, hasSubcategories, parsePrice, validSubcategory, variantKey } from '../../lib/inventory';
import { useStore } from '../../context/StoreContext';
import { normalizeBarcode, variantBarcodeErrors } from '../../lib/barcode';
import Button from '../ui/Button';
import Input from '../ui/Input';
import PhotoUploader from './PhotoUploader';
import VariantEditor from './VariantEditor';
import PricingSection, { type PriceDraft } from './PricingSection';

interface ProductFormProps {
  initialData?: Product;
  /** SKUs of other products, used to prevent duplicates. */
  existingSkus: string[];
  /** Barcodes of all *other* products, used to keep codes unique across the stock. */
  otherBarcodes: Set<string>;
  onSubmit: (product: Product) => void;
  onCancel: () => void;
}

type Errors = Partial<Record<'name' | 'sku' | 'variants' | 'subcategory' | keyof PriceDraft, string>>;

const toDraft = (n: number | undefined) => (n ? String(n) : '');

const ProductForm: React.FC<ProductFormProps> = ({ initialData, existingSkus, otherBarcodes, onSubmit, onCancel }) => {
  const storeName = useStore().data.store?.name ?? '';
  const [name, setName] = useState(initialData?.name ?? '');
  const [sku, setSku] = useState(initialData?.sku ?? '');
  const [brand, setBrand] = useState(initialData?.brand ?? '');
  const [category, setCategory] = useState<Category>(initialData?.category ?? 'Одяг');
  const [subcategory, setSubcategory] = useState(initialData ? validSubcategory(initialData) ?? '' : '');
  const [photos, setPhotos] = useState<string[]>(initialData?.photos ?? []);
  const [variants, setVariants] = useState<ProductVariant[]>(
    initialData?.variants.map(v => ({ ...v })) ?? [createVariant()]
  );
  const [prices, setPrices] = useState<PriceDraft>({
    costPrice: toDraft(initialData?.costPrice),
    retailPrice: toDraft(initialData?.retailPrice),
    discountPercent: toDraft(initialData?.discountPercent),
  });
  const [errors, setErrors] = useState<Errors>({});

  const validate = (): Errors => {
    const e: Errors = {};
    if (!name.trim()) e.name = 'Вкажіть назву товару';
    const skuNorm = sku.trim().toLowerCase();
    if (!skuNorm) e.sku = 'Вкажіть артикул';
    else if (existingSkus.some(s => s.trim().toLowerCase() === skuNorm)) e.sku = 'Товар з таким артикулом уже існує';

    const cost = parsePrice(prices.costPrice);
    const retail = parsePrice(prices.retailPrice);
    const discount = parsePrice(prices.discountPercent);
    if (hasSubcategories(category) && !SUBCATEGORIES[category].includes(subcategory)) e.subcategory = 'Оберіть підкатегорію';
    if (cost < 0) e.costPrice = 'Ціна не може бути від’ємною';
    if (retail <= 0) e.retailPrice = 'Вкажіть роздрібну ціну';
    if (discount < 0 || discount > 100) e.discountPercent = 'Від 0 до 100%';

    const filled = keptVariants();
    if (filled.some(v => !v.size.trim())) e.variants = 'У кожного варіанта має бути розмір';
    else if (new Set(filled.map(variantKey)).size !== filled.length) e.variants = 'Є дублікати комбінацій розмір + колір';
    else if (variantBarcodeErrors(filled, otherBarcodes).size > 0) e.variants = 'Виправте помилки у штрихкодах';
    return e;
  };

  /** Rows the user actually filled (an empty placeholder row is dropped on save). */
  const keptVariants = () => variants.filter(v => v.size.trim() || v.color.trim() || v.quantity > 0 || normalizeBarcode(v.barcode ?? ''));

  const handleSubmit = (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;

    onSubmit({
      id: initialData?.id ?? generateId(),
      createdAt: initialData?.createdAt ?? Date.now(),
      name: name.trim(),
      sku: sku.trim(),
      brand: brand.trim(),
      category,
      ...(hasSubcategories(category) && subcategory ? { subcategory } : {}),
      photos,
      costPrice: Math.max(0, parsePrice(prices.costPrice)),
      retailPrice: Math.max(0, parsePrice(prices.retailPrice)),
      discountPercent: clampDiscount(parsePrice(prices.discountPercent)),
      // Drop completely empty placeholder rows; trim the rest.
      variants: keptVariants().map(v => {
        const barcode = normalizeBarcode(v.barcode ?? '');
        const { barcode: _old, ...rest } = v;
        void _old;
        return { ...rest, size: v.size.trim(), color: v.color.trim(), quantity: Math.max(0, Math.floor(v.quantity)), ...(barcode ? { barcode } : {}) };
      }),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8" noValidate>
      <PhotoUploader photos={photos} onChange={setPhotos} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Input label="Назва товару" value={name} onChange={e => setName(e.target.value)} error={errors.name} />
        <Input label="Артикул (SKU)" value={sku} onChange={e => setSku(e.target.value)} error={errors.sku} />
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-brand-text/80 ml-1">Категорія</label>
          <select
            className="w-full px-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
            value={category}
            onChange={e => {
              const next = e.target.value as Category;
              setCategory(next);
              if (!SUBCATEGORIES[next].includes(subcategory)) setSubcategory('');
            }}
          >
            {CATEGORIES.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        {hasSubcategories(category) && (
          <div className="space-y-1.5">
            <label htmlFor="pf-subcategory" className="text-sm font-medium text-brand-text/80 ml-1">Підкатегорія *</label>
            <select
              id="pf-subcategory"
              className={`w-full px-4 py-2.5 bg-white border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30 ${errors.subcategory ? 'border-red-400' : 'border-brand-accent/20'}`}
              value={subcategory}
              aria-invalid={errors.subcategory ? true : undefined}
              aria-describedby={errors.subcategory ? 'pf-subcategory-error' : undefined}
              onChange={e => {
                setSubcategory(e.target.value);
                setErrors(er => ({ ...er, subcategory: undefined }));
              }}
            >
              <option value="">Оберіть…</option>
              {SUBCATEGORIES[category].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {errors.subcategory && <p id="pf-subcategory-error" className="text-xs font-medium text-red-600 ml-1">{errors.subcategory}</p>}
          </div>
        )}
        <Input label="Бренд" value={brand} onChange={e => setBrand(e.target.value)} />
      </div>

      <PricingSection value={prices} onChange={setPrices} errors={errors} />

      <VariantEditor
        variants={variants}
        category={category}
        onChange={setVariants}
        error={errors.variants}
        takenBarcodes={otherBarcodes}
        labelProduct={{
          name: name.trim(),
          sku: sku.trim(),
          retailPrice: parsePrice(prices.retailPrice),
          discountPercent: clampDiscount(parsePrice(prices.discountPercent)),
          costPrice: parsePrice(prices.costPrice),
        }}
        storeName={storeName}
      />

      <div className="flex gap-4 pt-4 border-t border-brand-accent/10">
        <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
          Скасувати
        </Button>
        <Button type="submit" variant="primary" className="flex-1">
          Зберегти
        </Button>
      </div>
      {Object.keys(errors).length > 0 && <p className="text-xs text-red-500 text-center -mt-4">Виправте помилки у формі</p>}
    </form>
  );
};

export default ProductForm;
