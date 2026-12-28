import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { AppData, Customer, PaymentPart, Product, Sale, StoreProfile, UserAccount } from '../types/store';
import { DEMO_PASSWORD, createDemoCatalog, createDemoWorkspace, generateDemoSales } from '../lib/demoData';
import { STORAGE_KEY, createEmptyData, parseStoredData } from '../lib/persistence';
import { hashPassword, hashRecoveryKey, normalizeLogin, toSessionUser, verifyPassword } from '../lib/auth';
import {
  createVault, deleteVault, flushVault, lockedView, readVault, saveVault, setVaultPassword, setVaultRecoveryKey, unlockWithPassword,
  unlockWithDataKey, unlockWithRecoveryKey, type VaultFile, type VaultSession,
} from '../lib/vault';
import { extendRemember, forgetDevice, rememberDevice, rememberedDataKey } from '../lib/remember';
import { externalizePhotos, prunePhotos, setPhotoKey } from '../lib/photos';
import { setDefaultCurrency } from '../lib/utils';
import { isSessionLocked, setSessionLocked } from '../lib/security';
import { applyRefund, applySale, type NewSaleLine, type RefundLine } from '../lib/sales';
import { applyCertificateSale, applyCertificateVoid, type CertResult, type NewCertificate } from '../lib/certificates';

export type { NewSaleLine, RefundLine };
export type SaleResult = { ok: true; sale: Sale } | { ok: false; error: string };

export interface RegisterStoreInput {
  store: StoreProfile;
  user: UserAccount;
  /** Pre-fill the new store with demo products, customers and sales. */
  withDemoData: boolean;
  /** Plain password and recovery key: used only to encrypt the database, never stored. */
  password: string;
  recoveryKey: string;
}

/**
 * loading — reading the database file
 * none    — nothing registered yet → registration
 * locked  — encrypted database on disk, nobody signed in → login
 * legacy  — unencrypted data from an older version → login converts it into an encrypted database
 * open    — signed in; every change is encrypted and saved automatically
 */
export type VaultState = 'loading' | 'none' | 'locked' | 'legacy' | 'open';

interface StoreContextType {
  data: AppData;
  vault: VaultState;
  /** The encrypted database has a recovery key (forgot-password is possible). */
  canRecover: boolean;
  /* ---- auth / onboarding ---- */
  /** Creates the store, owner account and encrypted database, and signs the owner in. */
  registerStore: (input: RegisterStoreInput) => Promise<void>;
  /** Opens a ready demo workspace (demo store + demo user signed in). */
  openDemoWorkspace: () => Promise<void>;
  /**
   * Checks login + password by decrypting the database. 'bad' = wrong login or password.
   * `remember`: keep this device signed in (see lib/remember.ts); false forgets it.
   */
  signIn: (login: string, password: string, remember?: boolean) => Promise<'ok' | 'bad'>;
  /** Forgot password: the recovery key decrypts the database and a new password is set. false = wrong key. */
  recoverWithKey: (recoveryKey: string, newPassword: string) => Promise<boolean>;
  /** Replaces a legacy plain password / weak hash with a SHA-256 hash after a successful login. */
  migratePasswordHash: (passwordHash: string) => void;
  /** Replaces the store data with a validated backup. The current account and its password stay. */
  restoreBackup: (data: AppData) => void;
  /** Saves, then closes the session: the data key is dropped from memory. */
  logout: () => Promise<void>;
  /** Deletes everything (store, account, data, photos) → the app returns to registration. */
  resetAll: () => Promise<void>;
  /* ---- settings ---- */
  updateStore: (patch: Partial<Omit<StoreProfile, 'id'>>) => void;
  /** Name and login. */
  updateUser: (patch: Partial<Pick<UserAccount, 'name' | 'login'>>) => void;
  /** New password: re-encrypts the database key with it. The caller verifies the current password. */
  changePassword: (newPassword: string) => Promise<void>;
  /** New recovery key: the previous one stops working. */
  setRecoveryKey: (recoveryKey: string) => Promise<void>;
  /** Replaces products, customers and sales with demo ones; the store and account are kept. */
  loadDemoCatalog: () => void;
  /** Replaces sales history with generated demo sales for the current products and customers. */
  seedDemoSales: () => void;
  /* ---- inventory ---- */
  addProduct: (product: Product) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  /* ---- customers ---- */
  addCustomer: (customer: Customer) => void;
  updateCustomer: (customer: Customer) => void;
  /** Deletes a customer and unlinks them from past sales (the sales themselves stay). */
  deleteCustomer: (id: string) => void;
  /* ---- sales (POS integration point) ---- */
  /** Records a sale. `soldAt` lets past sales be entered (defaults to now; future times are refused). */
  /** `payments` must add up to the sale total (see lib/payments.ts). */
  addSale: (lines: NewSaleLine[], payments: PaymentPart[], customerId?: string, soldAt?: number) => SaleResult;
  refundSale: (saleId: string, lines?: RefundLine[]) => { ok: boolean; error?: string };
  /* ---- gift certificates ---- */
  /** Sells a certificate (prepayment, not revenue). */
  sellCertificate: (input: NewCertificate) => CertResult;
  /** Voids an active certificate with a reason. */
  voidCertificate: (id: string, reason: string) => CertResult;
  /** Set when the last save to disk failed. */
  storageError: string | null;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

/** Unencrypted data left by an older version in the browser (only in development builds). */
function readLegacy(): AppData | null {
  try {
    const d = parseStoredData(localStorage.getItem(STORAGE_KEY));
    return d.store && d.user ? { ...d, currentUser: null } : null;
  } catch {
    return null;
  }
}

const SAVE_DELAY_MS = 250;

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AppData>(createEmptyData);
  const [vault, setVault] = useState<VaultState>('loading');
  const [storageError, setStorageError] = useState<string | null>(null);
  const [canRecover, setCanRecover] = useState(false);
  const session = useRef<VaultSession | null>(null);
  const file = useRef<VaultFile | null>(null);

  // Idempotent: formatCurrency() everywhere follows the store's currency.
  setDefaultCurrency(data.store?.currency);

  /* ---- autosave: encrypt and write shortly after every change ---- */
  useEffect(() => {
    if (vault !== 'open' || !session.current) return;
    const s = session.current;
    const t = window.setTimeout(async () => {
      try {
        const withFiles = await externalizePhotos(data);
        if (withFiles !== data) {
          setData(withFiles); // photos moved to files → this effect runs again and saves the small database
          return;
        }
        await saveVault(s, data);
        file.current = s.file;
        setStorageError(null);
      } catch {
        setStorageError('Не вдалося зберегти дані на диск. Перевірте вільне місце і не закривайте програму.');
      }
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [data, vault]);

  const openWith = useCallback((s: VaultSession, next: AppData) => {
    session.current = s;
    file.current = s.file;
    setPhotoKey(s.dataKey);
    setSessionLocked(false);
    setData({ ...next, currentUser: next.user ? toSessionUser(next.user) : null });
    setVault('open');
  }, []);

  /* ---- startup: find the database ---- */
  useEffect(() => {
    let alive = true;
    readVault()
      .then(async found => {
        if (!alive) return;
        if (found) {
          file.current = found;
          setCanRecover(Boolean(found.recovery));
          // "Remember me": open the database with the key kept on this device, skipping the login screen.
          const raw = await rememberedDataKey(found);
          const opened = raw ? await unlockWithDataKey(found, raw) : null;
          if (!alive) return;
          if (opened) {
            const wasLocked = isSessionLocked(); // closed while the screen was locked → still ask for the password
            openWith(opened.session, opened.data);
            if (wasLocked) setSessionLocked(true);
            extendRemember().catch(() => undefined);
            prunePhotos(opened.data).catch(() => undefined);
            return;
          }
          if (raw) await forgetDevice(); // key no longer fits (database replaced) → forget it
          setData(lockedView(found.meta));
          setVault('locked');
          return;
        }
        const legacy = readLegacy();
        if (legacy) {
          setData(legacy);
          setVault('legacy');
        } else setVault('none');
      })
      .catch(() => {
        if (!alive) return;
        setStorageError('Не вдалося прочитати файл даних.');
        setVault('none');
      });
    return () => {
      alive = false;
    };
  }, [openWith]);

  /* ---- auth / onboarding ---- */

  const registerStore = useCallback(
    async ({ store, user, withDemoData, password, recoveryKey }: RegisterStoreInput) => {
      const catalog = withDemoData ? createDemoCatalog(user.id) : { products: [], customers: [], sales: [], certificates: [] };
      const next: AppData = { store, user, currentUser: null, ...catalog, sessions: [] };
      const s = await createVault(next, password, recoveryKey);
      localStorage.removeItem(STORAGE_KEY);
      openWith(s, next);
    },
    [openWith]
  );

  const openDemoWorkspace = useCallback(async () => {
    const next = await createDemoWorkspace();
    const s = await createVault(next, DEMO_PASSWORD, null);
    localStorage.removeItem(STORAGE_KEY);
    openWith(s, next);
  }, [openWith]);

  const signIn = useCallback(
    async (login: string, password: string, remember = false): Promise<'ok' | 'bad'> => {
      const keep = (s: VaultSession) => (remember ? rememberDevice(s) : forgetDevice()).catch(() => undefined);
      if (vault === 'legacy') {
        // Older unencrypted data: check the old way, then convert it into an encrypted database.
        const legacy = readLegacy();
        if (!legacy?.user || normalizeLogin(login) !== legacy.user.login || !(await verifyPassword(legacy.user, password))) return 'bad';
        const user = { ...legacy.user, passwordHash: await hashPassword(password, legacy.user.id), legacyPassword: undefined };
        const next = { ...legacy, user };
        const s = await createVault(next, password, null); // no recovery key yet → Settings asks to create one
        localStorage.removeItem(STORAGE_KEY);
        openWith(s, next);
        await keep(s);
        return 'ok';
      }
      const f = file.current;
      if (!f || normalizeLogin(login) !== f.meta.user.login) {
        await new Promise(r => setTimeout(r, 400)); // same timing as a wrong password
        return 'bad';
      }
      const opened = await unlockWithPassword(f, password);
      if (!opened) return 'bad';
      openWith(opened.session, opened.data);
      await keep(opened.session);
      prunePhotos(opened.data).catch(() => undefined);
      return 'ok';
    },
    [vault, openWith]
  );

  const recoverWithKey = useCallback(
    async (recoveryKey: string, newPassword: string) => {
      const f = file.current;
      if (!f) return false;
      const opened = await unlockWithRecoveryKey(f, recoveryKey);
      if (!opened) return false;
      await forgetDevice(); // a new password starts a fresh sign-in; "Remember me" can be ticked again at login
      await setVaultPassword(opened.session, newPassword);
      const user = opened.data.user ? { ...opened.data.user, passwordHash: await hashPassword(newPassword, opened.data.user.id), legacyPassword: undefined } : null;
      openWith(opened.session, { ...opened.data, user });
      return true;
    },
    [openWith]
  );

  const migratePasswordHash = useCallback((passwordHash: string) => {
    setData(prev => (prev.user ? { ...prev, user: { ...prev.user, passwordHash, legacyPassword: undefined } } : prev));
  }, []);

  const restoreBackup = useCallback((next: AppData) => {
    setData(prev => ({
      ...next,
      // The vault is locked with the current password: keep the current account and its credentials.
      user: prev.user,
      currentUser: prev.currentUser,
      store: next.store ? { ...next.store, id: prev.store?.id ?? next.store.id } : prev.store,
    }));
  }, []);

  const logout = useCallback(async () => {
    const s = session.current;
    setSessionLocked(false);
    await forgetDevice(); // "Вийти" signs out of this device for real
    if (s) {
      try {
        await saveVault(s, data);
        file.current = s.file;
      } catch {
        /* the last autosave is on disk; nothing else to do */
      }
    }
    await flushVault();
    session.current = null;
    setPhotoKey(null);
    const f = file.current;
    setCanRecover(Boolean(f?.recovery));
    setData(f ? lockedView(f.meta) : createEmptyData());
    setVault(f ? 'locked' : 'none');
  }, [data]);

  const resetAll = useCallback(async () => {
    await forgetDevice();
    session.current = null;
    setPhotoKey(null);
    setSessionLocked(false);
    await deleteVault();
    localStorage.removeItem(STORAGE_KEY);
    file.current = null;
    setData(createEmptyData());
    setVault('none');
  }, []);

  /* ---- settings ---- */

  const updateStore = useCallback((patch: Partial<Omit<StoreProfile, 'id'>>) => {
    setData(prev => (prev.store ? { ...prev, store: { ...prev.store, ...patch } } : prev));
  }, []);

  const updateUser = useCallback((patch: Partial<Pick<UserAccount, 'name' | 'login'>>) => {
    setData(prev => {
      if (!prev.user) return prev;
      const user: UserAccount = { ...prev.user, ...patch };
      return { ...prev, user, currentUser: prev.currentUser ? toSessionUser(user) : null };
    });
  }, []);

  const changePassword = useCallback(async (newPassword: string) => {
    const s = session.current;
    if (!s || !data.user) throw new Error('locked');
    const passwordHash = await hashPassword(newPassword, data.user.id);
    await setVaultPassword(s, newPassword);
    setData(prev => (prev.user ? { ...prev, user: { ...prev.user, passwordHash, legacyPassword: undefined, isDemo: false } } : prev));
  }, [data.user]);

  const setRecoveryKey = useCallback(async (recoveryKey: string) => {
    const s = session.current;
    if (!s || !data.user) throw new Error('locked');
    const recoveryKeyHash = await hashRecoveryKey(recoveryKey, data.user.id);
    await setVaultRecoveryKey(s, recoveryKey);
    setData(prev => (prev.user ? { ...prev, user: { ...prev.user, recoveryKeyHash, recoveryKeyCreatedAt: Date.now() } } : prev));
  }, [data.user]);

  const loadDemoCatalog = useCallback(() => {
    setData(prev => ({ ...prev, ...createDemoCatalog(prev.user?.id) }));
  }, []);

  const seedDemoSales = useCallback(() => {
    // New sales history: certificates linked to old sales can't stay used by sales that no longer exist.
    setData(prev => ({ ...prev, sales: generateDemoSales(prev.products, prev.customers.map(c => c.id), prev.user?.id), certificates: prev.certificates.filter(c => c.status !== 'used') }));
  }, []);

  /* ---- inventory ---- */

  const addProduct = useCallback((product: Product) => {
    setData(prev => ({ ...prev, products: [product, ...prev.products] }));
  }, []);

  const updateProduct = useCallback((product: Product) => {
    setData(prev => ({ ...prev, products: prev.products.map(p => (p.id === product.id ? product : p)) }));
  }, []);

  const deleteProduct = useCallback((id: string) => {
    setData(prev => ({ ...prev, products: prev.products.filter(p => p.id !== id) }));
  }, []);

  /* ---- customers ---- */

  const addCustomer = useCallback((customer: Customer) => {
    setData(prev => ({ ...prev, customers: [customer, ...prev.customers] }));
  }, []);

  const updateCustomer = useCallback((customer: Customer) => {
    setData(prev => ({ ...prev, customers: prev.customers.map(c => (c.id === customer.id ? customer : c)) }));
  }, []);

  const deleteCustomer = useCallback((id: string) => {
    setData(prev => ({
      ...prev,
      customers: prev.customers.filter(c => c.id !== id),
      sales: prev.sales.map(s => (s.customerId === id ? { ...s, customerId: undefined } : s)),
      certificates: prev.certificates.map(c => (c.customerId === id ? { ...c, customerId: undefined } : c)),
    }));
  }, []);

  /* ---- sales ---- */

  // Validation runs on the latest rendered data so the caller gets an immediate result;
  // the state update re-applies the same pure function to `prev` to stay correct under batching.
  const addSale = useCallback(
    (lines: NewSaleLine[], payments: PaymentPart[], customerId?: string, soldAt?: number): SaleResult => {
      const now = Date.now();
      if (soldAt !== undefined && (!Number.isFinite(soldAt) || soldAt > now + 60_000)) {
        return { ok: false, error: 'Дата продажу не може бути в майбутньому' };
      }
      const ts = soldAt ?? now;
      const check = applySale(data, lines, payments, ts, customerId);
      if (!check.ok) return check;
      setData(prev => {
        const r = applySale(prev, lines, payments, ts, customerId, { id: check.sale.id, orderNumber: check.sale.orderNumber });
        return r.ok ? r.data : prev;
      });
      return { ok: true, sale: check.sale };
    },
    [data]
  );

  /* ---- gift certificates ---- */

  const sellCertificate = useCallback(
    (input: NewCertificate): CertResult => {
      const ts = Date.now();
      const check = applyCertificateSale(data, input, ts);
      if (!check.ok) return check;
      setData(prev => {
        const r = applyCertificateSale(prev, input, ts, check.certificate.id);
        return r.ok ? r.data : prev;
      });
      return check;
    },
    [data]
  );

  const voidCertificate = useCallback(
    (id: string, reason: string): CertResult => {
      const ts = Date.now();
      const check = applyCertificateVoid(data, id, reason, ts);
      if (!check.ok) return check;
      setData(prev => {
        const r = applyCertificateVoid(prev, id, reason, ts);
        return r.ok ? r.data : prev;
      });
      return check;
    },
    [data]
  );

  const refundSale = useCallback(
    (saleId: string, lines?: RefundLine[]) => {
      const ts = Date.now();
      const check = applyRefund(data, saleId, lines, ts);
      if (!check.ok) return { ok: false, error: check.error };
      setData(prev => {
        const r = applyRefund(prev, saleId, lines, ts);
        return r.ok ? r.data : prev;
      });
      return { ok: true };
    },
    [data]
  );

  return (
    <StoreContext.Provider
      value={{
        data,
        vault,
        canRecover,
        registerStore,
        openDemoWorkspace,
        signIn,
        recoverWithKey,
        migratePasswordHash,
        restoreBackup,
        logout,
        resetAll,
        updateStore,
        updateUser,
        changePassword,
        setRecoveryKey,
        loadDemoCatalog,
        seedDemoSales,
        addProduct,
        updateProduct,
        deleteProduct,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addSale,
        refundSale,
        sellCertificate,
        voidCertificate,
        storageError,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
