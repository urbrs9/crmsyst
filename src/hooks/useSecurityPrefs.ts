import { useEffect, useState } from 'react';
import { loadSecurityPrefs, type SecurityPrefs } from '../lib/security';

/** Security prefs that update live when Settings (same tab) or another tab changes them. */
export function useSecurityPrefs(): SecurityPrefs {
  const [prefs, setPrefs] = useState<SecurityPrefs>(loadSecurityPrefs);
  useEffect(() => {
    const refresh = () => setPrefs(loadSecurityPrefs());
    const onStorage = (e: StorageEvent) => e.key === 'crm_security_prefs' && refresh();
    window.addEventListener('crm-security-prefs', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('crm-security-prefs', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return prefs;
}
