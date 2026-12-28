import React from 'react';
import { CATEGORIES, NEEDS_SUB_FILTER, SUBCATEGORIES, type CategoryFilter } from '../../lib/inventory';
import { cn } from '../../lib/utils';

/** Category + subcategory filter in one select. `needsCount` > 0 adds «Потребує підкатегорії». */
const CategoryFilterSelect: React.FC<{ value: CategoryFilter; onChange: (v: CategoryFilter) => void; needsCount?: number; className?: string }> = ({
  value, onChange, needsCount = 0, className,
}) => (
  <select value={value} onChange={e => onChange(e.target.value)} aria-label="Категорія та підкатегорія" className={cn('px-3 py-2.5 bg-white border border-brand-accent/20 rounded-xl text-sm', className)}>
    <option value="all">Усі категорії</option>
    {CATEGORIES.map(c =>
      SUBCATEGORIES[c].length ? (
        <optgroup key={c} label={c}>
          <option value={`cat:${c}`}>{c}: усе</option>
          {SUBCATEGORIES[c].map(s => (
            <option key={s} value={`sub:${c}/${s}`}>{s}</option>
          ))}
        </optgroup>
      ) : (
        <option key={c} value={`cat:${c}`}>{c}</option>
      )
    )}
    {(needsCount > 0 || value === NEEDS_SUB_FILTER) && <option value={NEEDS_SUB_FILTER}>Потребує підкатегорії ({needsCount})</option>}
  </select>
);

export default CategoryFilterSelect;
