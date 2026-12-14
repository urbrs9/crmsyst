import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useStore } from '../../context/StoreContext';
import { initials } from '../../lib/auth';
import { NAV, groupContains, loadUiPrefs, saveUiPrefs, type NavGroup, type NavLeaf, type TabId } from '../../lib/navigation';

interface SidebarProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
}

const itemBase = 'flex items-center w-full rounded-xl transition-colors duration-150 text-left';
/** Active item: brand accent with a soft inner highlight and warm glow — the one raised element in the sidebar. */
const NAV_ACTIVE = 'bg-brand-primary text-brand-on-primary font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_4px_12px_-4px_color-mix(in_oklab,_var(--color-brand-primary-dark)_70%,_transparent)]';
const NAV_IDLE = 'text-brand-text/85 hover:text-brand-text hover:bg-brand-accent/12';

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
      className="fixed z-50 w-56 rounded-xl border border-brand-accent/20 bg-brand-card shadow-xl p-1.5"
      style={{ top, left }}
    >
      <div className="px-3 pt-1.5 pb-2 text-[11px] font-semibold uppercase tracking-wide text-brand-text/50">{group.label}</div>
      {group.children.map(c => (
        <button
          key={c.id}
          type="button"
          role="menuitem"
          aria-current={activeTab === c.id ? 'page' : undefined}
          onClick={() => onPick(c.id)}
          className={cn(itemBase, 'gap-3 px-3 py-2.5 text-sm', activeTab === c.id ? 'bg-brand-primary text-brand-on-primary' : 'text-brand-text hover:bg-brand-accent/10')}
        >
          <c.icon size={18} className={cn('shrink-0', activeTab === c.id ? 'text-brand-on-primary' : 'text-brand-accent-dark')} />
          <span className="truncate">{c.label}</span>
        </button>
      ))}
    </div>
  );
};

const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const { data, logout } = useStore();
  const [prefs] = useState(loadUiPrefs);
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
    return (
      <button
        key={item.id}
        type="button"
        title={isCollapsed ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        onClick={() => pick(item.id)}
        className={cn(
          itemBase,
          isCollapsed ? 'justify-center p-3' : nested ? 'gap-3 py-2 pl-3 pr-3 text-sm' : 'gap-3 p-3',
          active ? NAV_ACTIVE : NAV_IDLE
        )}
      >
        <item.icon size={nested ? 18 : 22} className={cn('shrink-0', active ? 'text-brand-on-primary' : 'text-brand-accent-dark')} />
        {!isCollapsed && <span className={cn('truncate', !nested && 'font-medium text-sm')}>{item.label}</span>}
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
          <group.icon size={22} className={cn('shrink-0', containsActive ? 'text-brand-on-primary' : 'text-brand-accent-dark')} />
          <ChevronRight size={10} className={cn('absolute right-1.5 bottom-1.5', containsActive ? 'text-brand-on-primary/80' : 'text-brand-text/40')} />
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
            'gap-3 p-3',
            // When folded, the header shows where the user is.
            containsActive && !open ? 'bg-brand-accent/18 text-brand-text font-semibold' : NAV_IDLE
          )}
        >
          <group.icon size={22} className="shrink-0 text-brand-accent-dark" />
          <span className="flex-1 truncate font-medium text-sm">{group.label}</span>
          <ChevronDown size={16} className={cn('shrink-0 text-brand-text/50 transition-transform', open ? 'rotate-0' : '-rotate-90')} />
        </button>
        {open && (
          <div id={`nav-group-${group.id}`} className="mt-1.5 ml-5 pl-2.5 border-l-2 border-brand-accent/25 space-y-1">
            {group.children.map(c => renderLeaf(c, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        'flex flex-col shrink-0 bg-brand-card/95 backdrop-blur border-r border-brand-accent/25 shadow-[1px_0_0_rgb(255_255_255/0.7),4px_0_24px_-12px_color-mix(in_oklab,_var(--color-shadow-ink)_12%,_transparent)] transition-[width] duration-300 h-screen sticky top-0 z-30',
        isCollapsed ? 'w-20' : 'w-64'
      )}
    >
      <div className={cn('px-4 py-5 border-b border-brand-accent/15 flex items-center', isCollapsed ? 'justify-center' : 'justify-between gap-2')}>
        {!isCollapsed && (
          <div className="flex flex-col min-w-0">
            <span className="font-extrabold text-lg tracking-[-0.025em] text-brand-accent-dark truncate">{data.store?.name || 'CRM POS'}</span>
            <span className="text-xs text-brand-text/60 truncate">{data.store?.city}</span>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={isCollapsed ? 'Розгорнути меню' : 'Згорнути меню'}
          className="p-1.5 rounded-xl border border-transparent hover:border-brand-accent/30 hover:bg-white text-brand-accent-dark shrink-0 transition-colors"
        >
          {isCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-3 space-y-1.5" aria-label="Головне меню">
        {NAV.map(entry => (entry.kind === 'group' ? renderGroup(entry) : renderLeaf(entry)))}
      </nav>

      <div className="p-3 border-t border-brand-accent/15">
        <div className={cn('flex items-center p-2.5 rounded-xl bg-white/70 border border-brand-accent/20 mb-2', isCollapsed ? 'justify-center' : 'gap-3')}>
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-primary to-brand-primary-dark text-brand-on-primary flex items-center justify-center font-bold text-xs shrink-0 ring-2 ring-white" title={isCollapsed ? data.currentUser?.name : undefined}>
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
          className={cn('flex items-center w-full px-2.5 py-2 text-brand-text/75 hover:bg-red-50 hover:text-red-600 rounded-xl transition-colors', isCollapsed ? 'justify-center' : 'gap-3')}
        >
          <LogOut size={20} />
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
