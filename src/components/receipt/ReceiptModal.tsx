import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Printer } from 'lucide-react';
import type { Sale } from '../../types/store';
import { useStore } from '../../context/StoreContext';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import ReceiptDocument from './ReceiptDocument';
import { buildReceipt, RECEIPT_FORMAT_LABEL, type ReceiptKind } from '../../lib/receipt';

/**
 * Preview + «Друкувати» / «Зберегти PDF». Printing copies the document into a body-level print root;
 * @media print hides the whole app, so only the receipt reaches the paper. «Зберегти PDF» opens the same
 * system dialog with a hint to choose the PDF printer, and names the file after the receipt.
 */
const ReceiptModal: React.FC<{ sale: Sale | null; kind: ReceiptKind; onClose: () => void }> = ({ sale, kind, onClose }) => {
  const { data } = useStore();
  const format = data.store?.receiptFormat ?? 'a4';
  const [printing, setPrinting] = useState<null | 'print' | 'pdf'>(null);
  const doc = useMemo(() => (sale ? buildReceipt(data, sale, kind) : null), [data, sale, kind]);

  useEffect(() => {
    if (!printing || !doc) return;
    const prevTitle = document.title;
    // The PDF printer suggests the page title as the file name.
    document.title = `${doc.title} ${doc.orderNumber.replace('#', '№')}`;
    const page = document.createElement('style');
    page.textContent = format === '80mm' ? '@page { size: 80mm auto; margin: 3mm; }' : '@page { size: A4; margin: 14mm; }';
    document.head.appendChild(page);
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    // Let the print root render before the dialog opens.
    const t = window.setTimeout(() => window.print(), 60);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('afterprint', done);
      page.remove();
      document.title = prevTitle;
    };
  }, [printing, doc, format]);

  return (
    <Modal isOpen={!!sale} onClose={onClose} title={doc ? `${doc.title} · ${doc.orderNumber}` : ''} className={format === '80mm' ? 'max-w-md' : 'max-w-3xl'}>
      {doc && (
        <div className="space-y-4">
          <div className="rounded-xl border border-brand-accent/25 bg-brand-accent/8 p-3 sm:p-5 overflow-x-auto">
            <div className={format === '80mm' ? 'mx-auto w-[80mm] p-[3mm] bg-paper shadow-sm' : 'mx-auto max-w-[190mm] p-6 bg-paper shadow-sm'}>
              <ReceiptDocument doc={doc} format={format} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setPrinting('print')}>
              <Printer size={16} className="mr-2" /> Друкувати
            </Button>
            <Button variant="secondary" onClick={() => setPrinting('pdf')}>
              <FileDown size={16} className="mr-2" /> Зберегти PDF
            </Button>
            <span className="text-xs text-brand-text/55">Формат: {RECEIPT_FORMAT_LABEL[format]} — змінюється в Налаштуваннях → «Оплата й чеки».</span>
          </div>
          <p className="text-xs text-brand-text/55">
            «Зберегти PDF»: у вікні друку оберіть принтер «Зберегти як PDF» або «Microsoft Print to PDF» і натисніть «Зберегти».
          </p>
        </div>
      )}
      {printing && doc &&
        createPortal(
          <div className="print-root">
            <ReceiptDocument doc={doc} format={format} />
          </div>,
          document.body
        )}
    </Modal>
  );
};

export default ReceiptModal;
