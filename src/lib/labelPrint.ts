import JsBarcode from 'jsbarcode';
import { detectFormat } from './barcode';

export interface LabelData {
  name: string;
  size: string;
  color: string;
  /** Already formatted price, e.g. "1 080,00 ₴". */
  price: string;
  /** Formatted old price when a discount is active. */
  oldPrice?: string;
  barcode: string;
  copies: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** SVG markup for a barcode, rendered off-screen. */
function barcodeSvg(code: string): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, code, { format: detectFormat(code), height: 38, width: 1.5, fontSize: 12, margin: 0, textMargin: 1, background: '#ffffff' });
  return svg.outerHTML;
}

/** 58×40 mm labels — the most common thermal label size; also tiles neatly on A4. */
const PRINT_CSS = `
  @page { margin: 6mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { display: flex; flex-wrap: wrap; gap: 2mm; }
  .label { width: 58mm; height: 40mm; border: 0.2mm dashed #bbb; padding: 2mm 2.5mm; display: flex; flex-direction: column; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
  .name { font-size: 9pt; font-weight: 700; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
  .meta { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; margin-top: 0.8mm; }
  .variant { font-size: 8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .price { font-size: 11pt; font-weight: 800; white-space: nowrap; }
  .old { font-size: 7pt; text-decoration: line-through; color: #555; margin-right: 1mm; font-weight: 400; }
  .code { flex: 1; display: flex; align-items: flex-end; justify-content: center; min-height: 0; }
  .code svg { max-width: 100%; max-height: 20mm; height: auto; }
  @media print { .label { border-color: transparent; } }
`;

/**
 * Prints labels from an isolated, invisible iframe: only the labels reach the printer
 * (no sidebar or app UI), and no pop-up window is needed. Returns the number of labels sent.
 */
export function printLabels(labels: LabelData[], title = 'Етикетки'): number {
  const items: string[] = [];
  for (const l of labels) {
    if (!l.barcode || l.copies <= 0) continue;
    let svg: string;
    try {
      svg = barcodeSvg(l.barcode);
    } catch {
      continue; // unrenderable code — skip instead of breaking the whole print job
    }
    const variant = [l.size, l.color].filter(Boolean).join(' · ');
    const html = `<div class="label"><div class="name">${esc(l.name)}</div><div class="meta"><span class="variant">${esc(variant)}</span><span class="price">${
      l.oldPrice ? `<span class="old">${esc(l.oldPrice)}</span>` : ''
    }${esc(l.price)}</span></div><div class="code">${svg}</div></div>`;
    for (let i = 0; i < Math.min(l.copies, 500); i++) items.push(html);
  }
  if (items.length === 0) return 0;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body><div class="sheet">${items.join('')}</div></body></html>`);
  doc.close();

  const win = iframe.contentWindow!;
  const cleanup = () => window.setTimeout(() => iframe.remove(), 500);
  win.addEventListener('afterprint', cleanup, { once: true });
  // Give the browser a tick to lay out the SVGs before opening the print dialog.
  window.setTimeout(() => {
    win.focus();
    win.print();
    // Fallback for browsers that don't fire afterprint on iframes.
    window.setTimeout(() => iframe.isConnected && iframe.remove(), 60_000);
  }, 50);
  return items.length;
}
