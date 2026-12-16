import React, { useEffect, useState } from 'react';
import { MonitorCheck, MonitorX } from 'lucide-react';
import Button from '../ui/Button';
import { REMEMBER_DAYS, forgetDevice, rememberStatus, saveRememberChoice, type RememberStatus } from '../../lib/remember';

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

/** Settings → Security: shows whether this computer opens without a password, and lets the owner forget it. */
const RememberDevice: React.FC = () => {
  const [status, setStatus] = useState<RememberStatus | null | undefined>(undefined);
  const [forgotten, setForgotten] = useState(false);

  useEffect(() => {
    let alive = true;
    rememberStatus().then(s => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

  const forget = async () => {
    await forgetDevice();
    saveRememberChoice(false);
    setStatus(null);
    setForgotten(true);
  };

  return (
    <div className="mt-6 pt-5 border-t border-brand-accent/15">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        {status ? <MonitorCheck size={16} /> : <MonitorX size={16} />} Запам'ятовування входу
      </h3>
      {status === undefined ? (
        <p className="text-xs text-brand-text/55 mt-1">Перевіряємо…</p>
      ) : status ? (
        <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-green-200 bg-green-50/60 text-sm">
          <span>
            Цей комп'ютер запам'ятовано: програма відкривається без пароля до <b>{dateFmt.format(status.expiresAt)}</b>. Строк подовжується з кожним
            запуском.
          </span>
          <Button size="sm" variant="secondary" className="shrink-0" onClick={forget}>
            Забути цей комп'ютер
          </Button>
        </div>
      ) : (
        <p className="text-xs text-brand-text/55 mt-1">
          {forgotten ? 'Готово: наступного разу програма попросить логін і пароль. ' : 'Вимкнено. '}
          Щоб увімкнути, поставте галочку «Запам'ятати мене» на екрані входу — програма відкриватиметься без пароля {REMEMBER_DAYS} днів. Кнопка «Вийти»
          вимикає запам'ятовування.
        </p>
      )}
    </div>
  );
};

export default RememberDevice;
