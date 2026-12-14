import React from 'react';
import Barcode from './Barcode';
import { cn } from '../../lib/utils';
import { isEmptyLabel, type LabelContent } from '../../lib/labelDesign';

interface BarcodeLabelProps {
  content: LabelContent;
  className?: string;
}

/** On-screen preview of a price label — renders exactly what lib/labelPrint.ts prints. */
const BarcodeLabel: React.FC<BarcodeLabelProps> = ({ content: c, className }) => (
  <div className={cn('w-[13.5rem] min-h-[9rem] shrink-0 rounded-lg border border-brand-accent/25 bg-[#fff] p-2 text-[#000] flex flex-col', className)}>
    {isEmptyLabel(c) ? (
      <div className="m-auto text-[11px] text-[#000]/40 text-center px-2">Порожня етикетка — увімкніть хоча б один елемент</div>
    ) : (
      <>
        {c.storeName && <div className="text-[9px] uppercase tracking-wider text-[#000]/60 truncate">{c.storeName}</div>}
        {c.productName && <div className="text-[11px] font-bold leading-tight line-clamp-2">{c.productName}</div>}
        {(c.details || c.price) && (
          <div className={cn('mt-0.5 flex items-baseline gap-2', c.details ? 'justify-between' : 'justify-end')}>
            {c.details && <span className="text-[10px] truncate">{c.details}</span>}
            {c.price && (
              <span className={cn('font-extrabold whitespace-nowrap', c.barcode ? 'text-xs' : 'text-base')}>
                {c.oldPrice && <span className="mr-1 text-[9px] font-normal line-through text-[#000]/50">{c.oldPrice}</span>}
                {c.price}
              </span>
            )}
          </div>
        )}
        {c.barcode && (
          <div className="mt-auto pt-1 flex justify-center">
            <Barcode value={c.barcode} height={34} barWidth={1.25} fontSize={11} displayValue={c.barcodeDigits} />
          </div>
        )}
      </>
    )}
  </div>
);

export default BarcodeLabel;
