import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, Download, KeyRound } from 'lucide-react';
import Button from '../ui/Button';
import { recoveryKeyFileText } from '../../lib/auth';
import { downloadText, fileSlug, fileStamp } from '../../lib/download';

interface RecoveryKeyPanelProps {
  recoveryKey: string;
  storeName: string;
  login: string;
  continueLabel: string;
  onContinue: () => void;
  busy?: boolean;
}

/** Shows a freshly generated recovery key once; the user must confirm they saved it. */
const RecoveryKeyPanel: React.FC<RecoveryKeyPanelProps> = ({ recoveryKey, storeName, login, continueLabel, onContinue, busy }) => {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (insecure context): select the key so it can be copied manually.
      const el = document.getElementById('recovery-key-value');
      if (el) window.getSelection()?.selectAllChildren(el);
    }
  };

  const download = () => {
    downloadText(`crm-recovery-key-${fileSlug(storeName)}-${fileStamp()}.txt`, recoveryKeyFileText(recoveryKey, storeName, login));
    setDownloaded(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900">
        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
        <p>
          Це <b>єдиний спосіб</b> відновити доступ, якщо ви забудете пароль і відповідь на секретне питання. Ключ показується <b>лише зараз</b> — у Lavka
          зберігається тільки його хеш.
        </p>
      </div>

      <div className="rounded-2xl border-2 border-dashed border-brand-accent-dark/40 bg-white p-5 text-center">
        <div className="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-brand-accent-dark">
          <KeyRound size={14} /> Ключ відновлення
        </div>
        <div id="recovery-key-value" className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-[0.12em] select-all break-all">
          {recoveryKey}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check size={16} className="mr-2 text-green-600" /> : <Copy size={16} className="mr-2" />}
          {copied ? 'Скопійовано' : 'Скопіювати ключ'}
        </Button>
        <Button type="button" variant="outline" onClick={download}>
          {downloaded ? <Check size={16} className="mr-2 text-green-600" /> : <Download size={16} className="mr-2" />}
          Завантажити ключ (.txt)
        </Button>
      </div>

      <label className="flex items-start gap-3 p-3 rounded-xl bg-brand-accent/5 text-sm cursor-pointer">
        <input type="checkbox" className="mt-0.5 size-4 accent-brand-primary-dark" checked={saved} onChange={e => setSaved(e.target.checked)} />
        <span>
          <b>Я зберіг ключ відновлення</b> у надійному місці (окремо від цього комп’ютера)
        </span>
      </label>

      <Button type="button" className="w-full py-3" disabled={!saved || busy} isLoading={busy} onClick={onContinue}>
        {continueLabel}
      </Button>
    </div>
  );
};

export default RecoveryKeyPanel;
