import React, { useState } from 'react';
import { AlertTriangle, Database, KeyRound, Store, Trash2, UserRound } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useGuard } from '../hooks/useGuard';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { Saved, Section } from '../components/settings/Section';
import SecuritySection from '../components/settings/SecuritySection';
import BackupSection from '../components/settings/BackupSection';
import AppUpdateSection from '../components/settings/AppUpdateSection';
import PaymentSection from '../components/settings/PaymentSection';
import AppearanceSection from '../components/settings/AppearanceSection';
import { DEFAULT_GREETING } from '../lib/birthdays';
import { CURRENCIES, InsecureContextError, MAX_LOGIN_ATTEMPTS, normalizeLogin, validateLogin, validatePassword, verifyPassword } from '../lib/auth';

const num = (s: string) => Number(s.replace(',', '.'));

/* ---------------- Store profile ---------------- */

const StoreSection: React.FC = () => {
  const { data, updateStore } = useStore();
  const s = data.store!;
  const [f, setF] = useState({ name: s.name, city: s.city, address: s.address, currency: s.currency, taxRate: String(s.taxRate), commissionRate: String(s.commissionRate), greetingTemplate: s.greetingTemplate?.trim() ? s.greetingTemplate : DEFAULT_GREETING });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof f, string>>>({});
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof f, v: string) => {
    setF({ ...f, [k]: v });
    setSaved(false);
  };

  const submit = (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e: typeof errors = {};
    if (f.name.trim().length < 2) e.name = 'Назва має містити щонайменше 2 символи';
    if (!f.city.trim()) e.city = 'Вкажіть місто або локацію';
    if (!(num(f.taxRate) >= 0 && num(f.taxRate) <= 100)) e.taxRate = 'Від 0 до 100%';
    if (!(num(f.commissionRate) >= 0 && num(f.commissionRate) <= 20)) e.commissionRate = 'Від 0 до 20%';
    setErrors(e);
    if (Object.keys(e).length) return;
    updateStore({ name: f.name.trim(), city: f.city.trim(), address: f.address.trim(), currency: f.currency, taxRate: num(f.taxRate), commissionRate: num(f.commissionRate),
      // The default text isn't stored, so a later improvement of the default reaches this store too.
      greetingTemplate: f.greetingTemplate.trim() && f.greetingTemplate.trim() !== DEFAULT_GREETING ? f.greetingTemplate.trim() : undefined,
    });
    setSaved(true);
  };

  return (
    <Section icon={<Store size={18} className="text-brand-accent-dark" />} title="Магазин">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Назва магазину *" value={f.name} onChange={e => set('name', e.target.value)} error={errors.name} />
          <Input label="Місто / локація *" value={f.city} onChange={e => set('city', e.target.value)} error={errors.city} />
        </div>
        <Input label="Адреса" placeholder="необов’язково" value={f.address} onChange={e => set('address', e.target.value)} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="set-currency" className="text-sm font-medium text-brand-text/80 ml-1">Валюта</label>
            <select id="set-currency" value={f.currency} onChange={e => set('currency', e.target.value)} className="w-full px-4 py-2.5 bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30">
              {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
          </div>
          <Input label="Ставка ПДВ, %" type="number" min={0} max={100} value={f.taxRate} onChange={e => set('taxRate', e.target.value)} error={errors.taxRate} />
          <Input label="Комісія еквайрингу, %" type="number" min={0} max={20} step="0.1" value={f.commissionRate} onChange={e => set('commissionRate', e.target.value)} error={errors.commissionRate} />
        </div>
        <p className="text-xs text-brand-text/50">Комісія еквайрингу віднімається від оплат карткою та за QR-кодом у розрахунку чистого прибутку на дашборді (готівка й сертифікати — без комісії).</p>
        <div className="space-y-1.5">
          <label htmlFor="set-greeting" className="block text-[13px] font-semibold text-brand-text/75 ml-1">Привітання з днем народження</label>
          <textarea
            id="set-greeting"
            rows={3}
            value={f.greetingTemplate}
            onChange={e => set('greetingTemplate', e.target.value)}
            aria-describedby="set-greeting-hint"
            className="w-full px-4 py-2.5 bg-white border border-brand-accent/30 rounded-xl text-sm"
          />
          <div id="set-greeting-hint" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-brand-text/50 ml-1">
            <span>Кнопка «Привітати» в розділі «Клієнти → Дні народження» копіює цей текст. {'{ім’я}'} — ім’я клієнта, {'{магазин}'} — назва магазину.</span>
            {f.greetingTemplate.trim() !== DEFAULT_GREETING && (
              <button type="button" onClick={() => set('greetingTemplate', DEFAULT_GREETING)} className="font-semibold text-brand-wine-ink hover:underline">Повернути стандартний текст</button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit">Зберегти</Button>
          <Saved show={saved} />
        </div>
      </form>
    </Section>
  );
};

/* ---------------- Account ---------------- */

const AccountSection: React.FC = () => {
  const { data, updateUser, changePassword } = useStore();
  const user = data.user!;
  const [name, setName] = useState(user.name);
  const [login, setLogin] = useState(user.login);
  const [profileErr, setProfileErr] = useState<{ name?: string; login?: string }>({});
  const [profileSaved, setProfileSaved] = useState(false);

  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwErr, setPwErr] = useState<{ current?: string; pw?: string; pw2?: string }>({});
  const [pwSaved, setPwSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const guard = useGuard('login');

  const saveProfile = (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e: typeof profileErr = {};
    if (name.trim().length < 2) e.name = 'Ім’я має містити щонайменше 2 символи';
    const le = validateLogin(login);
    if (le) e.login = le;
    setProfileErr(e);
    if (Object.keys(e).length) return;
    updateUser({ name: name.trim(), login: normalizeLogin(login) });
    setProfileSaved(true);
  };

  const savePassword = async (ev: React.SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (busy) return;
    const e: typeof pwErr = {};
    if (!current) e.current = 'Введіть поточний пароль';
    const pe = validatePassword(pw);
    if (pe) e.pw = pe;
    else if (pw === current) e.pw = 'Новий пароль має відрізнятися від поточного';
    if (pw !== pw2) e.pw2 = 'Паролі не збігаються';
    if (!e.current) {
      // Shares the login brute-force counter: settings must not become a way around the lockout.
      if (guard.locked) e.current = `Забагато спроб. Спробуйте через ${guard.secondsLeft} с.`;
      else {
        setBusy(true);
        const ok = await verifyPassword(user, current);
        setBusy(false);
        if (ok) guard.success();
        else {
          const s = guard.fail();
          e.current = s.lockedUntil ? 'Забагато невдалих спроб — зачекайте 30 с.' : `Поточний пароль невірний. Залишилось спроб: ${MAX_LOGIN_ATTEMPTS - s.fails}.`;
        }
      }
    }
    setPwErr(e);
    if (Object.keys(e).length) return;
    try {
      await changePassword(pw); // re-encrypts the database key with the new password
    } catch (err) {
      setPwErr({ current: err instanceof InsecureContextError ? err.message : 'Не вдалося змінити пароль' });
      return;
    }
    setCurrent('');
    setPw('');
    setPw2('');
    setPwSaved(true);
  };

  return (
    <Section icon={<UserRound size={18} className="text-brand-accent-dark" />} title="Обліковий запис" description="Єдиний користувач системи — власник із повним доступом до всіх розділів.">
      <form onSubmit={saveProfile} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Ім’я та прізвище" value={name} onChange={e => { setName(e.target.value); setProfileSaved(false); }} error={profileErr.name} />
          <Input label="Email або логін для входу" value={login} autoCapitalize="none" spellCheck={false} onChange={e => { setLogin(e.target.value); setProfileSaved(false); }} error={profileErr.login} />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary">Зберегти профіль</Button>
          <Saved show={profileSaved} />
        </div>
      </form>

      <form onSubmit={savePassword} noValidate className="space-y-4 mt-8 pt-6 border-t border-brand-accent/15">
        <h3 className="flex items-center gap-2 text-sm font-bold"><KeyRound size={16} /> Змінити пароль</h3>
        {user.isDemo && <p className="text-xs text-amber-700">Зараз використовується демо-пароль. Після зміни підказка на екрані входу зникне.</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Поточний пароль" type="password" autoComplete="current-password" value={current} onChange={e => { setCurrent(e.target.value); setPwSaved(false); }} error={pwErr.current} />
          <Input label="Новий пароль" type="password" autoComplete="new-password" value={pw} onChange={e => { setPw(e.target.value); setPwSaved(false); }} error={pwErr.pw} />
          <Input label="Повторіть новий" type="password" autoComplete="new-password" value={pw2} onChange={e => { setPw2(e.target.value); setPwSaved(false); }} error={pwErr.pw2} />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" isLoading={busy} disabled={busy}>Змінити пароль</Button>
          <Saved show={pwSaved} text="Пароль змінено" />
        </div>
      </form>
    </Section>
  );
};

/* ---------------- Data ---------------- */

const DataSection: React.FC = () => {
  const { data, loadDemoCatalog, resetAll } = useStore();
  const [done, setDone] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const storeName = data.store?.name ?? '';
  const counts = `${data.products.length} товарів, ${data.customers.length} клієнтів, ${data.sales.length} чеків`;

  const loadDemo = () => {
    const hasData = data.products.length + data.customers.length + data.sales.length > 0;
    if (!hasData || window.confirm(`Замінити поточні дані (${counts}) демо-товарами, клієнтами та продажами? Магазин і обліковий запис залишаться без змін.`)) {
      loadDemoCatalog();
      setDone(true);
    }
  };

  return (
    <Section icon={<Database size={18} className="text-brand-accent-dark" />} title="Дані" description={`Усі дані зберігаються на цьому комп’ютері в зашифрованому вигляді. Зараз: ${counts}.`}>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-brand-accent/5">
          <div>
            <div className="font-semibold text-sm">Демо-дані</div>
            <div className="text-xs text-brand-text/55">5 товарів, 5 клієнтів і ~2 місяці продажів — щоб побачити склад, клієнтів і дашборд у дії.</div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Saved show={done} text="Завантажено" />
            <Button variant="outline" onClick={loadDemo}>Завантажити демо-дані</Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-red-200 bg-red-50/60">
          <div>
            <div className="font-semibold text-sm text-red-700">Видалити магазин і всі дані</div>
            <div className="text-xs text-red-700/70">Магазин, обліковий запис, товари, клієнти й чеки. Після цього відкриється реєстрація нового магазину.</div>
          </div>
          <Button variant="danger" className="shrink-0" onClick={() => setResetOpen(true)}>
            <Trash2 size={16} className="mr-2" /> Видалити все
          </Button>
        </div>
      </div>

      <Modal isOpen={resetOpen} onClose={() => { setResetOpen(false); setConfirm(''); }} title="Видалити магазин?" className="max-w-md">
        <div className="space-y-4 text-sm">
          <div className="flex gap-3 p-3 rounded-xl border border-red-200 bg-red-50 text-red-800">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <div>Буде безповоротно видалено «{storeName}» і всі дані: {counts}.</div>
          </div>
          <Input label="Для підтвердження введіть назву магазину" placeholder={storeName} value={confirm} onChange={e => setConfirm(e.target.value)} />
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => { setResetOpen(false); setConfirm(''); }}>Скасувати</Button>
            <Button variant="danger" className="flex-1" disabled={confirm.trim() !== storeName.trim()} onClick={resetAll}>Видалити все</Button>
          </div>
        </div>
      </Modal>
    </Section>
  );
};

const SettingsPage: React.FC = () => (
  <div className="max-w-4xl mx-auto space-y-6">
    <div>
      <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-[-0.025em] text-brand-text">Налаштування</h1>
      <p className="text-sm text-brand-text/50">Магазин, обліковий запис і дані</p>
    </div>
    <StoreSection />
    <PaymentSection />
    <AppearanceSection />
    <AccountSection />
    <SecuritySection />
    <BackupSection />
    <AppUpdateSection />
    <DataSection />
  </div>
);

export default SettingsPage;
