import { useEffect, useState } from 'react';
import type { AppData } from '../types/store';
import { files } from './storage';
import { openText, sealText, sha256Hex } from './crypto';

/**
 * Product photos live outside the main database: one encrypted file per photo ("photos/<sha256>.json").
 * The database only keeps a short reference "vault-photo:<sha256>", so saving a price change never rewrites
 * megabytes of images — this is what keeps 500+ products fast on an older laptop.
 * Identical photos are stored once (the file name is the content hash).
 */

export const PHOTO_REF = 'vault-photo:';
const dir = 'photos';

let photoKey: CryptoKey | null = null;
const cache = new Map<string, string>(); // id → data URL
const known = new Set<string>(); // ids already on disk

/** Called by the store on unlock (key) and on logout (null). */
export function setPhotoKey(key: CryptoKey | null) {
  photoKey = key;
  cache.clear();
  known.clear();
}

const isRef = (src: string) => src.startsWith(PHOTO_REF);
const idOf = (ref: string) => ref.slice(PHOTO_REF.length);

async function putPhoto(dataUrl: string): Promise<string> {
  if (!photoKey) throw new Error('locked');
  const id = (await sha256Hex(new TextEncoder().encode(dataUrl))).slice(0, 40);
  if (!known.has(id)) {
    await files().write(`${dir}/${id}.json`, JSON.stringify(await sealText(photoKey, dataUrl)));
    known.add(id);
  }
  cache.set(id, dataUrl);
  return PHOTO_REF + id;
}

export async function loadPhoto(ref: string): Promise<string | null> {
  if (!isRef(ref)) return ref;
  const id = idOf(ref);
  const hit = cache.get(id);
  if (hit) return hit;
  if (!photoKey) return null;
  try {
    const text = await files().read(`${dir}/${id}.json`);
    if (!text) return null;
    const url = await openText(photoKey, JSON.parse(text));
    cache.set(id, url);
    known.add(id);
    return url;
  } catch {
    return null;
  }
}

/** Moves inline (data:) photos into photo files. Returns the same object when nothing changed. */
export async function externalizePhotos(data: AppData): Promise<AppData> {
  if (!photoKey || !data.products.some(p => p.photos.some(s => s.startsWith('data:')))) return data;
  const products = await Promise.all(
    data.products.map(async p =>
      p.photos.some(s => s.startsWith('data:')) ? { ...p, photos: await Promise.all(p.photos.map(s => (s.startsWith('data:') ? putPhoto(s) : s))) } : p
    )
  );
  return { ...data, products };
}

/** For backup files: references → embedded images, so a backup is complete on its own. */
export async function inlinePhotos(data: AppData): Promise<AppData> {
  const products = await Promise.all(
    data.products.map(async p => ({ ...p, photos: (await Promise.all(p.photos.map(loadPhoto))).filter((s): s is string => !!s) }))
  );
  return { ...data, products };
}

/** Deletes photo files no product refers to any more (after deleting products or photos). */
export async function prunePhotos(data: AppData): Promise<void> {
  const used = new Set(data.products.flatMap(p => p.photos.filter(isRef).map(idOf)));
  const fs = files();
  for (const name of await fs.list(dir)) {
    const id = name.replace(/\.json$/, '');
    if (used.has(id)) known.add(id);
    else await fs.remove(`${dir}/${name}`);
  }
}

/** Resolves a photo reference for an <img>. Plain URLs and data URLs pass through unchanged. */
export function usePhotoSrc(src: string | undefined): string | undefined {
  const [resolved, setResolved] = useState<{ src?: string; url?: string }>({});
  useEffect(() => {
    if (!src || !isRef(src)) return;
    let alive = true;
    loadPhoto(src).then(url => alive && setResolved({ src, url: url ?? undefined }));
    return () => {
      alive = false;
    };
  }, [src]);
  if (!src || !isRef(src)) return src;
  return resolved.src === src ? resolved.url : cache.get(idOf(src));
}
