import React, { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, KeyRound, Lock, LogIn, RotateCcw, Zap } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useGuard } from '../hooks/useGuard';
import AuthLayout from '../components/auth/AuthLayout';
import ForgotPassword from '../components/auth/ForgotPassword';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import {
  InsecureContextError, MAX_LOGIN_ATTEMPTS, hasPassword, hashPassword, needsPasswordMigration, normalizeLogin, validatePassword, verifyPassword,
} from '../lib/auth';
import { DEMO_LOGIN, DEMO_PASSWORD } from '../lib/demoData';
import { cn } from '../lib/utils';

/** Shown when a store is registered but nobody is signed in. */
const LoginPage: React.FC = () => {
  const { data, signIn, updateUser, migratePasswordHash, resetAll } = useStore();
  const user = data.user!; // App renders this page only when a user exists
  const guard = useGuard('login');
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState('');
  // Legacy account without any password: set one first.
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');

  const handleLogin = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (guard.locked || checking) return;
    if (!login.trim() || !password) return setError('Введіть логін (email) і пароль');
    setChecking(true);
    setError(null);
    try {
      // Same generic message for a wrong login or password — doesn't reveal which one was wrong.
      const ok = normalizeLogin(login) === user.login && (await verifyPassword(user, password));
      if (!ok) {
        const s = guard.fail();
        setPassword('');
        setError(s.lockedUntil ? 'Забагато невдалих спроб. Вхід тимчасово заблоковано.' : `Невірний логін або пароль. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`);
        return;
      }
      guard.success();
      // Old accounts with a plain password (or a weak legacy hash) are upgraded to SHA-256 right now.
      if (needsPasswordMigration(user)) {
        try {
          migratePasswordHash(await hashPassword(password, user.id));
        } catch {
          /* insecure context: keep the old record, the login itself is still valid */
        }
      }
      signIn();
    } catch (err) {
      setError(err instanceof InsecureContextError ? err.message : 'Не вдалося перевірити пароль. Спробуйте ще раз.');
    } finally {
      setChecking(false);
    }
  };

  const handleSetPassword = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const err = validatePassword(newPw) ?? (newPw !== newPw2 ? 'Паролі не збігаються' : null);
    if (err) return setError(err);
    try {
      updateUser({ passwordHash: await hashPassword(newPw, user.id) });
      signIn();
    } catch (e) {
      setError(e instanceof InsecureContextError ? e.message : 'Не вдалося зберегти пароль.');
    }
  };

  const fillDemo = () => {
    setLogin(DEMO_LOGIN);
    setPassword(DEMO_PASSWORD);
    setError(null);
  };

  const storeLine = (
    <>
      {data.store?.name}
      {data.store?.city && <span className="text-brand-text/40"> · {data.store.city}</span>}
    </>
  );

  const footer = (
    <button type="button" onClick={() => setResetOpen(true)} className="inline-flex items-center gap-1.5 text-brand-text/60 hover:text-red-600 hover:underline">
      <RotateCcw size={14} /> Створити новий магазин (скинути поточні дані)
    </button>
  );

  const counts = `${data.products.length} товарів, ${data.customers.length} клієнтів, ${data.sales.length} чеків`;
  const closeReset = () => {
    setResetOpen(false);
    setResetConfirm('');
  };
  const resetDialog = (
    <Modal isOpen={resetOpen} onClose={closeReset} title="Створити новий магазин?" className="max-w-md">
      <div className="space-y-4 text-sm">
        <div className="flex gap-3 p-3 rounded-xl border border-red-200 bg-red-50 text-red-800">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <div>
            Буде <b>безповоротно видалено</b> магазин «{data.store?.name}», обліковий запис власника та всі дані: {counts}.
          </div>
        </div>
        <Input label="Для підтвердження введіть назву магазину" placeholder={data.store?.name} value={resetConfirm} onChange={e => setResetConfirm(e.target.value)} />
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={closeReset}>
            Скасувати
          </Button>
          <Button variant="danger" className="flex-1" disabled={resetConfirm.trim() !== (data.store?.name ?? '').trim()} onClick={resetAll}>
            Видалити й почати
          </Button>
        </div>
      </div>
    </Modal>
  );

  /* ---- Password recovery ---- */
  if (mode === 'forgot') {
    return (
      <AuthLayout title="Відновлення пароля" subtitle={storeLine} footer={footer}>
        <ForgotPassword user={user} storeName={data.store?.name ?? ''} onCancel={() => setMode('login')} onDone={signIn} />
        {resetDialog}
      </AuthLayout>
    );
  }

  /* ---- Legacy account without a password ---- */
  if (!hasPassword(user)) {
    return (
      <AuthLayout title="Задайте пароль" subtitle={storeLine} footer={footer}>
        <p className="text-sm text-brand-text/70 mb-4">
          Обліковий запис <b>{user.name}</b> ({user.login}) створено в старій версії без пароля. Задайте пароль, щоб захистити вхід.
        </p>
        <form onSubmit={handleSetPassword} className="space-y-4" noValidate>
          <Input label="Новий пароль" type="password" autoComplete="new-password" value={newPw} onChange={e => { setNewPw(e.target.value); setError(null); }} />
          <Input label="Повторіть пароль" type="password" autoComplete="new-password" value={newPw2} onChange={e => { setNewPw2(e.target.value); setError(null); }} />
          {error && <p role="alert" className="text-sm text-red-600 text-center">{error}</p>}
          <Button type="submit" className="w-full py-3">
            <KeyRound size={16} className="mr-2" /> Зберегти й увійти
          </Button>
        </form>
        {resetDialog}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Вхід до системи" subtitle={storeLine} footer={footer}>
      {user.isDemo && (
        <div className="mb-5 flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-accent/10 text-sm">
          <span className="text-brand-text/70">
            Демо-доступ: <b>{DEMO_LOGIN}</b> / <b>{DEMO_PASSWORD}</b>
          </span>
          <button type="button" onClick={fillDemo} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-dark hover:underline whitespace-nowrap">
            <Zap size={13} /> Підставити
          </button>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4" noValidate>
        <Input
          name="login"
          label="Email або логін"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          disabled={guard.locked}
          value={login}
          onChange={e => { setLogin(e.target.value); setError(null); }}
        />
        <div className="relative">
          <Input
            name="password"
            label="Пароль"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            disabled={guard.locked}
            value={password}
            onChange={e => { setPassword(e.target.value); setError(null); }}
            className={cn('pr-11', error && !guard.locked && 'border-red-400')}
          />
          <button
            type="button"
            onClick={() => setShowPassword(s => !s)}
            className="absolute right-3 top-[2.35rem] text-brand-text/50 hover:text-brand-text"
            aria-label={showPassword ? 'Сховати пароль' : 'Показати пароль'}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>

        {(error || guard.locked) && (
          <p role="alert" className="text-sm text-red-600 text-center flex items-center justify-center gap-1.5">
            {guard.locked && <Lock size={14} />}
            {guard.locked ? `Забагато невдалих спроб. Спробуйте через ${guard.secondsLeft} с.` : error}
          </p>
        )}

        <Button type="submit" className="w-full py-3" disabled={guard.locked || checking} isLoading={checking}>
          <LogIn size={16} className="mr-2" /> {guard.locked ? `Заблоковано · ${guard.secondsLeft} с` : 'Увійти'}
        </Button>
        <div className="text-center">
          <button type="button" onClick={() => { setMode('forgot'); setError(null); }} className="text-sm text-brand-accent-dark hover:underline">
            Забули пароль?
          </button>
        </div>
      </form>
      {resetDialog}
    </AuthLayout>
  );
};

export default LoginPage;
