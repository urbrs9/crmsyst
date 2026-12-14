import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useGuard } from '../../hooks/useGuard';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { InsecureContextError, MAX_LOGIN_ATTEMPTS, PASSWORD_MIN, formatRecoveryKeyInput, isRecoveryKeyFormat, validatePassword } from '../../lib/auth';
import { clearGuard } from '../../lib/loginGuard';

interface ForgotPasswordProps {
  onCancel: () => void;
}

/**
 * Forgot password: the recovery key decrypts the database, then a new password replaces the old one.
 * The same key keeps working afterwards. Without the key the data can't be opened — by design.
 */
const ForgotPassword: React.FC<ForgotPasswordProps> = ({ onCancel }) => {
  const { canRecover, recoverWithKey } = useStore();
  const guard = useGuard('recovery');
  const [keyInput, setKeyInput] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!canRecover) {
    return (
      <div className="space-y-4 text-sm">
        <p className="text-brand-text/70">
          Для цього магазину не створено ключ відновлення, тому відновити пароль неможливо: без пароля або ключа дані не розшифрувати.
        </p>
        <p className="text-brand-text/60">
          Якщо у вас є файл резервної копії, можна створити магазин заново й відновити з нього дані в «Налаштуваннях».
        </p>
        <Button variant="secondary" className="w-full" onClick={onCancel}>
          <ArrowLeft size={16} className="mr-2" /> Повернутися до входу
        </Button>
      </div>
    );
  }

  const submit = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (guard.locked || busy) return;
    setError(null);
    if (!isRecoveryKeyFormat(keyInput)) return setError('Ключ має формат XXXX-XXXX-XXXX-XXXX (16 символів)');
    const pwErr = validatePassword(pw) ?? (pw !== pw2 ? 'Паролі не збігаються' : null);
    if (pwErr) return setError(pwErr);
    setBusy(true);
    try {
      if (await recoverWithKey(keyInput, pw)) {
        guard.success();
        clearGuard('login');
        return; // signed in → the app opens
      }
      const s = guard.fail();
      setError(s.lockedUntil ? 'Забагато невдалих спроб. Відновлення тимчасово заблоковано.' : `Ключ не підходить. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`);
    } catch (e) {
      setError(e instanceof InsecureContextError ? e.message : 'Не вдалося відновити доступ. Спробуйте ще раз.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-brand-text/70">
        Введіть ключ відновлення, який ви зберегли під час реєстрації, і придумайте новий пароль.
      </p>
      <Input
        label="Ключ відновлення"
        placeholder="XXXX-XXXX-XXXX-XXXX"
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        disabled={guard.locked}
        value={keyInput}
        onChange={e => {
          setKeyInput(formatRecoveryKeyInput(e.target.value));
          setError(null);
        }}
        className="font-mono tracking-[0.15em] text-center text-lg"
      />
      <div className="relative">
        <Input
          label={`Новий пароль (від ${PASSWORD_MIN} символів)`}
          type={showPw ? 'text' : 'password'}
          autoComplete="new-password"
          disabled={guard.locked}
          value={pw}
          onChange={e => {
            setPw(e.target.value);
            setError(null);
          }}
          className="pr-11"
        />
        <button type="button" onClick={() => setShowPw(s => !s)} className="absolute right-3 top-[2.35rem] text-brand-text/50 hover:text-brand-text" aria-label={showPw ? 'Сховати пароль' : 'Показати пароль'}>
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <Input
        label="Повторіть пароль"
        type={showPw ? 'text' : 'password'}
        autoComplete="new-password"
        disabled={guard.locked}
        value={pw2}
        onChange={e => {
          setPw2(e.target.value);
          setError(null);
        }}
      />
      {(error || guard.locked) && (
        <p role="alert" className="text-sm text-red-600 text-center flex items-center justify-center gap-1.5">
          {guard.locked && <Lock size={14} />}
          {guard.locked ? `Забагато спроб. Спробуйте через ${guard.secondsLeft} с.` : error}
        </p>
      )}
      <Button type="submit" className="w-full py-3" disabled={guard.locked || busy} isLoading={busy}>
        <KeyRound size={16} className="mr-2" /> Відновити доступ
      </Button>
      <Button type="button" variant="secondary" className="w-full" onClick={onCancel}>
        <ArrowLeft size={16} className="mr-2" /> Повернутися до входу
      </Button>
    </form>
  );
};

export default ForgotPassword;
