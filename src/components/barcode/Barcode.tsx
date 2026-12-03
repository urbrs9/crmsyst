import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { detectFormat } from '../../lib/barcode';
import { cn } from '../../lib/utils';

interface BarcodeProps {
  value: string;
  /** Bar height in px. */
  height?: number;
  /** Width of the narrowest bar in px. */
  barWidth?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

/** Code 128 (the fallback symbology) encodes printable ASCII only. */
const renderable = (v: string) => /^[\x20-\x7E]+$/.test(v);

/** Renders a barcode as SVG (EAN-13 / EAN-8 / UPC-A are detected, anything else is Code 128). */
const Barcode: React.FC<BarcodeProps> = ({ value, height = 40, barWidth = 1.4, fontSize = 12, displayValue = true, className }) => {
  const ref = useRef<SVGSVGElement>(null);
  const ok = Boolean(value) && renderable(value);

  useEffect(() => {
    if (!ref.current || !ok) return;
    try {
      JsBarcode(ref.current, value, {
        format: detectFormat(value),
        height,
        width: barWidth,
        fontSize,
        displayValue,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
        textMargin: 1,
      });
    } catch {
      ref.current.innerHTML = ''; // leave an empty graphic rather than crash the page
    }
  }, [value, ok, height, barWidth, fontSize, displayValue]);

  if (!value) return null;
  if (!ok) {
    return <div className={cn('text-[11px] text-red-500 px-2 py-1 border border-dashed border-red-300 rounded', className)}>Код не можна відобразити</div>;
  }
  return <svg ref={ref} role="img" aria-label={`Штрихкод ${value}`} className={cn('max-w-full h-auto', className)} />;
};

export default Barcode;
