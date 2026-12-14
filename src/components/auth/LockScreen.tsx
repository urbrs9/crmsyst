import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, LogOut, Unlock } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useGuard } from '../../hooks/useGuard';
import Button from '../ui/Button';
import { InsecureContextError, MAX_LOGIN_ATTEMPTS, hashPassword, initials, needsPasswordMigration, verifyPassword } from '../../lib/auth';

interface LockScreenProps {
  onUnlock: () => void;
}

/**
 * Full-screen lock over the app. The app below stays mounted (POS cart, open forms are kept);
 * it is made inert by the parent so it can't be reached with Tab or a screen reader.
 */
const LockScreen: React.FC<LockScreenProps> = ({ onUnlock }) => {
  const { data, logout, migratePasswordHash } = useStore();
  const user = data.user!;
  const guard = useGuard('login'); // shared with the login screen: same password, same counter
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const unlock = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (guard.locked || busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      if (await verifyPassword(user, password)) {
        guard.success();
        if (needsPasswordMigration(user)) {
          try {
            migratePasswordHash(await hashPassword(password, user.id));
          } catch {
            /* insecure context: keep the old record */
          }
        }
        onUnlock();
        return;
      }
      const s = guard.fail();
      setPassword('');
      setError(s.lockedUntil ? 'Забагато невдалих спроб.' : `Невірний пароль. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`);
      inputRef.current?.focus();
    } catch (e) {
      setError(e instanceof InsecureContextError ? e.message : 'Не вдалося перевірити пароль.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="lock-title" className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-bg/95 backdrop-blur-md">
      <div className="w-full max-w-sm card p-6 sm:p-8 shadow-xl text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-brand-primary text-brand-on-primary flex items-center justify-center text-xl font-bold">{initials(user.name)}</div>
        <h1 id="lock-title" className="mt-3 text-xl font-bold flex items-center justify-center gap-2">
          <Lock size={18} className="text-brand-accent-dark" /> Екран заблоковано
        </h1>
        <p className="text-sm text-brand-text/60">
          {user.name} · {data.store?.name}
        </p>

        <form onSubmit={unlock} className="mt-6 space-y-3 text-left" noValidate>
          <div className="relative">
            <input
              ref={inputRef}
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              aria-label="Пароль"
              placeholder="Пароль"
              disabled={guard.locked}
              value={password}
              onChange={e => {
                setPassword(e.target.value);
                setError(null);
              }}
              className="w-full px-4 py-3 pr-11 bg-white border border-brand-accent/25 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30 disabled:opacity-50"
            />
            <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-text/50 hover:text-brand-text" aria-label={show ? 'Сховати пароль' : 'Показати пароль'}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {(error || guard.locked) && (
            <p role="alert" className="text-sm text-red-600 text-center">
              {guard.locked ? `Забагато спроб. Спробуйте через ${guard.secondsLeft} с.` : error}
            </p>
          )}
          <Button type="submit" className="w-full py-3" disabled={guard.locked || busy || !password} isLoading={busy}>
            <Unlock size={16} className="mr-2" /> Розблокувати
          </Button>
        </form>

        <button type="button" onClick={logout} className="mt-5 inline-flex items-center gap-1.5 text-xs text-brand-text/55 hover:text-brand-text hover:underline">
          <LogOut size={13} /> Вийти (забули пароль? — відновлення на екрані входу)
        </button>
      </div>
    </div>
  );
};

export default LockScreen;
