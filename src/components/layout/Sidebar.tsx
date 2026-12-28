import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../context/StoreContext';
import { initials } from '../../lib/auth';
import BirthdayBadge from '../customers/BirthdayBadge';
import { birthdayBadgeTitle, todaysBirthdays } from '../../lib/birthdays';
import { useToday } from '../../hooks/useToday';
import { NAV, groupContains, loadUiPrefs, saveUiPrefs, type NavGroup, type NavLeaf, type TabId } from '../../lib/navigation';

interface SidebarProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
}

const itemBase = 'flex items-center w-full rounded-2xl transition-[background-color,color,box-shadow] duration-150 text-left';
/** Active item: a white pill floating on the glass, icon in wine — as in the reference. */
const NAV_ACTIVE = 'bg-white/95 text-brand-text font-semibold shadow-[0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_8%,_transparent),0_6px_16px_-8px_color-mix(in_oklab,_var(--color-shadow-ink)_30%,_transparent)]';
const NAV_IDLE = 'text-brand-text/80 hover:text-brand-text hover:bg-white/40';
const ICON_ACTIVE = 'text-brand-wine-ink';
const ICON_IDLE = 'text-brand-accent-dark';

/** Flyout sub-menu for a group while the sidebar is collapsed (fixed-positioned, so the nav's overflow can't clip it). */
const Flyout: React.FC<{
  group: NavGroup; top: number; left: number; activeTab: TabId; onPick: (t: TabId) => void; onClose: () => void;
}> = ({ group, top, left, activeTab, onPick, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // The trigger button toggles the flyout itself; closing here would make it reopen on click.
      if (target.closest?.('[data-flyout-trigger]')) return;
      if (ref.current && !ref.current.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={group.label}
      className="fixed z-50 w-56 rounded-2xl glass-panel p-1.5"
      style={{ top, left }}
    >
      <div className="px-3 pt-1.5 pb-2 text-xs font-semibold text-brand-text/50">{group.label}</div>
      {group.children.map(c => (
        <button
          key={c.id}
          type="button"
          role="menuitem"
          aria-current={activeTab === c.id ? 'page' : undefined}
          onClick={() => onPick(c.id)}
          className={cn(itemBase, 'gap-3 px-3 py-2.5 text-sm', activeTab === c.id ? NAV_ACTIVE : 'text-brand-text hover:bg-brand-accent/10')}
        >
          <c.icon size={18} className={cn('shrink-0', activeTab === c.id ? ICON_ACTIVE : ICON_IDLE)} />
          <span className="truncate">{c.label}</span>
        </button>
      ))}
    </div>
  );
};

const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const { data, logout } = useStore();
  const [prefs] = useState(loadUiPrefs);
  const today = useToday();
  const birthdays = useMemo(() => todaysBirthdays(data.customers, today).length, [data.customers, today]);
  /** Counter shown next to a menu item (only «Клієнти» has one: today's birthdays). */
  const badgeOf = (id: TabId) => (id === 'customers' ? birthdays : 0);
  // Narrow screens start collapsed (icons only) unless the user chose otherwise before.
  const [isCollapsed, setIsCollapsed] = useState(() => prefs.sidebarCollapsed ?? (typeof window !== 'undefined' && window.innerWidth < 1024));
  const [folded, setFolded] = useState<string[]>(prefs.foldedGroups);
  const [flyout, setFlyout] = useState<{ group: NavGroup; top: number; left: number } | null>(null);
  // Stable, so the flyout's listeners subscribe once per opening.
  const closeFlyout = useCallback(() => setFlyout(null), []);

  const toggleCollapsed = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    setFlyout(null);
    saveUiPrefs({ sidebarCollapsed: next });
  };

  const toggleGroup = (id: string) => {
    const next = folded.includes(id) ? folded.filter(g => g !== id) : [...folded, id];
    setFolded(next);
    saveUiPrefs({ foldedGroups: next });
  };

  const openFlyout = (group: NavGroup, el: HTMLElement) => {
    if (flyout?.group.id === group.id) return setFlyout(null);
    const r = el.getBoundingClientRect();
    const height = 48 + group.children.length * 44;
    setFlyout({ group, left: r.right + 8, top: Math.max(8, Math.min(r.top, window.innerHeight - height - 8)) });
  };

  const pick = (tab: TabId) => {
    setFlyout(null);
    setActiveTab(tab);
  };

  const renderLeaf = (item: NavLeaf, nested = false) => {
    const active = activeTab === item.id;
    const badge = badgeOf(item.id);
    const badgeTitle = badge ? birthdayBadgeTitle(badge) : undefined;
    return (
      <button
        key={item.id}
        type="button"
        title={isCollapsed ? (badgeTitle ? `${item.label}. ${badgeTitle}` : item.label) : badgeTitle}
        aria-current={active ? 'page' : undefined}
        onClick={() => pick(item.id)}
        className={cn(
          itemBase,
          isCollapsed ? 'justify-center p-3' : nested ? 'gap-3 py-2 pl-3 pr-3 text-sm' : 'gap-3 px-3 py-2.5',
          active ? NAV_ACTIVE : NAV_IDLE
        )}
      >
        <span className="relative shrink-0 flex">
          <item.icon size={nested ? 17 : 20} strokeWidth={active ? 2.2 : 1.8} className={cn('shrink-0', active ? ICON_ACTIVE : ICON_IDLE)} />
          {isCollapsed && <BirthdayBadge dot count={badge} className="-top-2 -right-2.5" />}
        </span>
        {!isCollapsed && <span className={cn('truncate', !nested && 'font-medium text-sm')}>{item.label}</span>}
        {!isCollapsed && <BirthdayBadge count={badge} className="ml-auto" />}
      </button>
    );
  };

  const renderGroup = (group: NavGroup) => {
    const containsActive = groupContains(group, activeTab);
    const open = !folded.includes(group.id);
    if (isCollapsed) {
      return (
        <button
          key={group.id}
          type="button"
          title={group.label}
          data-flyout-trigger
          aria-haspopup="menu"
          aria-expanded={flyout?.group.id === group.id}
          onClick={e => openFlyout(group, e.currentTarget)}
          className={cn(
            itemBase,
            'justify-center p-3 relative',
            containsActive ? NAV_ACTIVE : NAV_IDLE
          )}
        >
          <group.icon size={20} strokeWidth={1.8} className={cn('shrink-0', containsActive ? ICON_ACTIVE : ICON_IDLE)} />
          <ChevronRight size={10} className="absolute right-1.5 bottom-1.5 text-brand-text/40" />
        </button>
      );
    }
    return (
      <div key={group.id}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`nav-group-${group.id}`}
          onClick={() => toggleGroup(group.id)}
          className={cn(
            itemBase,
            'gap-3 px-3 py-2.5',
            // When folded, the header shows where the user is.
            containsActive && !open ? NAV_ACTIVE : NAV_IDLE
          )}
        >
          <group.icon size={20} strokeWidth={1.8} className={cn('shrink-0', containsActive && !open ? ICON_ACTIVE : ICON_IDLE)} />
          <span className="flex-1 truncate font-medium text-sm">{group.label}</span>
          <ChevronDown size={16} className={cn('shrink-0 text-brand-text/50 transition-transform', open ? 'rotate-0' : '-rotate-90')} />
        </button>
        {open && (
          <div id={`nav-group-${group.id}`} className="mt-1 ml-[1.35rem] pl-2.5 border-l border-brand-accent/30 space-y-1">
            {group.children.map(c => renderLeaf(c, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        'sidebar-panel flex flex-col shrink-0 m-2 sm:m-3 mr-0 sm:mr-0 rounded-[1.75rem] transition-[width] duration-300 h-[calc(100vh-1rem)] sm:h-[calc(100vh-1.5rem)] sticky top-2 sm:top-3 z-30',
        isCollapsed ? 'w-20' : 'w-64'
      )}
    >
      <div className={cn('px-3 pt-4 pb-3 flex items-center', isCollapsed ? 'flex-col gap-3' : 'gap-3')}>
        <div className="wine-surface size-10 rounded-2xl flex items-center justify-center font-extrabold text-base shrink-0" aria-hidden>
          {(data.store?.name || 'C').trim().charAt(0).toUpperCase()}
        </div>
        {!isCollapsed && (
          <div className="flex flex-col min-w-0 flex-1">
            <span className="font-bold text-[0.95rem] leading-tight tracking-[-0.02em] text-brand-text truncate">{data.store?.name || 'Lavka'}</span>
            <span className="text-xs text-brand-text/55 truncate">{data.store?.city || 'Мій магазин'}</span>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={isCollapsed ? 'Розгорнути меню' : 'Згорнути меню'}
          className="p-1.5 rounded-xl hover:bg-white/60 text-brand-text/50 hover:text-brand-text shrink-0 transition-colors"
        >
          {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden pb-4 px-3 space-y-1" aria-label="Головне меню">
        {NAV.map(entry => (
          <React.Fragment key={entry.id}>
            {entry.section &&
              (isCollapsed ? (
                <div className="mx-auto my-3 h-px w-8 bg-brand-accent/30" aria-hidden />
              ) : (
                <div className="px-3 pt-4 pb-1.5 text-[11px] font-semibold text-brand-text/50">{entry.section}</div>
              ))}
            {entry.kind === 'group' ? renderGroup(entry) : renderLeaf(entry)}
          </React.Fragment>
        ))}
      </nav>

      <div className="p-3">
        <div className={cn('flex items-center p-2.5 rounded-2xl bg-white/55 border border-white/70 mb-1.5', isCollapsed ? 'justify-center' : 'gap-3')}>
          <div className="w-9 h-9 rounded-full wine-surface flex items-center justify-center font-bold text-xs shrink-0 ring-2 ring-white" title={isCollapsed ? data.currentUser?.name : undefined}>
            {initials(data.currentUser?.name ?? '')}
          </div>
          {!isCollapsed && (
            <div className="flex flex-col overflow-hidden">
              <span className="text-xs font-semibold truncate">{data.currentUser?.name}</span>
              <span className="text-[10px] text-brand-text/60 truncate">{data.currentUser?.login} · власник</span>
            </div>
          )}
        </div>
        <button
          type="button"
          title="Вийти (дані магазину збережуться)"
          onClick={logout}
          className={cn('flex items-center w-full px-3 py-2 text-brand-text/70 hover:bg-red-50/80 hover:text-red-600 rounded-2xl transition-colors', isCollapsed ? 'justify-center' : 'gap-3')}
        >
          <LogOut size={18} />
          {!isCollapsed && <span className="text-sm font-medium">Вийти</span>}
        </button>
      </div>

      {flyout && isCollapsed && (
        <Flyout group={flyout.group} top={flyout.top} left={flyout.left} activeTab={activeTab} onPick={pick} onClose={closeFlyout} />
      )}
    </aside>
  );
};

export default Sidebar;
