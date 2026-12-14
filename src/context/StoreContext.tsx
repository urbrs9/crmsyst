import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { AppData, Customer, PaymentType, Product, Sale, StoreProfile, UserAccount } from '../types/store';
import { createDemoCatalog, createDemoWorkspace, generateDemoSales } from '../lib/demoData';
import { STORAGE_KEY, createEmptyData, loadData } from '../lib/persistence';
import { toSessionUser } from '../lib/auth';
import { setDefaultCurrency } from '../lib/utils';
import { setSessionLocked } from '../lib/security';
import { applyRefund, applySale, type NewSaleLine, type RefundLine } from '../lib/sales';

export type { NewSaleLine, RefundLine };
export type SaleResult = { ok: true; sale: Sale } | { ok: false; error: string };

export interface RegisterStoreInput {
  store: StoreProfile;
  user: UserAccount;
  /** Pre-fill the new store with demo products, customers and sales. */
  withDemoData: boolean;
}

interface StoreContextType {
  data: AppData;
  /* ---- auth / onboarding ---- */
  /** Creates the store and owner account (replacing anything stored), and signs the owner in. */
  registerStore: (input: RegisterStoreInput) => void;
  /** Opens a ready demo workspace (demo store + demo user signed in). */
  openDemoWorkspace: () => Promise<void>;
  /** Replaces a legacy plain password / weak hash with a SHA-256 hash after a successful login. */
  migratePasswordHash: (passwordHash: string) => void;
  /** Replaces the whole database with a validated backup. The session survives only for the same account. */
  restoreBackup: (data: AppData) => void;
  /** Starts a session for the registered user. Credentials must be verified by the caller. */
  signIn: () => void;
  /** Clears the session only; store, user, products, customers and sales stay in localStorage. */
  logout: () => void;
  /** Deletes everything (store, account, data) → the app returns to registration. */
  resetAll: () => void;
  /* ---- settings ---- */
  updateStore: (patch: Partial<Omit<StoreProfile, 'id'>>) => void;
  /**
   * Updates the account. A new passwordHash drops any legacy password and the demo flag;
   * a new recoveryKeyHash stamps recoveryKeyCreatedAt.
   */
  updateUser: (patch: Partial<Pick<UserAccount, 'name' | 'login' | 'passwordHash' | 'securityQuestion' | 'securityAnswerHash' | 'recoveryKeyHash'>>) => void;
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
  addSale: (lines: NewSaleLine[], paymentType: PaymentType, customerId?: string) => SaleResult;
  refundSale: (saleId: string, lines?: RefundLine[]) => { ok: boolean; error?: string };
  /** Set when the last write to localStorage failed (e.g. quota exceeded by photos). */
  storageError: string | null;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AppData>(loadData);
  const [storageError, setStorageError] = useState<string | null>(null);

  // Idempotent: formatCurrency() everywhere follows the store's currency.
  setDefaultCurrency(data.store?.currency);

  // Another tab (e.g. POS in a second window) changed the data → adopt it, so every screen updates live.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setData(loadData());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    // Mirrors the outcome of the external write into state; React bails out when the value is unchanged.
    let error: string | null = null;
    try {
      const json = JSON.stringify(data);
      // Skip identical writes (also prevents echo loops between tabs).
      if (localStorage.getItem(STORAGE_KEY) !== json) localStorage.setItem(STORAGE_KEY, json);
    } catch {
      error =
        'Не вдалося зберегти дані в браузері: перевищено ліміт сховища. Зменште кількість фото або використовуйте посилання (URL) замість файлів.';
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageError(error);
  }, [data]);

  /* ---- auth / onboarding ---- */

  const registerStore = useCallback(({ store, user, withDemoData }: RegisterStoreInput) => {
    setSessionLocked(false);
    const catalog = withDemoData ? createDemoCatalog(user.id) : { products: [], customers: [], sales: [] };
    setData({ store, user, currentUser: toSessionUser(user), ...catalog, sessions: [] });
  }, []);

  const openDemoWorkspace = useCallback(async () => setData(await createDemoWorkspace()), []);

  const migratePasswordHash = useCallback((passwordHash: string) => {
    setData(prev => (prev.user ? { ...prev, user: { ...prev.user, passwordHash, legacyPassword: undefined } } : prev));
  }, []);

  const restoreBackup = useCallback((next: AppData) => {
    setData(prev => ({
      ...next,
      currentUser: prev.currentUser && next.user && prev.currentUser.id === next.user.id ? toSessionUser(next.user) : null,
    }));
  }, []);

  // A fresh login, a logout or a reset always starts unlocked.
  const signIn = useCallback(() => {
    setSessionLocked(false);
    setData(prev => (prev.user ? { ...prev, currentUser: toSessionUser(prev.user) } : prev));
  }, []);

  const logout = useCallback(() => {
    setSessionLocked(false);
    setData(prev => ({ ...prev, currentUser: null }));
  }, []);

  const resetAll = useCallback(() => {
    setSessionLocked(false);
    setData(createEmptyData());
  }, []);

  /* ---- settings ---- */

  const updateStore = useCallback((patch: Partial<Omit<StoreProfile, 'id'>>) => {
    setData(prev => (prev.store ? { ...prev, store: { ...prev.store, ...patch } } : prev));
  }, []);

  const updateUser = useCallback((patch: Partial<Pick<UserAccount, 'name' | 'login' | 'passwordHash' | 'securityQuestion' | 'securityAnswerHash' | 'recoveryKeyHash'>>) => {
    setData(prev => {
      if (!prev.user) return prev;
      // A new password hash replaces any legacy/demo plain password.
      const user: UserAccount = {
        ...prev.user,
        ...patch,
        ...(patch.passwordHash ? { legacyPassword: undefined, isDemo: false } : {}),
        ...(patch.recoveryKeyHash ? { recoveryKeyCreatedAt: Date.now() } : {}),
      };
      return { ...prev, user, currentUser: prev.currentUser ? toSessionUser(user) : null };
    });
  }, []);

  const loadDemoCatalog = useCallback(() => {
    setData(prev => ({ ...prev, ...createDemoCatalog(prev.user?.id) }));
  }, []);

  const seedDemoSales = useCallback(() => {
    setData(prev => ({ ...prev, sales: generateDemoSales(prev.products, prev.customers.map(c => c.id), prev.user?.id) }));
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
    }));
  }, []);

  /* ---- sales ---- */

  // Validation runs on the latest rendered data so the caller gets an immediate result;
  // the state update re-applies the same pure function to `prev` to stay correct under batching.
  const addSale = useCallback(
    (lines: NewSaleLine[], paymentType: PaymentType, customerId?: string): SaleResult => {
      const ts = Date.now();
      const check = applySale(data, lines, paymentType, ts, customerId);
      if (!check.ok) return check;
      setData(prev => {
        const r = applySale(prev, lines, paymentType, ts, customerId);
        return r.ok ? { ...r.data, sales: [...prev.sales, { ...r.sale, id: check.sale.id, orderNumber: check.sale.orderNumber }] } : prev;
      });
      return { ok: true, sale: check.sale };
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
        registerStore,
        openDemoWorkspace,
        migratePasswordHash,
        restoreBackup,
        signIn,
        logout,
        resetAll,
        updateStore,
        updateUser,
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
