import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { isDesktop } from '../../lib/storage';
import { flushVault } from '../../lib/vault';

type Found = { version: string; notes?: string; install: (onProgress: (p: number) => void) => Promise<void> };

/** Checks GitHub for a newer signed release on startup (desktop only) and offers a one-click update. */
async function checkForUpdate(): Promise<Found | null> {
  const { check } = await import('@tauri-apps/plugin-updater');
  const update = await check();
  if (!update) return null;
  return {
    version: update.version,
    notes: update.body,
    install: async onProgress => {
      let total = 0;
      let done = 0;
      await update.downloadAndInstall(e => {
        if (e.event === 'Started') total = e.data.contentLength ?? 0;
        if (e.event === 'Progress') {
          done += e.data.chunkLength;
          if (total) onProgress(Math.min(1, done / total));
        }
      });
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    },
  };
}

const UpdateBanner: React.FC = () => {
  const [found, setFound] = useState<Found | null>(null);
  const [hidden, setHidden] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    let alive = true;
    const run = () => checkForUpdate().then(u => alive && u && setFound(u)).catch(() => undefined); // offline → try later
    const first = window.setTimeout(run, 5_000);
    const every = window.setInterval(run, 6 * 60 * 60 * 1000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, []);

  if (!found || hidden) return null;

  const install = async () => {
    setError(null);
    setProgress(0);
    try {
      await flushVault(); // every change is on disk before the installer closes the app
      await found.install(setProgress);
    } catch {
      setProgress(null);
      setError('Не вдалося завантажити оновлення. Перевірте інтернет і спробуйте ще раз.');
    }
  };

  return (
    <div role="status" className="fixed bottom-4 right-4 z-[60] w-[22rem] max-w-[calc(100vw-2rem)] card p-4 shadow-[var(--shadow-float)] animate-pop-in">
      <div className="flex items-start gap-3">
        <span className="size-9 shrink-0 rounded-full wine-surface flex items-center justify-center">
          <Download size={16} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">Доступне оновлення {found.version}</p>
          <p className="mt-0.5 text-xs text-brand-text/60">
            {progress === null ? 'Дані збережуться, програма перезапуститься сама.' : progress < 1 ? `Завантаження… ${Math.round(progress * 100)}%` : 'Встановлюємо…'}
          </p>
          {found.notes && progress === null && <p className="mt-1.5 text-xs text-brand-text/70 line-clamp-3 whitespace-pre-line">{found.notes}</p>}
          {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
          {progress === null && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={install} className="btn-primary !px-3.5 !py-1.5 text-xs inline-flex items-center gap-1.5">
                <RefreshCw size={13} /> Оновити зараз
              </button>
              <button type="button" onClick={() => setHidden(true)} className="px-3 py-1.5 rounded-full text-xs font-semibold text-brand-text/65 hover:bg-brand-accent/10">
                Пізніше
              </button>
            </div>
          )}
          {progress !== null && (
            <div className="mt-2 h-1.5 rounded-full bg-brand-accent/20 overflow-hidden">
              <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
            </div>
          )}
        </div>
        {progress === null && (
          <button type="button" onClick={() => setHidden(true)} aria-label="Закрити" className="text-brand-text/40 hover:text-brand-text">
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
};

export default UpdateBanner;
