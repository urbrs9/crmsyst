import React, { useRef, useState } from 'react';
import { CreditCard, QrCode, Trash2, Upload } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import Button from '../ui/Button';
import { Section } from './Section';
import { Segmented } from '../dashboard/widgets';
import { RECEIPT_FORMAT_LABEL, type ReceiptFormat } from '../../lib/receipt';

const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 800;

/** Reads an image and stores it as a PNG no bigger than 800 px — sharp enough to scan, small for the database. */
function readQrImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Оберіть зображення (PNG, JPG або WebP)'));
    if (file.size > MAX_INPUT_BYTES) return reject(new Error('Файл завеликий — до 5 МБ'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не вдалося прочитати файл'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Файл не схожий на зображення'));
      img.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Не вдалося обробити зображення'));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        // QR modules are hard edges: no smoothing when downscaling.
        ctx.imageSmoothingEnabled = scale === 1 ? false : true;
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Payment settings: the QR code shown to buyers for «Переказ за QR-кодом». */
const PaymentSection: React.FC = () => {
  const { data, updateStore } = useStore();
  const qr = data.store?.paymentQr;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      updateStore({ paymentQr: await readQrImage(file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не вдалося завантажити зображення');
    }
    if (input.current) input.current.value = '';
  };

  return (
    <Section
      icon={<CreditCard size={18} className="text-brand-accent-dark" />}
      title="Оплата й чеки"
      description="QR-код для «Переказу за QR-кодом» і папір для товарного чека."
    >
      <div className="flex flex-col sm:flex-row gap-5 items-start">
        <div className="size-40 shrink-0 rounded-2xl border border-dashed border-brand-accent/45 bg-paper flex items-center justify-center overflow-hidden">
          {qr ? <img src={qr} alt="QR-код магазину для оплати" className="size-full object-contain p-2" /> : <QrCode size={40} className="text-brand-accent" aria-hidden />}
        </div>
        <div className="space-y-3 text-sm">
          <p className="text-brand-text/65">
            Завантажте зображення QR-коду з банківського застосунку (наприклад, «QR для оплати» або реквізити рахунку). Він зберігається разом з даними магазину і входить у бекап.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => input.current?.click()}>
              <Upload size={16} className="mr-2" /> {qr ? 'Замінити QR-код' : 'Завантажити QR-код'}
            </Button>
            {qr && (
              <Button type="button" variant="secondary" onClick={() => window.confirm('Прибрати QR-код магазину?') && updateStore({ paymentQr: undefined })}>
                <Trash2 size={16} className="mr-2" /> Прибрати
              </Button>
            )}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => onFile(e.target.files?.[0])} aria-label="Файл QR-коду" />
          {error && <p role="alert" className="text-red-600 text-xs font-medium">{error}</p>}
        </div>
      </div>

      <div className="mt-6 pt-5 border-t border-brand-accent/15 space-y-2 text-sm">
        <span className="block text-[13px] font-semibold text-brand-text/75 ml-1">Формат товарного чека</span>
        <Segmented<ReceiptFormat>
          label="Формат товарного чека"
          value={data.store?.receiptFormat ?? 'a4'}
          onChange={v => updateStore({ receiptFormat: v === '80mm' ? '80mm' : undefined })}
          options={(Object.keys(RECEIPT_FORMAT_LABEL) as ReceiptFormat[]).map(k => ({ value: k, label: RECEIPT_FORMAT_LABEL[k] }))}
        />
        <p className="text-xs text-brand-text/50 ml-1">A4 — для звичайного принтера, 80 мм — для чекового. Чек не є фіскальним документом.</p>
      </div>
    </Section>
  );
};

export default PaymentSection;
