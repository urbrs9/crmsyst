import { useState, useCallback, useEffect } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import Sidebar from './components/layout/Sidebar';
import Header from './components/layout/Header';
import LockScreen from './components/auth/LockScreen';
import { useIdleLock } from './hooks/useIdleLock';
import { useSecurityPrefs } from './hooks/useSecurityPrefs';
import { isSessionLocked, setSessionLocked } from './lib/security';
import InventoryPage from './pages/InventoryPage';
import DashboardPage from './pages/DashboardPage';
import ForecastsPage from './pages/ForecastsPage';
import CustomersPage from './pages/CustomersPage';
import SettingsPage from './pages/SettingsPage';
import InstructionsPage from './pages/InstructionsPage';
import SalesPage from './pages/SalesPage';
import CertificatesPage from './pages/CertificatesPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import UpdateBanner from './components/layout/UpdateBanner';
import type { InventoryPreset } from './lib/inventory';
import { loadUiPrefs, saveUiPrefs, type TabId } from './lib/navigation';

/** Main interface for the signed-in user. The active tab is restored after a page reload (F5). */
function MainShell() {
  const [activeTab, setActiveTab] = useState<TabId>(() => loadUiPrefs().tab);
  // The lock survives F5. While locked the app stays mounted (POS cart, open forms) but is inert.
  const [locked, setLocked] = useState(isSessionLocked);
  const prefs = useSecurityPrefs();

  const lock = useCallback(() => {
    setSessionLocked(true);
    setLocked(true);
  }, []);
  const unlock = useCallback(() => {
    setSessionLocked(false);
    setLocked(false);
  }, []);

  useIdleLock(prefs.autoLockMinutes * 60_000, !locked && prefs.autoLockMinutes > 0, lock);

  // Locking/unlocking in another tab applies here too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'crm_session_locked') setLocked(e.newValue === '1');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // Filters to pre-apply on the inventory page; the counter remounts it so a new preset always takes effect.
  const [inventoryPreset, setInventoryPreset] = useState<{ preset?: InventoryPreset; key: number }>({ key: 0 });

  const navigate = useCallback((tab: TabId, preset?: InventoryPreset) => {
    if (tab === 'inventory') setInventoryPreset(prev => ({ preset, key: prev.key + 1 }));
    setActiveTab(tab);
    saveUiPrefs({ tab });
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <>
    <div className="min-h-screen bg-brand-bg text-brand-text flex" inert={locked} aria-hidden={locked || undefined}>
      <Sidebar activeTab={activeTab} setActiveTab={tab => navigate(tab)} />
      <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 overflow-x-hidden">
        <Header activeTab={activeTab} onLock={lock} onNavigate={navigate} />
        {activeTab === 'dashboard' && <DashboardPage onNavigate={navigate} />}
        {activeTab === 'forecasts' && <ForecastsPage onNavigate={navigate} />}
        {activeTab === 'sales' && <SalesPage />}
        {activeTab === 'certificates' && <CertificatesPage />}
        {activeTab === 'inventory' && <InventoryPage key={inventoryPreset.key} preset={inventoryPreset.preset} />}
        {activeTab === 'customers' && <CustomersPage />}
        {activeTab === 'settings' && <SettingsPage />}
        {activeTab === 'help' && <InstructionsPage onNavigate={navigate} />}
      </main>
    </div>
    {locked && <LockScreen onUnlock={unlock} />}
    </>
  );
}

/**
 * Auth routing is derived purely from stored state — no effects, no auto-login, no redirect loops:
 *   no store or no account → registration (store + owner in one form)
 *   registered, signed out → login
 *   signed in              → main interface
 */
function AppRouter() {
  const { data, vault } = useStore();
  if (vault === 'loading') return <div className="min-h-screen bg-brand-bg" aria-busy="true" />;
  if (vault === 'none' || !data.store || !data.user) return <RegisterPage />;
  if (!data.currentUser) return <LoginPage />;
  return <MainShell key={data.currentUser.id} />;
}

export default function App() {
  return (
    <StoreProvider>
      <AppRouter />
      <UpdateBanner />
    </StoreProvider>
  );
}
