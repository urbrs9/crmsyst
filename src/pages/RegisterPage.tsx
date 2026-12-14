import React, { useState } from 'react';
import { Eye, EyeOff, PlayCircle, ShieldCheck, Store, UserRound } from 'lucide-react';
import type { StoreProfile, UserAccount } from '../types/store';
import { useStore, type RegisterStoreInput } from '../context/StoreContext';
import AuthLayout from '../components/auth/AuthLayout';
import RecoveryKeyPanel from '../components/auth/RecoveryKeyPanel';
import SecurityQuestionFields from '../components/auth/SecurityQuestionFields';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import {
  CURRENCIES, InsecureContextError, PASSWORD_MIN, generateRecoveryKey, hashAnswer, hashPassword, hashRecoveryKey, normalizeLogin,
  validateLogin, validatePassword,
} from '../lib/auth';
import { emptySecurityDraft, questionText, validateSecurityDraft, type SecurityQuestionDraft } from '../lib/securityForm';
import { generateId } from '../lib/utils';

interface FormState {
  storeName: string;
  city: string;
  currency: string;
  name: string;
  login: string;
  password: string;
  passwordConfirm: string;
  withDemoData: boolean;
}

type Errors = Partial<Record<keyof FormState | 'securityCustom' | 'securityAnswer', string>>;

const FIELD_ORDER: (keyof Errors)[] = ['storeName', 'city', 'currency', 'name', 'login', 'password', 'passwordConfirm', 'securityCustom', 'securityAnswer'];

function validate(f: FormState, sq: SecurityQuestionDraft): Errors {
  const e = validateForm(f);
  const s = validateSecurityDraft(sq, f.password);
  if (s.custom) e.securityCustom = s.custom;
  if (s.answer) e.securityAnswer = s.answer;
  return e;
}

function validateForm(f: FormState): Errors {
  const e: Errors = {};
  if (!f.storeName.trim()) e.storeName = 'Вкажіть назву магазину';
  else if (f.storeName.trim().length < 2) e.storeName = 'Назва має містити щонайменше 2 символи';
  if (!f.city.trim()) e.city = 'Вкажіть місто або локацію';
  if (!f.name.trim()) e.name = 'Вкажіть ім’я та прізвище';
  else if (f.name.trim().length < 2) e.name = 'Ім’я має містити щонайменше 2 символи';
  const loginErr = validateLogin(f.login);
  if (loginErr) e.login = loginErr;
  const pwErr = validatePassword(f.password);
  if (pwErr) e.password = pwErr;
  if (!f.passwordConfirm) e.passwordConfirm = 'Повторіть пароль';
  else if (f.password !== f.passwordConfirm) e.passwordConfirm = 'Паролі не збігаються';
  return e;
}

/** Shown when no store is registered yet: creates the store and the owner account in one go. */
const RegisterPage: React.FC = () => {
  const { registerStore, openDemoWorkspace } = useStore();
  const [form, setForm] = useState<FormState>({
    storeName: '', city: '', currency: 'UAH', name: '', login: '', password: '', passwordConfirm: '', withDemoData: false,
  });
  const [security, setSecurity] = useState<SecurityQuestionDraft>(emptySecurityDraft);
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  // Step 2: nothing is saved until the user confirms the recovery key is stored.
  const [pending, setPending] = useState<{ input: RegisterStoreInput; recoveryKey: string } | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    const next = { ...form, [key]: value };
    setForm(next);
    if (submitted) setErrors(validate(next, security)); // live feedback after the first attempt
  };

  const setSec = (next: SecurityQuestionDraft) => {
    setSecurity(next);
    if (submitted) setErrors(validate(form, next));
  };

  const openDemo = async () => {
    try {
      await openDemoWorkspace();
    } catch (err) {
      setFatal(err instanceof InsecureContextError ? err.message : 'Не вдалося відкрити демо-магазин.');
    }
  };

  const handleSubmit = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (saving) return;
    setSubmitted(true);
    const e = validate(form, security);
    setErrors(e);
    const firstBad = FIELD_ORDER.find(k => e[k]);
    if (firstBad) {
      document.querySelector<HTMLElement>(`[name="${firstBad}"]`)?.focus();
      return;
    }
    setSaving(true);
    setFatal(null);
    try {
      const store: StoreProfile = {
        id: `store-${generateId()}`,
        name: form.storeName.trim(),
        city: form.city.trim(),
        address: '',
        currency: form.currency,
        taxRate: 20,
        commissionRate: 0,
      };
      const id = `user-${generateId()}`;
      const recoveryKey = generateRecoveryKey();
      // Only hashes are kept: password, answer and recovery key never reach localStorage in plain text.
      const user: UserAccount = {
        id,
        name: form.name.trim(),
        login: normalizeLogin(form.login),
        passwordHash: await hashPassword(form.password, id),
        securityQuestion: questionText(security),
        securityAnswerHash: await hashAnswer(security.answer, id),
        recoveryKeyHash: await hashRecoveryKey(recoveryKey, id),
        recoveryKeyCreatedAt: Date.now(),
        createdAt: Date.now(),
      };
      setPending({ input: { store, user, withDemoData: form.withDemoData }, recoveryKey });
      setSaving(false);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setFatal(err instanceof InsecureContextError ? err.message : 'Не вдалося створити магазин. Спробуйте ще раз.');
      setSaving(false);
    }
  };

  if (pending) {
    return (
      <AuthLayout title="Збережіть ключ відновлення" subtitle={`Магазин «${pending.input.store.name}» майже готовий`}>
        <RecoveryKeyPanel
          recoveryKey={pending.recoveryKey}
          storeName={pending.input.store.name}
          login={pending.input.user.login}
          continueLabel="Увійти в систему"
          // Creates store + account and signs in → App switches to the main interface.
          onContinue={() => registerStore(pending.input)}
        />
        <button type="button" onClick={() => setPending(null)} className="mt-4 w-full text-sm text-brand-text/55 hover:text-brand-text">
          ← Повернутися до форми
        </button>
      </AuthLayout>
    );
  }

  const errCount = Object.keys(errors).length;
  const pwType = showPassword ? 'text' : 'password';

  return (
    <AuthLayout
      wide
      title="Реєстрація магазину"
      subtitle="Налаштуйте магазин і створіть обліковий запис власника — це займе хвилину"
      footer={
        <span>
          Хочете спершу подивитися?{' '}
          <button type="button" onClick={openDemo} className="inline-flex items-center gap-1 font-medium text-brand-accent-dark hover:underline">
            <PlayCircle size={14} /> Відкрити демо-магазин
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-7">
        <fieldset className="space-y-4">
          <legend className="flex items-center gap-2 text-sm font-bold text-brand-accent-dark mb-3">
            <Store size={16} /> 1. Магазин
          </legend>
          <Input name="storeName" label="Назва магазину *" placeholder="Напр. «Модний Квартал»" value={form.storeName} onChange={e => set('storeName', e.target.value)} error={errors.storeName} autoFocus />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input name="city" label="Місто / локація *" placeholder="Київ, ТРЦ «Ocean Plaza»" value={form.city} onChange={e => set('city', e.target.value)} error={errors.city} />
            <div className="space-y-1.5">
              <label htmlFor="currency" className="text-sm font-medium text-brand-text/80 ml-1">Валюта</label>
              <select
                id="currency"
                name="currency"
                value={form.currency}
                onChange={e => set('currency', e.target.value)}
                className="w-full px-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
              >
                {CURRENCIES.map(c => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="flex items-center gap-2 text-sm font-bold text-brand-accent-dark mb-3">
            <UserRound size={16} /> 2. Власник (адміністратор)
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input name="name" label="Ім’я та прізвище *" placeholder="Олена Коваль" value={form.name} onChange={e => set('name', e.target.value)} error={errors.name} autoComplete="name" />
            <Input name="login" label="Email або логін *" placeholder="olena@shop.ua" value={form.login} onChange={e => set('login', e.target.value)} error={errors.login} autoComplete="username" autoCapitalize="none" spellCheck={false} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <Input
                name="password"
                label={`Пароль * (від ${PASSWORD_MIN} символів)`}
                type={pwType}
                autoComplete="new-password"
                value={form.password}
                onChange={e => set('password', e.target.value)}
                error={errors.password}
                className="pr-11"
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
            <Input
              name="passwordConfirm"
              label="Підтвердження пароля *"
              type={pwType}
              autoComplete="new-password"
              value={form.passwordConfirm}
              onChange={e => set('passwordConfirm', e.target.value)}
              error={errors.passwordConfirm}
            />
          </div>
          <p className="text-xs text-brand-text/50 ml-1">Власник має повний доступ до всіх розділів. Дані зберігаються лише в цьому браузері.</p>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="flex items-center gap-2 text-sm font-bold text-brand-accent-dark mb-3">
            <ShieldCheck size={16} /> 3. Відновлення доступу
          </legend>
          <SecurityQuestionFields value={security} onChange={setSec} errors={{ custom: errors.securityCustom, answer: errors.securityAnswer }} idPrefix="reg-sq" />
          <p className="text-xs text-brand-text/50 ml-1">Після реєстрації ви також отримаєте ключ відновлення — його покажемо на наступному кроці.</p>
        </fieldset>

        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-primary-dark" checked={form.withDemoData} onChange={e => set('withDemoData', e.target.checked)} />
          <span>
            Заповнити демо-товарами, клієнтами та продажами
            <span className="block text-xs text-brand-text/50">Магазин і ваш обліковий запис не змінюються. Демо-дані можна завантажити або прибрати пізніше в «Налаштуваннях».</span>
          </span>
        </label>

        {fatal && <p className="text-sm text-red-600 text-center">{fatal}</p>}
        {errCount > 0 && (
          <p className="text-sm text-red-500 text-center" role="alert">
            Перевірте форму: {errCount === 1 ? '1 поле потребує' : `${errCount} поля потребують`} виправлення.
          </p>
        )}

        <Button type="submit" className="w-full py-3" isLoading={saving} disabled={saving}>
          Далі: ключ відновлення
        </Button>
      </form>
    </AuthLayout>
  );
};

export default RegisterPage;
