import React from 'react';
import Modal from '../ui/Modal';
import { formatCurrency } from '../../lib/utils';

/** The shop's payment QR, large, for the buyer to scan. White background in both themes so any phone reads it. */
const QrModal: React.FC<{ open: boolean; onClose: () => void; image?: string; amount: number; storeName: string }> = ({ open, onClose, image, amount, storeName }) => (
  <Modal isOpen={open} onClose={onClose} title="Оплата за QR-кодом" className="max-w-md">
    <div className="flex flex-col items-center text-center gap-4">
      {image ? (
        <div className="rounded-2xl bg-paper p-4 shadow-sm border border-brand-accent/20">
          <img src={image} alt={`QR-код для оплати в ${storeName}`} className="w-72 max-w-full aspect-square object-contain" />
        </div>
      ) : (
        <p className="text-sm text-brand-text/60">QR-код ще не завантажено. Додайте його в Налаштуваннях → «Оплата й чеки».</p>
      )}
      <div>
        <div className="text-sm text-brand-text/60">До сплати</div>
        <div className="text-3xl font-extrabold tabular-nums tracking-[-0.03em]">{formatCurrency(amount)}</div>
        <div className="text-xs text-brand-text/50 mt-1">{storeName}</div>
      </div>
      <p className="text-xs text-brand-text/55">Відскануйте камерою телефону або в застосунку банку. Проведіть продаж, коли переказ надійде.</p>
    </div>
  </Modal>
);

export default QrModal;
