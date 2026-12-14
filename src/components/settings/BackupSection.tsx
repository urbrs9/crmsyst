import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, FileLock2, Lock, Upload } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useSecurityPrefs } from '../../hooks/useSecurityPrefs';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { Section } from './Section';
import {
  BACKUP_PASSWORD_MIN, BackupError, buildBackup, decryptBackup, encryptBackup, parseBackupText, validateBackup,
  type EncryptedBackupFile, type ValidatedBackup,
} from '../../lib/backup';
import { InsecureContextError } from '../../lib/auth';
import { downloadText, fileSlug, fileStamp } from '../../lib/download';
import { inlinePhotos } from '../../lib/photos';
import { saveLabelDesign } from '../../lib/labelDesign';
import { BACKUP_WARN_DAYS, backupStatus, saveSecurityPrefs } from '../../lib/security';
import { cn } from '../../lib/utils';

const dateTime = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const errText = (e: unknown) => (e instanceof BackupError || e instanceof InsecureContextError ? e.message : 'Не вдалося обробити файл');

const BackupSection: React.FC = () => {
  const { data, restoreBackup } = useStore();
  const prefs = useSecurityPrefs();
  const status = backupStatus(prefs.lastBackupAt);
  const fileRef = useRef<HTMLInputElement>(null);

  const [encOpen, setEncOpen] = useState(false);
  const [encPw, setEncPw] = useState('');
  const [encPw2, setEncPw2] = useState('');
  const [encError, setEncError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  // Import
  const [importError, setImportError] = useState<string | null>(null);
  const [envelope, setEnvelope] = useState<EncryptedBackupFile | null>(null);
  const [decPw, setDecPw] = useState('');
  const [preview, setPreview] = useState<ValidatedBackup | null>(null);
  const [restored, setRestored] = useState(false);

  const base = `crm-backup-${fileSlug(data.store?.name ?? '')}-${fileStamp()}`;

  const exportPlain = async () => {
    downloadText(`${base}.json`, JSON.stringify(buildBackup(await inlinePhotos(data))), 'application/json');
    saveSecurityPrefs({ lastBackupAt: Date.now() });
    setDone('Бекап збережено у «Завантаження»');
  };

  const exportEncrypted = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (busy) return;
    if (encPw.length < BACKUP_PASSWORD_MIN) return setEncError(`Пароль — щонайменше ${BACKUP_PASSWORD_MIN} символів`);
    if (encPw !== encPw2) return setEncError('Паролі не збігаються');
    setBusy(true);
    setEncError(null);
    try {
      const env = await encryptBackup(buildBackup(await inlinePhotos(data)), encPw);
      downloadText(`${base}.enc.json`, JSON.stringify(env), 'application/json');
      saveSecurityPrefs({ lastBackupAt: Date.now() });
      setDone('Зашифрований бекап збережено. Без пароля його не відкрити — не загубіть пароль!');
      setEncOpen(false);
      setEncPw('');
      setEncPw2('');
    } catch (e) {
      setEncError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    setImportError(null);
    setRestored(false);
    setDone(null);
    try {
      const parsed = parseBackupText(await file.text());
      if (parsed.kind === 'encrypted') {
        setEnvelope(parsed.envelope);
        setDecPw('');
      } else setPreview(validateBackup(parsed.raw));
    } catch (err) {
      setImportError(errText(err));
    }
  };

  const decrypt = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!envelope || busy) return;
    setBusy(true);
    setImportError(null);
    try {
      const raw = await decryptBackup(envelope, decPw);
      setPreview(validateBackup(raw));
      setEnvelope(null);
      setDecPw('');
    } catch (err) {
      setImportError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const applyRestore = () => {
    if (!preview) return;
    restoreBackup(preview.data);
    if (preview.labelDesign) saveLabelDesign(preview.labelDesign); // sanitised again on next load
    setPreview(null);
    setRestored(true);
  };

  const sameAccount = preview && data.user && preview.data.user?.id === data.user.id;

  return (
    <Section id="backup" icon={<DatabaseBackup size={18} className="text-brand-accent-dark" />} title="Резервні копії" description="Товари з варіантами та штрихкодами, продажі, клієнти, налаштування магазину й етикеток — усе в одному файлі.">
      <div
        className={cn(
          'flex items-start gap-3 p-3 rounded-xl border text-sm',
          status.level === 'ok' ? 'border-green-200 bg-green-50/60 text-green-900' : 'border-amber-200 bg-amber-50 text-amber-900'
        )}
      >
        {status.level === 'ok' ? <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> : <AlertTriangle size={18} className="shrink-0 mt-0.5" />}
        <div>
          {status.level === 'never' ? (
            <b>Резервну копію ще не створено.</b>
          ) : (
            <>
              Останній бекап: <b>{dateTime.format(prefs.lastBackupAt!)}</b> ({status.days === 0 ? 'сьогодні' : `${status.days} дн. тому`})
            </>
          )}
          {status.level !== 'ok' && <div className="text-xs mt-0.5">Програма щодня сама робить зашифровану копію на цьому комп’ютері, але поломка диска знищить і її. Зберігайте бекап на флешці чи в хмарі щонайменше раз на {BACKUP_WARN_DAYS} днів.</div>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <button type="button" onClick={exportPlain} className="p-4 rounded-xl border border-brand-accent/25 bg-white text-left hover:border-brand-accent-dark transition-colors">
          <Download size={20} className="text-brand-accent-dark" />
          <div className="mt-2 text-sm font-semibold">Звичайний бекап</div>
          <div className="text-xs text-brand-text/55">.json — читається будь-ким, хто має файл</div>
        </button>
        <button type="button" onClick={() => { setEncOpen(true); setEncError(null); }} className="p-4 rounded-xl border border-brand-accent/25 bg-white text-left hover:border-brand-accent-dark transition-colors">
          <FileLock2 size={20} className="text-brand-accent-dark" />
          <div className="mt-2 text-sm font-semibold">Зашифрований бекап</div>
          <div className="text-xs text-brand-text/55">.enc.json — AES-256-GCM, відкривається лише з паролем</div>
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="p-4 rounded-xl border border-brand-accent/25 bg-white text-left hover:border-brand-accent-dark transition-colors">
          <Upload size={20} className="text-brand-accent-dark" />
          <div className="mt-2 text-sm font-semibold">Відновити з файлу</div>
          <div className="text-xs text-brand-text/55">.json або .enc.json — з перевіркою перед збереженням</div>
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
      </div>

      {done && <p className="mt-3 text-sm text-green-700" role="status">{done}</p>}
      {restored && <p className="mt-3 text-sm text-green-700" role="status">Дані відновлено з резервної копії.</p>}
      {importError && !envelope && (
        <p className="mt-3 text-sm text-red-600 flex items-center gap-1.5" role="alert">
          <AlertTriangle size={14} /> {importError}
        </p>
      )}

      {/* Encrypt */}
      <Modal isOpen={encOpen} onClose={() => setEncOpen(false)} title="Зашифрований бекап" className="max-w-md">
        <form onSubmit={exportEncrypted} noValidate className="space-y-4">
          <p className="text-sm text-brand-text/65">Файл буде зашифровано (PBKDF2 → AES-256-GCM). <b>Відновити пароль неможливо</b> — без нього бекап не відкриється.</p>
          <Input label={`Пароль бекапу (від ${BACKUP_PASSWORD_MIN} символів)`} type="password" autoComplete="new-password" autoFocus value={encPw} onChange={e => { setEncPw(e.target.value); setEncError(null); }} />
          <Input label="Повторіть пароль" type="password" autoComplete="new-password" value={encPw2} onChange={e => { setEncPw2(e.target.value); setEncError(null); }} error={encError ?? undefined} />
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setEncOpen(false)}>Скасувати</Button>
            <Button type="submit" className="flex-1" disabled={busy} isLoading={busy}><Lock size={15} className="mr-2" /> Зашифрувати й завантажити</Button>
          </div>
        </form>
      </Modal>

      {/* Decrypt */}
      <Modal isOpen={!!envelope} onClose={() => { setEnvelope(null); setImportError(null); }} title="Зашифрований бекап" className="max-w-md">
        <form onSubmit={decrypt} noValidate className="space-y-4">
          <p className="text-sm text-brand-text/65">
            Файл створено {envelope && !Number.isNaN(Date.parse(envelope.createdAt)) ? dateTime.format(Date.parse(envelope.createdAt)) : 'раніше'}. Введіть пароль, яким його зашифровано.
          </p>
          <Input label="Пароль бекапу" type="password" autoFocus autoComplete="off" value={decPw} onChange={e => { setDecPw(e.target.value); setImportError(null); }} error={importError ?? undefined} />
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => { setEnvelope(null); setImportError(null); }}>Скасувати</Button>
            <Button type="submit" className="flex-1" disabled={busy || !decPw} isLoading={busy}>Розшифрувати</Button>
          </div>
        </form>
      </Modal>

      {/* Preview & confirm */}
      <Modal isOpen={!!preview} onClose={() => setPreview(null)} title="Відновити дані з бекапу?" className="max-w-lg">
        {preview && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 p-4 rounded-xl bg-brand-accent/5">
              <dt className="text-brand-text/60">Магазин</dt>
              <dd className="font-semibold text-right truncate">{preview.storeName}</dd>
              <dt className="text-brand-text/60">Створено</dt>
              <dd className="text-right">{preview.createdAt ? dateTime.format(Date.parse(preview.createdAt)) : '—'}</dd>
              <dt className="text-brand-text/60">Товари / варіанти</dt>
              <dd className="text-right tabular-nums">{preview.counts.products} / {preview.counts.variants}</dd>
              <dt className="text-brand-text/60">Штрихкоди</dt>
              <dd className="text-right tabular-nums">{preview.counts.barcodes}</dd>
              <dt className="text-brand-text/60">Клієнти</dt>
              <dd className="text-right tabular-nums">{preview.counts.customers}</dd>
              <dt className="text-brand-text/60">Чеки</dt>
              <dd className="text-right tabular-nums">{preview.counts.sales}</dd>
            </dl>
            {preview.warnings.length > 0 && (
              <ul className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-0.5">
                {preview.warnings.map(w => <li key={w}>• {w}</li>)}
              </ul>
            )}
            <div className="flex gap-2 p-3 rounded-xl border border-red-200 bg-red-50 text-red-800">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <div>
                Поточні дані ({data.products.length} товарів, {data.customers.length} клієнтів, {data.sales.length} чеків) буде <b>замінено</b>.
                {!sameAccount && ' Обліковий запис у бекапі інший — після відновлення увійдіть з його логіном і паролем.'}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button variant="ghost" onClick={exportPlain} title="Завантажити копію поточних даних перед заміною">
                <Download size={15} className="mr-1" /> Спершу зберегти поточні
              </Button>
              <div className="flex gap-2 sm:ml-auto">
                <Button variant="secondary" onClick={() => setPreview(null)}>Скасувати</Button>
                <Button variant="danger" onClick={applyRestore}>Відновити</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </Section>
  );
};

export default BackupSection;
