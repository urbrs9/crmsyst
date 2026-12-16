import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, MonitorDown, RefreshCw } from 'lucide-react';
import Button from '../ui/Button';
import { Section } from './Section';
import { isDesktop } from '../../lib/storage';
import { checkForUpdates, installUpdate, loadCurrentVersion, useUpdater } from '../../lib/updater';
import { cn } from '../../lib/utils';

const timeFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Settings → «Програма»: installed version, update status and a manual "check now". */
const AppUpdateSection: React.FC = () => {
  const u = useUpdater();
  const desktop = isDesktop();

  useEffect(() => {
    loadCurrentVersion();
  }, []);

  const checking = u.phase === 'checking';
  const busy = u.phase === 'downloading' || u.phase === 'installing';

  let status: { tone: 'ok' | 'info' | 'error'; text: string } | null = null;
  if (!desktop) status = { tone: 'info', text: 'Оновлення встановлюються лише в програмі для Windows. Зараз відкрито веб-версію.' };
  else if (checking) status = { tone: 'info', text: 'Перевіряємо…' };
  else if (u.phase === 'none') status = { tone: 'ok', text: 'У вас остання версія.' };
  else if (u.available && (u.phase === 'available' || busy)) status = { tone: 'info', text: `Доступна версія ${u.available.version}.` };
  else if (u.phase === 'error' && u.error) status = { tone: 'error', text: u.error };

  return (
    <Section id="app" icon={<MonitorDown size={18} className="text-brand-accent-dark" />} title="Програма" description="Версія Lavka та оновлення.">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <dl className="text-sm space-y-0.5">
          <div>
            <dt className="inline text-brand-text/60">Встановлена версія: </dt>
            <dd className="inline font-semibold tabular-nums">{desktop ? (u.currentVersion ?? '…') : 'веб-версія'}</dd>
          </div>
          {desktop && (
            <div>
              <dt className="inline text-brand-text/60">Остання перевірка: </dt>
              <dd className="inline">{u.lastCheckedAt ? timeFmt.format(u.lastCheckedAt) : 'ще не було'}</dd>
            </div>
          )}
        </dl>
        {desktop && (
          <div className="flex gap-2 shrink-0">
            {u.available && !busy && (u.phase === 'available' || u.phase === 'error') && (
              <Button onClick={installUpdate}>
                <Download size={15} className="mr-1.5" /> Оновити до {u.available.version}
              </Button>
            )}
            <Button variant="secondary" onClick={checkForUpdates} disabled={checking || busy}>
              {checking ? <Loader2 size={15} className="mr-1.5 animate-spin" /> : <RefreshCw size={15} className="mr-1.5" />}
              Перевірити оновлення
            </Button>
          </div>
        )}
      </div>

      {status && (
        <p
          role={status.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'mt-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm',
            status.tone === 'ok' && 'bg-green-50 border-green-200 text-green-800',
            status.tone === 'info' && 'bg-brand-accent/10 border-brand-accent/25',
            status.tone === 'error' && 'bg-red-50 border-red-200 text-red-700'
          )}
        >
          {status.tone === 'ok' ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : status.tone === 'error' ? <AlertTriangle size={16} className="shrink-0 mt-0.5" /> : null}
          <span>{status.text}</span>
        </p>
      )}
      {desktop && (
        <p className="mt-3 text-xs text-brand-text/50">Програма сама перевіряє оновлення під час запуску, кожні 30 хвилин і коли ви повертаєтеся у вікно.</p>
      )}
    </Section>
  );
};

export default AppUpdateSection;
