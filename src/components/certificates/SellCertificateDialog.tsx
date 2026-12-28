import React, { useState } from 'react';
import { CheckCircle2, Ticket } from 'lucide-react';
import type { GiftCertificate } from '../../types/store';
import { useStore } from '../../context/StoreContext';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { Segmented } from '../dashboard/widgets';
import CustomerCombobox from '../customers/CustomerCombobox';
import PaymentPicker from '../sales/PaymentPicker';
import QrModal from '../sales/QrModal';
import { CERT_NOMINALS, certLabel, certNumberError } from '../../lib/certificates';
import { defaultParts, draftPayments, remainingCents, type DraftPart, type PaymentMode } from '../../lib/cart';
import { formatCurrency } from '../../lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Buyer preselected from the current sale, if any. */
  customerId?: string;
  onSold?: (c: GiftCertificate) => void;
}

/** «Продати сертифікат»: face value + number from the paper form, paid by any money method. */
const SellCertificateDialog: React.FC<Props> = ({ open, onClose, customerId = '', onSold }) => {
  const { data, sellCertificate } = useStore();
  const [nominal, setNominal] = useState<number>(1000);
  const [number, setNumber] = useState('');
  const [touched, setTouched] = useState(false);
  const [buyer, setBuyer] = useState(customerId);
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [parts, setParts] = useState<DraftPart[]>(defaultParts);
  const [error, setError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  const numberError = number ? certNumberError(data.certificates, number) : touched ? 'Вкажіть номер із бланка' : null;
  const splitOk = mode !== 'combined' || remainingCents(parts, nominal) === 0;

  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    const r = sellCertificate({ number, nominal, payments: draftPayments({ payment: mode, parts }, nominal), customerId: buyer || undefined });
    if (!r.ok) return setError(r.error);
    onSold?.(r.certificate);
    onClose();
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="Продати сертифікат" className="max-w-lg">
      <form onSubmit={submit} noValidate className="space-y-4 text-sm">
        <p className="text-brand-text/65">
          Гроші за сертифікат — це передоплата: у виручку вони потраплять, коли покупець розрахується сертифікатом за товар.
        </p>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-semibold text-brand-text/75 ml-1">Номінал</span>
          <Segmented<number> label="Номінал" value={nominal} onChange={setNominal} options={CERT_NOMINALS.map(n => ({ value: n, label: formatCurrency(n) }))} />
        </div>
        <Input
          label="Номер сертифіката *"
          placeholder="0001"
          inputMode="numeric"
          maxLength={5}
          value={number}
          onChange={e => {
            setNumber(e.target.value.replace(/[^\d]/g, '').slice(0, 4));
            setError(null);
          }}
          onBlur={() => setTouched(true)}
          error={numberError ?? undefined}
          autoFocus
        />
        {!numberError && number && <p className="-mt-2 ml-1 text-xs text-green-700">Номер вільний: {certLabel({ number: number.padStart(4, '0') })}</p>}
        <CustomerCombobox customers={data.customers} value={buyer} onChange={setBuyer} label="Покупець (необов’язково)" />
        <PaymentPicker mode={mode} parts={parts} total={nominal} onMode={setMode} onParts={setParts} qrImage={data.store?.paymentQr} onShowQr={() => setQrOpen(true)} />
        {error && <p role="alert" className="text-red-600 font-medium">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>Скасувати</Button>
          <Button type="submit" className="flex-1" disabled={!!numberError || !number || !splitOk}>
            <CheckCircle2 size={16} className="mr-2" /> Продати за {formatCurrency(nominal)}
          </Button>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-brand-text/50">
          <Ticket size={13} /> Сертифікат одноразовий і без терміну дії.
        </p>
      </form>
      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} image={data.store?.paymentQr} amount={nominal} storeName={data.store?.name ?? ''} />
    </Modal>
  );
};

export default SellCertificateDialog;
