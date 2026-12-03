import { useState, useCallback } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import Sidebar from './components/layout/Sidebar';
import InventoryPage from './pages/InventoryPage';
import DashboardPage from './pages/DashboardPage';
import ForecastsPage from './pages/ForecastsPage';
import CustomersPage from './pages/CustomersPage';
import SettingsPage from './pages/SettingsPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import type { InventoryPreset } from './lib/inventory';
import { loadUiPrefs, saveUiPrefs, type TabId } from './lib/navigation';

/** Main interface for the signed-in user. The active tab is restored after a page reload (F5). */
function MainShell() {
  const [activeTab, setActiveTab] = useState<TabId>(() => loadUiPrefs().tab);
  // Filters to pre-apply on the inventory page; the counter remounts it so a new preset always takes effect.
  const [inventoryPreset, setInventoryPreset] = useState<{ preset?: InventoryPreset; key: number }>({ key: 0 });

  const navigate = useCallback((tab: TabId, preset?: InventoryPreset) => {
    if (tab === 'inventory') setInventoryPreset(prev => ({ preset, key: prev.key + 1 }));
    setActiveTab(tab);
    saveUiPrefs({ tab });
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text flex">
      <Sidebar activeTab={activeTab} setActiveTab={tab => navigate(tab)} />
      <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 overflow-x-hidden">
        {activeTab === 'dashboard' && <DashboardPage onNavigate={navigate} />}
        {activeTab === 'forecasts' && <ForecastsPage onNavigate={navigate} />}
        {activeTab === 'inventory' && <InventoryPage key={inventoryPreset.key} preset={inventoryPreset.preset} />}
        {activeTab === 'customers' && <CustomersPage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}

/**
 * Auth routing is derived purely from stored state — no effects, no auto-login, no redirect loops:
 *   no store or no account → registration (store + owner in one form)
 *   registered, signed out → login
 *   signed in              → main interface
 */
function AppRouter() {
  const { data } = useStore();
  if (!data.store || !data.user) return <RegisterPage />;
  if (!data.currentUser) return <LoginPage />;
  return <MainShell key={data.currentUser.id} />;
}

export default function App() {
  return (
    <StoreProvider>
      <AppRouter />
    </StoreProvider>
  );
}
