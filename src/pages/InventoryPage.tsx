import React, { useState, useMemo } from 'react';
import { Plus, Search, RotateCcw, FilterX, AlertTriangle, Boxes, Wallet, TrendingUp, PackageX, ScanLine } from 'lucide-react';
import type { Product } from '../types/store';
import CategoryFilterSelect from '../components/inventory/CategoryFilterSelect';
import { plural } from '../lib/birthdays';
import { useStore } from '../context/StoreContext';
import ProductTable from '../components/inventory/ProductTable';
import ProductForm from '../components/inventory/ProductForm';
import LabelsModal from '../components/barcode/LabelsModal';
import { collectBarcodes, findByBarcode } from '../lib/barcode';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { formatCurrency } from '../lib/utils';
import {
  NEEDS_SUB_FILTER,
  matchesCategoryFilter,
  needsSubcategory,
  type CategoryFilter,
  STOCK_STATUS_LABEL,
  getStockStatus,
  getTotalStock,
  productPricing,
  type InventoryPreset,
  type MarginLevel,
  type StockStatus,
} from '../lib/inventory';

type SortKey = 'newest' | 'name' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc' | 'margin_asc' | 'margin_desc';
type MarginFilter = 'all' | MarginLevel | 'problem';

const SORT_LABELS: Record<SortKey, string> = {
  newest: 'Спочатку нові',
  name: 'За назвою (А–Я)',
  price_asc: 'Ціна ↑',
  price_desc: 'Ціна ↓',
  stock_asc: 'Залишок ↑',
  stock_desc: 'Залишок ↓',
  margin_asc: 'Маржа ↑',
  margin_desc: 'Маржа ↓',
};

const selectCls =
  'px-3 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30 text-sm';

interface InventoryPageProps {
  /** Filters applied on mount (e.g. when coming from the dashboard). */
  preset?: InventoryPreset;
}

const InventoryPage: React.FC<InventoryPageProps> = ({ preset }) => {
  const { data, addProduct, updateProduct, deleteProduct, loadDemoCatalog, storageError } = useStore();
  const [search, setSearch] = useState(preset?.search ?? '');
  const [category, setCategory] = useState<CategoryFilter>(preset?.category ?? 'all');
  const [stock, setStock] = useState<StockStatus | 'all'>(preset?.stock ?? 'all');
  const [brand, setBrand] = useState('all');
  const [margin, setMargin] = useState<MarginFilter>(preset?.margin ?? 'all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [labelsProductId, setLabelsProductId] = useState<string | null>(null);

  const needsSub = useMemo(() => data.products.filter(needsSubcategory).length, [data.products]);

  const brands = useMemo(
    () => Array.from(new Set(data.products.map(p => p.brand.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'uk')),
    [data.products]
  );

  const stats = useMemo(() => {
    let units = 0;
    let costValue = 0;
    let retailValue = 0;
    let outOfStock = 0;
    let lowMargin = 0;
    for (const p of data.products) {
      const qty = getTotalStock(p.variants);
      const pr = productPricing(p);
      units += qty;
      costValue += qty * p.costPrice;
      retailValue += qty * pr.finalPrice;
      if (qty === 0) outOfStock++;
      if (pr.level !== 'ok') lowMargin++;
    }
    return { units, costValue, retailValue, outOfStock, lowMargin };
  }, [data.products]);

  // A scanned/typed full barcode narrows the table to exactly that product and highlights the variant.
  const barcodeHit = useMemo(() => findByBarcode(data.products, search), [data.products, search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.products.filter(p => {
      if (barcodeHit) return p.id === barcodeHit.product.id;
      if (q) {
        const haystack = [p.name, p.sku, p.brand, ...p.variants.flatMap(v => [v.size, v.color, v.barcode ?? ''])].join(' ').toLowerCase();
        if (!q.split(/\s+/).every(word => haystack.includes(word))) return false;
      }
      if (!matchesCategoryFilter(p, category)) return false;
      if (brand !== 'all' && p.brand.trim() !== brand) return false;
      if (stock !== 'all' && getStockStatus(p.variants) !== stock) return false;
      if (margin !== 'all') {
        const level = productPricing(p).level;
        if (margin === 'problem' ? level === 'ok' : level !== margin) return false;
      }
      return true;
    });

    const by = (fn: (p: Product) => number) => (a: Product, b: Product) => fn(a) - fn(b);
    const price = (p: Product) => productPricing(p).finalPrice;
    const qty = (p: Product) => getTotalStock(p.variants);
    const mrg = (p: Product) => productPricing(p).marginPercent;
    const sorters: Record<SortKey, (a: Product, b: Product) => number> = {
      newest: (a, b) => b.createdAt - a.createdAt,
      name: (a, b) => a.name.localeCompare(b.name, 'uk'),
      price_asc: by(price),
      price_desc: (a, b) => price(b) - price(a),
      stock_asc: by(qty),
      stock_desc: (a, b) => qty(b) - qty(a),
      margin_asc: by(mrg),
      margin_desc: (a, b) => mrg(b) - mrg(a),
    };
    return [...list].sort(sorters[sort]);
  }, [data.products, search, category, brand, stock, margin, sort, barcodeHit]);

  const hasFilters = search !== '' || category !== 'all' || stock !== 'all' || brand !== 'all' || margin !== 'all';

  const resetFilters = () => {
    setSearch('');
    setCategory('all');
    setStock('all');
    setBrand('all');
    setMargin('all');
  };

  const handleOpenForm = (product?: Product) => {
    setEditingProduct(product ?? null);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingProduct(null);
  };

  const handleSubmit = (product: Product) => {
    if (editingProduct) updateProduct(product);
    else addProduct(product);
    closeForm();
  };

  const handleDelete = (product: Product) => {
    if (window.confirm(`Видалити товар «${product.name}» (${product.sku})? Цю дію не можна скасувати.`)) {
      deleteProduct(product.id);
    }
  };

  const handleResetDemo = () => {
    const counts = `${data.products.length} товарів, ${data.customers.length} клієнтів, ${data.sales.length} чеків`;
    if (window.confirm(`Завантажити демо-дані? Поточні товари, клієнти й чеки (${counts}) буде замінено демо-набором. Магазин і ваш обліковий запис залишаться без змін.`)) {
      loadDemoCatalog();
      resetFilters();
      closeForm();
    }
  };

  const otherSkus = data.products.filter(p => p.id !== editingProduct?.id).map(p => p.sku);
  const otherBarcodes = useMemo(
    () => collectBarcodes(data.products.filter(p => p.id !== editingProduct?.id)),
    [data.products, editingProduct?.id]
  );
  // Always the live product from the store, so generated codes appear immediately in the modal.
  const labelsProduct = data.products.find(p => p.id === labelsProductId) ?? null;

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Склад та Ціни</h1>
            <p className="text-sm text-brand-text/50">Управління товарами, варіантами та ціноутворенням</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={handleResetDemo} title="Завантажити демо-товари, клієнтів і чеки (магазин і обліковий запис не змінюються)">
              <RotateCcw size={16} className="mr-2" /> Демо-дані
            </Button>
            <Button onClick={() => handleOpenForm()}>
              <Plus size={18} className="mr-2" /> Додати товар
            </Button>
          </div>
        </div>

        {storageError && (
          <div className="flex items-start gap-2 p-3 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" /> {storageError}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard icon={<Boxes size={18} />} label="Одиниць на складі" value={`${stats.units} шт.`} hint={`${data.products.length} товарів`} />
          <StatCard icon={<Wallet size={18} />} label="Вартість (закупівля)" value={formatCurrency(stats.costValue)} hint={`у продажу ${formatCurrency(stats.retailValue)}`} />
          <StatCard
            icon={<TrendingUp size={18} />}
            label="Потенційний прибуток"
            value={formatCurrency(stats.retailValue - stats.costValue)}
            hint={stats.lowMargin ? `${stats.lowMargin} з низькою маржею` : 'маржа в нормі'}
            onClick={stats.lowMargin ? () => setMargin('problem') : undefined}
          />
          <StatCard
            icon={<PackageX size={18} />}
            label="Немає в наявності"
            value={String(stats.outOfStock)}
            hint="товарів"
            onClick={stats.outOfStock ? () => setStock('out_of_stock') : undefined}
          />
        </div>

        <div className="card p-4 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/40 size-5" />
              <input
                type="search"
                placeholder="Пошук: назва, SKU, бренд, розмір, колір або штрихкод (можна сканером)…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                // A scanner sends the code + Enter: select the text so the next scan replaces it.
                onKeyDown={e => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).select()}
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
              />
            </div>
            <select value={sort} onChange={e => setSort(e.target.value as SortKey)} className={selectCls} aria-label="Сортування">
              {(Object.keys(SORT_LABELS) as SortKey[]).map(k => (
                <option key={k} value={k}>
                  {SORT_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <CategoryFilterSelect value={category} onChange={setCategory} needsCount={needsSub} className={selectCls} />
            <select value={brand} onChange={e => setBrand(e.target.value)} className={selectCls} aria-label="Бренд">
              <option value="all">Всі бренди</option>
              {brands.map(b => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select value={stock} onChange={e => setStock(e.target.value as StockStatus | 'all')} className={selectCls} aria-label="Наявність">
              <option value="all">Будь-яка наявність</option>
              {(Object.keys(STOCK_STATUS_LABEL) as StockStatus[]).map(s => (
                <option key={s} value={s}>
                  {STOCK_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <select value={margin} onChange={e => setMargin(e.target.value as MarginFilter)} className={selectCls} aria-label="Маржа">
              <option value="all">Будь-яка маржа</option>
              <option value="ok">Нормальна маржа</option>
              <option value="problem">Низька або від’ємна</option>
              <option value="low">Тільки низька</option>
              <option value="negative">Тільки від’ємна</option>
            </select>
          </div>
          {needsSub > 0 && category !== NEEDS_SUB_FILTER && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
              <span>
                {needsSub} {plural(needsSub, ['товар', 'товари', 'товарів'])} одягу ще без підкатегорії. Відкрийте кожен і оберіть підкатегорію — так звіти за видами одягу будуть точними.
              </span>
              <button type="button" onClick={() => setCategory(NEEDS_SUB_FILTER)} className="shrink-0 text-xs font-semibold underline underline-offset-2">
                Показати їх
              </button>
            </div>
          )}
          {barcodeHit && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-brand-accent/10 text-sm">
              <span className="inline-flex items-center gap-2 min-w-0">
                <ScanLine size={16} className="text-brand-accent-dark shrink-0" />
                <span className="truncate">
                  <b>{barcodeHit.product.name}</b> · {barcodeHit.variant.size || '—'}
                  {barcodeHit.variant.color && ` · ${barcodeHit.variant.color}`} · залишок {barcodeHit.variant.quantity} шт.
                </span>
              </span>
              <div className="flex gap-3 shrink-0">
                <button type="button" onClick={() => handleOpenForm(barcodeHit.product)} className="text-xs font-semibold text-brand-accent-dark hover:underline">Редагувати</button>
                <button type="button" onClick={() => setLabelsProductId(barcodeHit.product.id)} className="text-xs font-semibold text-brand-accent-dark hover:underline">Етикетки</button>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between">
            <p className="text-sm text-brand-text/50">
              Знайдено: {filteredProducts.length} з {data.products.length} товарів
            </p>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 text-sm text-brand-accent-dark hover:underline">
                <FilterX size={14} /> Скинути фільтри
              </button>
            )}
          </div>
        </div>

        <div className="card">
          <ProductTable
            products={filteredProducts}
            onEdit={handleOpenForm}
            onDelete={handleDelete}
            onLabels={p => setLabelsProductId(p.id)}
            highlightBarcode={barcodeHit?.variant.barcode}
          />
        </div>
      </div>

      <LabelsModal
        product={labelsProduct}
        allProducts={data.products}
        storeName={data.store?.name ?? ''}
        onClose={() => setLabelsProductId(null)}
        onSave={updateProduct}
      />

      <Modal isOpen={isFormOpen} onClose={closeForm} title={editingProduct ? 'Редагувати товар' : 'Новий товар'} className="max-w-3xl">
        <ProductForm
          key={editingProduct?.id ?? 'new'}
          initialData={editingProduct ?? undefined}
          existingSkus={otherSkus}
          otherBarcodes={otherBarcodes}
          onSubmit={handleSubmit}
          onCancel={closeForm}
        />
      </Modal>
    </div>
  );
};

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string; hint?: string; onClick?: () => void }> = ({
  icon,
  label,
  value,
  hint,
  onClick,
}) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`card p-4 text-left ${onClick ? 'hover:border-brand-accent/50 transition-colors cursor-pointer' : ''}`}
    >
      <div className="flex items-center gap-2 text-brand-accent-dark text-xs font-semibold uppercase">
        {icon} {label}
      </div>
      <div className="mt-1 text-lg font-bold text-brand-text truncate">{value}</div>
      {hint && <div className="text-xs text-brand-text/50">{hint}</div>}
    </Tag>
  );
};

export default InventoryPage;
