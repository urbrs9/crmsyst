import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, HelpCircle, KeyRound, Lock } from 'lucide-react';
import type { UserAccount } from '../../types/store';
import { useStore } from '../../context/StoreContext';
import { useGuard } from '../../hooks/useGuard';
import Button from '../ui/Button';
import Input from '../ui/Input';
import RecoveryKeyPanel from './RecoveryKeyPanel';
import {
  InsecureContextError, MAX_LOGIN_ATTEMPTS, PASSWORD_MIN, formatRecoveryKeyInput, generateRecoveryKey, hasRecovery, hashPassword, hashRecoveryKey, isRecoveryKeyFormat,
  validatePassword, verifyAnswer, verifyRecoveryKey,
} from '../../lib/auth';
import { clearGuard } from '../../lib/loginGuard';
import { cn } from '../../lib/utils';

type Method = 'key' | 'question';
type Step = 'method' | 'verify' | 'password' | 'newKey';

interface ForgotPasswordProps {
  user: UserAccount;
  storeName: string;
  onCancel: () => void;
  /** Called after the new key is confirmed: the user is signed in. */
  onDone: () => void;
}

/** Step-by-step password recovery: recovery key or secret answer → new password → new recovery key. */
const ForgotPassword: React.FC<ForgotPasswordProps> = ({ user, storeName, onCancel, onDone }) => {
  const { updateUser } = useStore();
  const guard = useGuard('recovery');
  const available = hasRecovery(user);
  const [step, setStep] = useState<Step>('method');
  const [method, setMethod] = useState<Method>(available.key ? 'key' : 'question');
  const [keyInput, setKeyInput] = useState('');
  const [answer, setAnswer] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState('');

  if (!available.key && !available.question) {
    return (
      <div className="space-y-4 text-sm">
        <p className="text-brand-text/70">
          Для цього облікового запису не налаштовано ні ключ відновлення, ні секретне питання (його створено в старій версії CRM). Відновити пароль без них
          неможливо — це захищає ваші дані від сторонніх.
        </p>
        <p className="text-brand-text/60">
          Якщо у вас є файл резервної копії, можна створити магазин заново й відновити дані з бекапу в «Налаштуваннях». Після входу обов’язково налаштуйте
          відновлення в розділі «Безпека».
        </p>
        <Button variant="secondary" className="w-full" onClick={onCancel}>
          <ArrowLeft size={16} className="mr-2" /> Повернутися до входу
        </Button>
      </div>
    );
  }

  const verify = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (guard.locked || busy) return;
    setError(null);
    if (method === 'key' && !isRecoveryKeyFormat(keyInput)) return setError('Ключ має формат XXXX-XXXX-XXXX-XXXX (16 символів)');
    if (method === 'question' && !answer.trim()) return setError('Введіть відповідь');
    setBusy(true);
    const ok = method === 'key' ? await verifyRecoveryKey(user, keyInput) : await verifyAnswer(user, answer);
    setBusy(false);
    if (ok) {
      guard.success();
      setStep('password');
      return;
    }
    const s = guard.fail();
    setError(
      s.lockedUntil
        ? 'Забагато невдалих спроб. Відновлення тимчасово заблоковано.'
        : `${method === 'key' ? 'Ключ не підходить' : 'Відповідь неправильна'}. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`
    );
  };

  const savePassword = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (busy) return;
    const err = validatePassword(pw) ?? (pw !== pw2 ? 'Паролі не збігаються' : null);
    if (err) return setError(err);
    setBusy(true);
    setError(null);
    try {
      const key = generateRecoveryKey();
      // Old recovery key becomes invalid: a used key must not work twice.
      updateUser({ passwordHash: await hashPassword(pw, user.id), recoveryKeyHash: await hashRecoveryKey(key, user.id) });
      clearGuard('login');
      setNewKey(key);
      setStep('newKey');
    } catch (e) {
      setError(e instanceof InsecureContextError ? e.message : 'Не вдалося зберегти пароль. Спробуйте ще раз.');
    } finally {
      setBusy(false);
    }
  };

  const steps: Step[] = ['method', 'verify', 'password', 'newKey'];
  const progress = (
    <ol className="flex items-center gap-1.5 mb-5" aria-label="Кроки відновлення">
      {['Спосіб', 'Підтвердження', 'Новий пароль', 'Новий ключ'].map((label, i) => (
        <li key={label} className="flex-1">
          <div className={cn('h-1 rounded-full', i <= steps.indexOf(step) ? 'bg-brand-accent-dark' : 'bg-brand-accent/20')} />
          <span className={cn('mt-1 block text-[10px] text-center', i === steps.indexOf(step) ? 'text-brand-text font-semibold' : 'text-brand-text/40')}>{label}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <div>
      {progress}

      {step === 'method' && (
        <div className="space-y-3">
          {(
            [
              ['key', KeyRound, 'Ключ відновлення', 'Код формату XXXX-XXXX-XXXX-XXXX, отриманий під час реєстрації', available.key],
              ['question', HelpCircle, 'Секретне питання', available.question ? user.securityQuestion! : 'Не налаштовано', available.question],
            ] as const
          ).map(([m, Icon, title, hint, enabled]) => (
            <button
              key={m}
              type="button"
              disabled={!enabled}
              onClick={() => {
                setMethod(m);
                setError(null);
                setStep('verify');
              }}
              className="w-full flex items-start gap-3 p-4 rounded-xl border border-brand-accent/25 bg-white text-left hover:border-brand-accent-dark disabled:opacity-45 disabled:pointer-events-none"
            >
              <Icon size={20} className="text-brand-accent-dark shrink-0 mt-0.5" />
              <span>
                <span className="block font-semibold text-sm">{title}</span>
                <span className="block text-xs text-brand-text/55">{hint}</span>
              </span>
            </button>
          ))}
          <Button variant="secondary" className="w-full" onClick={onCancel}>
            <ArrowLeft size={16} className="mr-2" /> Повернутися до входу
          </Button>
        </div>
      )}

      {step === 'verify' && (
        <form onSubmit={verify} noValidate className="space-y-4">
          {method === 'key' ? (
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
          ) : (
            <>
              <div className="p-3 rounded-xl bg-brand-accent/10 text-sm">
                <span className="text-brand-text/55">Питання:</span> <b>{user.securityQuestion}</b>
              </div>
              <Input
                label="Ваша відповідь"
                type="password"
                autoFocus
                autoComplete="off"
                disabled={guard.locked}
                value={answer}
                onChange={e => {
                  setAnswer(e.target.value);
                  setError(null);
                }}
              />
            </>
          )}
          {(error || guard.locked) && (
            <p role="alert" className="text-sm text-red-600 text-center flex items-center justify-center gap-1.5">
              {guard.locked && <Lock size={14} />}
              {guard.locked ? `Забагато спроб. Спробуйте через ${guard.secondsLeft} с.` : error}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setStep('method')}>
              Назад
            </Button>
            <Button type="submit" className="flex-1" disabled={guard.locked || busy} isLoading={busy}>
              Підтвердити
            </Button>
          </div>
        </form>
      )}

      {step === 'password' && (
        <form onSubmit={savePassword} noValidate className="space-y-4">
          <p className="text-sm text-green-700">Особу підтверджено. Придумайте новий пароль.</p>
          <div className="relative">
            <Input
              label={`Новий пароль (від ${PASSWORD_MIN} символів)`}
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              autoFocus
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
            value={pw2}
            onChange={e => {
              setPw2(e.target.value);
              setError(null);
            }}
          />
          {error && <p role="alert" className="text-sm text-red-600 text-center">{error}</p>}
          <Button type="submit" className="w-full py-3" disabled={busy} isLoading={busy}>
            Зберегти новий пароль
          </Button>
        </form>
      )}

      {step === 'newKey' && (
        <div className="space-y-4">
          <p className="text-sm text-green-700">Пароль змінено. Старий ключ відновлення більше не діє — збережіть новий.</p>
          <RecoveryKeyPanel recoveryKey={newKey} storeName={storeName} login={user.login} continueLabel="Увійти в систему" onContinue={onDone} />
        </div>
      )}
    </div>
  );
};

export default ForgotPassword;
