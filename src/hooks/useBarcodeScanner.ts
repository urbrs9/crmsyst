import { useEffect, useRef } from 'react';

/**
 * Catches a USB/Bluetooth barcode scanner anywhere on the page, no click or focus needed.
 *
 * A scanner "types" the code much faster than a person (a few ms per character) and usually ends with Enter
 * or Tab. Keys arriving faster than SCAN_GAP_MS are collected; when the burst ends with Enter/Tab (or just
 * stops after at least MIN_SILENT_LENGTH characters, for scanners set up without a suffix) it counts as a scan.
 * If the burst landed in a text field (e.g. the customer search), that field gets its previous text back,
 * so a scan never leaves stray digits behind.
 */
const SCAN_GAP_MS = 45;
const MIN_LENGTH = 4;
const MIN_SILENT_LENGTH = 8;
const SILENCE_MS = 90;

type Field = HTMLInputElement | HTMLTextAreaElement;

const isField = (el: EventTarget | null): el is Field =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(el.type));

/** Sets a React-controlled field's value so React's onChange sees it. */
function restoreField(el: Field, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

interface Options {
  enabled?: boolean;
  /** Fields that handle a scan themselves (the product search) — bursts typed there are left alone. */
  ignore?: (el: Element | null) => boolean;
}

export function useBarcodeScanner(onScan: (code: string) => void, { enabled = true, ignore }: Options = {}) {
  const handler = useRef(onScan);
  const skip = useRef(ignore);
  useEffect(() => {
    handler.current = onScan;
    skip.current = ignore;
  });

  useEffect(() => {
    if (!enabled) return;
    let buffer = '';
    let last = 0;
    let target: Field | null = null;
    let before = '';
    let silence: number | undefined;

    const reset = () => {
      buffer = '';
      target = null;
      window.clearTimeout(silence);
    };

    const finish = () => {
      const code = buffer;
      const field = target;
      const prev = before;
      reset();
      if (field && field.value !== prev) restoreField(field, prev);
      handler.current(code);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return reset();
      // A modal dialog is open (payment, customer form, …): leave its fields alone.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return reset();
      const now = performance.now();
      const fast = now - last < SCAN_GAP_MS;
      last = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= MIN_LENGTH && fast && !skip.current?.(target ?? (e.target as Element | null))) {
          e.preventDefault();
          e.stopPropagation();
          finish();
        } else reset();
        return;
      }
      if (e.key.length !== 1) return reset();

      if (!fast || !buffer) {
        // Possible start of a scan: remember where it is typed and what the field held before.
        reset();
        target = isField(e.target) ? e.target : null;
        before = target?.value ?? '';
      }
      buffer += e.key;
      window.clearTimeout(silence);
      silence = window.setTimeout(() => {
        // Scanner without an Enter/Tab suffix: a long, fast burst followed by silence.
        if (buffer.length >= MIN_SILENT_LENGTH && !skip.current?.(target)) finish();
        else reset();
      }, SILENCE_MS);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.clearTimeout(silence);
    };
  }, [enabled]);
}
