import React from 'react';
import Barcode from './Barcode';
import { cn } from '../../lib/utils';

interface BarcodeLabelProps {
  barcode: string;
  name: string;
  size: string;
  color: string;
  price: string;
  oldPrice?: string;
  className?: string;
}

/** On-screen preview of a price label — same content as the printed one (see lib/labelPrint.ts). */
const BarcodeLabel: React.FC<BarcodeLabelProps> = ({ barcode, name, size, color, price, oldPrice, className }) => (
  <div className={cn('w-[13.5rem] shrink-0 rounded-lg border border-brand-accent/25 bg-white p-2 text-black', className)}>
    <div className="text-[11px] font-bold leading-tight line-clamp-2 min-h-[1.3em]">{name || 'Назва товару'}</div>
    <div className="mt-0.5 flex items-baseline justify-between gap-2">
      <span className="text-[10px] truncate">{[size, color].filter(Boolean).join(' · ') || '—'}</span>
      <span className="text-xs font-extrabold whitespace-nowrap">
        {oldPrice && <span className="mr-1 text-[9px] font-normal line-through text-black/50">{oldPrice}</span>}
        {price}
      </span>
    </div>
    <div className="mt-1 flex justify-center">
      <Barcode value={barcode} height={34} barWidth={1.25} fontSize={11} />
    </div>
  </div>
);

export default BarcodeLabel;
