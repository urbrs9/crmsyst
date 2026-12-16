import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Lock, ShieldCheck, Timer, XCircle } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useGuard } from '../../hooks/useGuard';
import { useSecurityPrefs } from '../../hooks/useSecurityPrefs';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import RecoveryKeyPanel from '../auth/RecoveryKeyPanel';
import { Section } from './Section';
import RememberDevice from './RememberDevice';
import { InsecureContextError, MAX_LOGIN_ATTEMPTS, generateRecoveryKey, hasRecovery, hasWebCrypto, verifyPassword } from '../../lib/auth';
import { AUTO_LOCK_LABEL, AUTO_LOCK_OPTIONS, saveSecurityPrefs } from '../../lib/security';
import { cn } from '../../lib/utils';

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

/** Re-authentication with the current password (shares the login brute-force counter). */
function useReauth() {
  const { data } = useStore();
  const guard = useGuard('login');
  const check = async (password: string): Promise<string | null> => {
    if (guard.locked) return `Забагато спроб. Спробуйте через ${guard.secondsLeft} с.`;
    if (!password) return 'Введіть поточний пароль';
    if (await verifyPassword(data.user!, password)) {
      guard.success();
      return null;
    }
    const s = guard.fail();
    return s.lockedUntil ? 'Забагато невдалих спроб — зачекайте 30 с.' : `Пароль невірний. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`;
  };
  return { check, locked: guard.locked };
}

const StatusRow: React.FC<{ ok: boolean; icon: React.ReactNode; title: string; detail: string }> = ({ ok, icon, title, detail }) => (
  <div className={cn('flex items-start gap-3 p-3 rounded-xl border', ok ? 'border-green-200 bg-green-50/50' : 'border-amber-200 bg-amber-50')}>
    <span className="text-brand-accent-dark mt-0.5">{icon}</span>
    <div className="flex-1 min-w-0">
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs text-brand-text/60 truncate">{detail}</div>
    </div>
    {ok ? <CheckCircle2 size={18} className="text-green-600 shrink-0" /> : <XCircle size={18} className="text-amber-600 shrink-0" />}
  </div>
);

const SecuritySection: React.FC = () => {
  const { data, setRecoveryKey } = useStore();
  const user = data.user!;
  const prefs = useSecurityPrefs();
  const reauth = useReauth();
  const status = hasRecovery(user);

  const [busy, setBusy] = useState(false);

  // Recovery key
  const [keyPassword, setKeyPassword] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);

  const issueKey = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (busy) return;
    setBusy(true);
    setKeyError(null);
    try {
      const pwErr = await reauth.check(keyPassword);
      if (pwErr) return setKeyError(pwErr);
      const key = generateRecoveryKey();
      await setRecoveryKey(key); // the previous key stops working
      setNewKey(key);
      setKeyPassword('');
    } catch (err) {
      setKeyError(err instanceof InsecureContextError ? err.message : 'Не вдалося створити ключ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="security" icon={<ShieldCheck size={18} className="text-brand-accent-dark" />} title="Безпека" description="Шифрування даних, відновлення доступу та автоблокування екрана.">
      {!hasWebCrypto() && (
        <div className="mb-4 flex gap-2 p-3 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" /> Браузер вимкнув Web Crypto: відкрийте Lavka через https:// або localhost, інакше зміна паролів і шифрування недоступні.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <StatusRow
          ok={status.key}
          icon={<KeyRound size={18} />}
          title="Ключ відновлення"
          detail={status.key ? `Створено ${user.recoveryKeyCreatedAt ? dateFmt.format(user.recoveryKeyCreatedAt) : 'раніше'}` : 'Не створено — створіть зараз'}
        />
        <StatusRow ok icon={<Lock size={18} />} title="Шифрування даних" detail="AES-256, ключ виводиться з вашого пароля" />
      </div>

      {/* Recovery key */}
      <form onSubmit={issueKey} noValidate className="mt-6 pt-5 border-t border-brand-accent/15 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <KeyRound size={16} /> {status.key ? 'Перевипустити ключ відновлення' : 'Створити ключ відновлення'}
        </h3>
        <p className="text-xs text-brand-text/55">
          {status.key ? 'Новий ключ замінить старий — старий перестане діяти. Корисно, якщо ключ загубився або ним міг скористатися хтось інший.' : 'Без ключа забутий пароль не відновити, а дані без нього не розшифрувати. Створіть ключ і збережіть його в надійному місці.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-start">
          <div className="flex-1">
            <Input type="password" placeholder="Поточний пароль" aria-label="Поточний пароль" autoComplete="current-password" value={keyPassword} onChange={e => { setKeyPassword(e.target.value); setKeyError(null); }} error={keyError ?? undefined} />
          </div>
          <Button type="submit" variant="outline" disabled={busy || reauth.locked} isLoading={busy} className="sm:mt-0.5">
            {status.key ? 'Перевипустити ключ' : 'Створити ключ'}
          </Button>
        </div>
      </form>

      {/* Auto-lock */}
      <div className="mt-6 pt-5 border-t border-brand-accent/15">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Timer size={16} /> Автоблокування при бездіяльності
        </h3>
        <p className="text-xs text-brand-text/55 mt-1">Після вказаного часу без дій екран блокується паролем. Відкриті форми й кошик каси не втрачаються. Кнопка «Заблокувати» вгорі — для миттєвого блокування.</p>
        <div role="radiogroup" aria-label="Автоблокування" className="mt-3 inline-flex rounded-xl border border-brand-accent/25 bg-white p-0.5">
          {AUTO_LOCK_OPTIONS.map(m => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={prefs.autoLockMinutes === m}
              onClick={() => saveSecurityPrefs({ autoLockMinutes: m })}
              className={cn('px-3 py-1.5 text-xs font-medium rounded-lg transition-colors', prefs.autoLockMinutes === m ? 'bg-brand-primary text-brand-on-primary shadow-sm' : 'text-brand-text/70 hover:bg-brand-accent/10')}
            >
              {AUTO_LOCK_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      <RememberDevice />

      <Modal isOpen={!!newKey} onClose={() => setNewKey(null)} title="Новий ключ відновлення" className="max-w-lg">
        {newKey && <RecoveryKeyPanel recoveryKey={newKey} storeName={data.store?.name ?? ''} login={user.login} continueLabel="Готово" onContinue={() => setNewKey(null)} />}
      </Modal>
    </Section>
  );
};

export default SecuritySection;
