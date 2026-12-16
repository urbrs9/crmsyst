import React, { useEffect } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { dismissUpdate, installUpdate, startAutoUpdateChecks, useUpdater } from '../../lib/updater';

/** Corner card that offers a found update. The checking itself lives in lib/updater.ts. */
const UpdateBanner: React.FC = () => {
  const u = useUpdater();

  useEffect(() => startAutoUpdateChecks(), []);

  const busy = u.phase === 'downloading' || u.phase === 'installing';
  const installFailed = u.phase === 'error' && !!u.available;
  const show = !!u.available && (u.phase === 'available' || busy || installFailed) && (busy || u.dismissedVersion !== u.available.version);
  if (!show || !u.available) return null;

  return (
    <div role="status" className="fixed bottom-4 right-4 z-[60] w-[22rem] max-w-[calc(100vw-2rem)] card p-4 shadow-[var(--shadow-float)] animate-pop-in">
      <div className="flex items-start gap-3">
        <span className="size-9 shrink-0 rounded-full wine-surface flex items-center justify-center">
          <Download size={16} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">Доступне оновлення {u.available.version}</p>
          <p className="mt-0.5 text-xs text-brand-text/60">
            {u.phase === 'downloading'
              ? `Завантаження… ${Math.round(u.progress * 100)}%`
              : u.phase === 'installing'
                ? 'Встановлюємо, програма перезапуститься…'
                : 'Дані збережуться, програма перезапуститься сама.'}
          </p>
          {u.available.notes && !busy && <p className="mt-1.5 text-xs text-brand-text/70 line-clamp-4 whitespace-pre-line">{u.available.notes}</p>}
          {installFailed && <p className="mt-1.5 text-xs text-red-600">{u.error}</p>}
          {!busy && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={installUpdate} className="btn-primary !px-3.5 !py-1.5 text-xs inline-flex items-center gap-1.5">
                <RefreshCw size={13} /> {installFailed ? 'Спробувати ще раз' : 'Оновити зараз'}
              </button>
              <button type="button" onClick={dismissUpdate} className="px-3 py-1.5 rounded-full text-xs font-semibold text-brand-text/65 hover:bg-brand-accent/10">
                Пізніше
              </button>
            </div>
          )}
          {busy && (
            <div className="mt-2 h-1.5 rounded-full bg-brand-accent/20 overflow-hidden">
              <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${Math.round(u.progress * 100)}%` }} />
            </div>
          )}
        </div>
        {!busy && (
          <button type="button" onClick={dismissUpdate} aria-label="Закрити" className="text-brand-text/40 hover:text-brand-text">
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
};

export default UpdateBanner;
