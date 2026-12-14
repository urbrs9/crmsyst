import JsBarcode from 'jsbarcode';
import { detectFormat } from './barcode';
import { isEmptyLabel, type LabelContent } from './labelDesign';

export interface PrintItem {
  content: LabelContent;
  copies: number;
}

/** Hard cap per variant, so a typo like 5000 doesn't freeze the browser. */
export const MAX_COPIES = 500;

const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** SVG markup for a barcode, rendered off-screen. */
function barcodeSvg(code: string, digits: boolean): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, code, { format: detectFormat(code), height: 38, width: 1.5, fontSize: 12, margin: 0, textMargin: 1, background: '#ffffff', displayValue: digits });
  return svg.outerHTML;
}

/** 58×40 mm labels — the most common thermal label size; also tiles neatly on A4. */
const PRINT_CSS = `
  @page { margin: 6mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { display: flex; flex-wrap: wrap; gap: 2mm; }
  .label { width: 58mm; height: 40mm; border: 0.2mm dashed #bbb; padding: 2mm 2.5mm; display: flex; flex-direction: column; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
  .label.textonly { justify-content: center; }
  .store { font-size: 6.5pt; letter-spacing: 0.08em; text-transform: uppercase; color: #444; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .name { font-size: 9pt; font-weight: 700; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
  .textonly .name { font-size: 11pt; max-height: 3.5em; }
  .meta { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; margin-top: 0.8mm; }
  .meta.priceonly { justify-content: flex-end; }
  .details { font-size: 8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .price { font-size: 11pt; font-weight: 800; white-space: nowrap; }
  .textonly .price { font-size: 16pt; }
  .old { font-size: 7pt; text-decoration: line-through; color: #555; margin-right: 1mm; font-weight: 400; }
  .code { flex: 1; display: flex; align-items: flex-end; justify-content: center; min-height: 0; padding-top: 0.5mm; }
  .code svg { max-width: 100%; max-height: 22mm; height: auto; }
  @media print { .label { border-color: transparent; } }
`;

/** HTML of one label; only the parts present in `content` are emitted (no empty placeholders). */
export function labelHtml(c: LabelContent): string | null {
  if (isEmptyLabel(c)) return null;
  let code = '';
  if (c.barcode) {
    try {
      code = `<div class="code">${barcodeSvg(c.barcode, c.barcodeDigits)}</div>`;
    } catch {
      code = ''; // unrenderable code: print the text parts only
    }
  }
  const parts: string[] = [];
  if (c.storeName) parts.push(`<div class="store">${esc(c.storeName)}</div>`);
  if (c.productName) parts.push(`<div class="name">${esc(c.productName)}</div>`);
  if (c.details || c.price) {
    const price = c.price ? `<span class="price">${c.oldPrice ? `<span class="old">${esc(c.oldPrice)}</span>` : ''}${esc(c.price)}</span>` : '';
    parts.push(`<div class="meta${c.details ? '' : ' priceonly'}">${c.details ? `<span class="details">${esc(c.details)}</span>` : ''}${price}</div>`);
  }
  return `<div class="label${code ? '' : ' textonly'}">${parts.join('')}${code}</div>`;
}

/**
 * Prints labels from an isolated, invisible iframe: only the labels reach the printer
 * (no sidebar or app UI), and no pop-up window is needed. Returns the number of labels sent.
 */
export function printLabels(items: PrintItem[], title = 'Етикетки'): number {
  const out: string[] = [];
  for (const { content, copies } of items) {
    const n = Math.min(MAX_COPIES, Math.max(0, Math.floor(Number(copies) || 0)));
    if (n === 0) continue;
    const html = labelHtml(content);
    if (!html) continue;
    for (let i = 0; i < n; i++) out.push(html);
  }
  if (out.length === 0) return 0;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body><div class="sheet">${out.join('')}</div></body></html>`);
  doc.close();

  const win = iframe.contentWindow!;
  win.addEventListener('afterprint', () => window.setTimeout(() => iframe.remove(), 500), { once: true });
  // Give the browser a tick to lay out the SVGs before opening the print dialog.
  window.setTimeout(() => {
    win.focus();
    win.print();
    // Fallback for browsers that don't fire afterprint on iframes.
    window.setTimeout(() => iframe.isConnected && iframe.remove(), 60_000);
  }, 50);
  return out.length;
}
