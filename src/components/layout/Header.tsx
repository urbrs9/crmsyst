import React from 'react';
import { DatabaseBackup, Lock, Timer } from 'lucide-react';
import { useSecurityPrefs } from '../../hooks/useSecurityPrefs';
import { AUTO_LOCK_LABEL, BACKUP_WARN_DAYS, backupStatus } from '../../lib/security';
import { tabTitle, type TabId } from '../../lib/navigation';
import { cn } from '../../lib/utils';
import { THEMES, setTheme, useTheme } from '../../lib/theme';

interface HeaderProps {
  activeTab: TabId;
  onLock: () => void;
  onNavigate: (tab: TabId) => void;
}

/** Top bar: current section, backup reminder, auto-lock state and the quick-lock button. */
const Header: React.FC<HeaderProps> = ({ activeTab, onLock, onNavigate }) => {
  const prefs = useSecurityPrefs();
  const backup = backupStatus(prefs.lastBackupAt);
  const theme = useTheme();

  return (
    <header className="sticky top-0 z-20 -mx-3 sm:-mx-6 lg:-mx-8 -mt-3 sm:-mt-6 lg:-mt-8 mb-4 sm:mb-6 px-3 sm:px-6 lg:px-8 py-2.5 bg-brand-bg/75 backdrop-blur-md backdrop-saturate-150 border-b border-brand-accent/20">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-brand-text/55 truncate">{tabTitle(activeTab)}</span>
        <div className="flex items-center gap-2 shrink-0">
          {backup.level !== 'ok' && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              title={backup.level === 'never' ? 'Резервну копію ще не створено' : `Останній бекап ${backup.days} дн. тому`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
            >
              <DatabaseBackup size={14} />
              <span className="hidden sm:inline">{backup.level === 'never' ? 'Немає бекапу' : `Бекап > ${BACKUP_WARN_DAYS} дн.`}</span>
            </button>
          )}
          <span
            className={cn('hidden md:inline-flex items-center gap-1 text-xs', prefs.autoLockMinutes ? 'text-brand-text/55' : 'text-brand-text/35')}
            title="Автоблокування при бездіяльності (налаштовується в «Налаштуваннях»)"
          >
            <Timer size={13} /> {prefs.autoLockMinutes ? `Автоблок: ${AUTO_LOCK_LABEL[prefs.autoLockMinutes]}` : 'Автоблок вимкнено'}
          </span>
          <div role="radiogroup" aria-label="Тема оформлення" className="inline-flex items-center p-0.5 rounded-xl border border-brand-accent/30 bg-brand-card/80">
            {THEMES.map(t => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={theme === t.id}
                onClick={() => setTheme(t.id)}
                title={`Тема: ${t.label}`}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[0.6rem] text-xs font-semibold transition-colors',
                  theme === t.id ? 'bg-brand-primary text-white shadow-sm' : 'text-brand-text/60 hover:text-brand-text hover:bg-brand-accent/10'
                )}
              >
                <span className="size-2.5 rounded-full ring-1 ring-white/70" style={{ background: theme === t.id ? "#fff" : t.swatch }} />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onLock}
            title="Заблокувати екран (дані й кошик зберігаються)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold bg-brand-card/80 border border-brand-accent/35 shadow-[0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_5%,_transparent)] hover:border-brand-accent-dark/60 hover:bg-brand-card transition-colors"
          >
            <Lock size={15} /> <span className="hidden sm:inline">Заблокувати</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
