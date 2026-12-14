/**
 * Where the app keeps its files.
 *   Desktop (Tauri): real files in the app's data folder (%APPDATA%\com.crmsyst.app on Windows),
 *                    written atomically by the Rust side, with the previous copy kept as *.bak.
 *   Browser (npm run dev): IndexedDB, so development works without the desktop shell.
 * Names are relative paths like "vault.json" or "photos/ab12….json".
 */
export interface FileBackend {
  kind: 'desktop' | 'browser';
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** File names (without folder) inside a folder, e.g. list("photos"). */
  list(dir: string): Promise<string[]>;
  /** Human-readable location, shown in Settings. */
  location(): Promise<string>;
}

export const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/* ---------------- Desktop ---------------- */

function desktopBackend(): FileBackend {
  const call = async <T>(cmd: string, args: Record<string, unknown> = {}) => {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(cmd, args);
  };
  return {
    kind: 'desktop',
    read: name => call<string | null>('store_read', { name }),
    write: (name, text) => call<void>('store_write', { name, contents: text }),
    remove: name => call<void>('store_remove', { name }),
    list: dir => call<string[]>('store_list', { dir }),
    location: () => call<string>('store_location'),
  };
}

/* ---------------- Browser (IndexedDB) ---------------- */

const DB_NAME = 'crmsyst';
const DB_STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(DB_STORE, mode);
        const req = run(t.objectStore(DB_STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        t.onerror = () => {
          db.close();
          reject(t.error);
        };
      })
  );
}

function browserBackend(): FileBackend {
  return {
    kind: 'browser',
    read: async name => ((await tx('readonly', s => s.get(name))) as string | undefined) ?? null,
    write: async (name, text) => {
      // Keep the previous copy, like the desktop side does.
      const prev = (await tx('readonly', s => s.get(name))) as string | undefined;
      if (prev !== undefined && !name.startsWith('photos/')) await tx('readwrite', s => s.put(prev, `${name}.bak`));
      await tx('readwrite', s => s.put(text, name));
    },
    remove: async name => {
      await tx('readwrite', s => s.delete(name));
    },
    list: async dir => {
      const keys = (await tx('readonly', s => s.getAllKeys())) as string[];
      const prefix = `${dir}/`;
      return keys.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
    },
    location: async () => 'Сховище браузера (режим розробки)',
  };
}

let backend: FileBackend | null = null;
export function files(): FileBackend {
  backend ??= isDesktop() ? desktopBackend() : browserBackend();
  return backend;
}
