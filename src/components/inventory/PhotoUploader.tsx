import React, { useState } from 'react';
import { Camera, Link2, Star, X, ZoomIn } from 'lucide-react';
import { MAX_PHOTOS } from '../../lib/inventory';
import { cn } from '../../lib/utils';
import PhotoImg from '../ui/PhotoImg';

interface PhotoUploaderProps {
  /** photos[0] is the main photo. */
  photos: string[];
  onChange: (photos: string[]) => void;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // raw upload limit before compression
const MAX_DIMENSION = 800; // px — plenty for a product card and labels, ~40–70 KB per photo

/** Reads an image file and downsizes it to a WebP data URL (JPEG where WebP isn't supported). */
function fileToCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('decode'));
      img.onload = () => {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(src);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.8);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function isValidImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const PhotoUploader: React.FC<PhotoUploaderProps> = ({ photos, onChange }) => {
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<string[]>([]);

  const remaining = MAX_PHOTOS - photos.length;

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = Array.from(input.files ?? []);
    input.value = ''; // allow re-selecting the same file
    if (files.length === 0) return;
    setError(null);

    const images = files.filter(f => f.type.startsWith('image/'));
    const tooBig = images.filter(f => f.size > MAX_FILE_SIZE);
    const valid = images.filter(f => f.size <= MAX_FILE_SIZE).slice(0, remaining);

    const problems: string[] = [];
    if (images.length < files.length) problems.push('деякі файли не є зображеннями');
    if (tooBig.length) problems.push(`файли більше 10 МБ пропущено (${tooBig.length})`);
    if (images.length - tooBig.length > remaining) problems.push(`максимум ${MAX_PHOTOS} фото — зайві пропущено`);

    if (valid.length) {
      setIsLoading(true);
      const results = await Promise.allSettled(valid.map(fileToCompressedDataUrl));
      setIsLoading(false);
      const ok = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
      if (ok.length < valid.length) problems.push('деякі файли не вдалося прочитати');
      onChange([...photos, ...ok].slice(0, MAX_PHOTOS));
    }
    if (problems.length) setError(problems.join('; ') + '.');
  };

  const addUrl = () => {
    const value = urlInput.trim();
    if (!value) return;
    if (!isValidImageUrl(value)) return setError('Введіть коректне посилання, що починається з http:// або https://');
    if (photos.includes(value)) return setError('Це фото вже додано.');
    if (remaining <= 0) return setError(`Можна додати не більше ${MAX_PHOTOS} фото.`);
    setError(null);
    onChange([...photos, value]);
    setUrlInput('');
  };

  const removePhoto = (index: number) => onChange(photos.filter((_, i) => i !== index));

  const makeMain = (index: number) => {
    if (index === 0) return;
    const next = [...photos];
    const [picked] = next.splice(index, 1);
    onChange([picked, ...next]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <label className="text-sm font-medium text-brand-text/80 ml-1">Фото товару</label>
        <span className="text-xs text-brand-text/50">
          {photos.length} / {MAX_PHOTOS} · перше фото — головне
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        {photos.map((photo, index) => {
          const broken = brokenUrls.includes(photo);
          return (
            <div
              key={photo.slice(0, 64) + index}
              className={cn(
                'relative w-24 h-24 rounded-xl overflow-hidden group border-2 bg-brand-accent/10',
                index === 0 ? 'border-brand-accent-dark' : 'border-transparent'
              )}
            >
              {broken ? (
                <div className="w-full h-full flex items-center justify-center text-[10px] text-red-500 text-center p-1">
                  Не вдалося завантажити
                </div>
              ) : (
                <PhotoImg
                  src={photo}
                  alt={`Фото ${index + 1}`}
                  className="w-full h-full object-cover"
                  onError={() => setBrokenUrls(prev => (prev.includes(photo) ? prev : [...prev, photo]))}
                />
              )}
              {index === 0 && (
                <span className="absolute bottom-0 inset-x-0 bg-brand-accent-dark/90 text-brand-on-primary text-[10px] font-semibold text-center py-0.5">
                  Головне
                </span>
              )}
              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center gap-1">
                {!broken && (
                  <button type="button" title="Переглянути" onClick={() => setPreview(photo)} className="p-1.5 bg-white/90 rounded-full text-brand-text hover:bg-white">
                    <ZoomIn size={14} />
                  </button>
                )}
                {index !== 0 && (
                  <button type="button" title="Зробити головним" onClick={() => makeMain(index)} className="p-1.5 bg-white/90 rounded-full text-amber-500 hover:bg-white">
                    <Star size={14} />
                  </button>
                )}
              </div>
              <button
                type="button"
                title="Видалити фото"
                onClick={() => removePhoto(index)}
                className="absolute top-1 right-1 p-1 bg-red-500 text-brand-on-primary rounded-full opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        {remaining > 0 && (
          <label
            className={cn(
              'w-24 h-24 rounded-xl border-2 border-dashed border-brand-accent/30 flex flex-col items-center justify-center cursor-pointer hover:border-brand-accent/60 hover:bg-brand-accent/5 transition-all',
              isLoading && 'opacity-60 pointer-events-none'
            )}
          >
            {isLoading ? (
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-accent-dark border-t-transparent" />
            ) : (
              <Camera size={24} className="text-brand-accent-dark" />
            )}
            <span className="text-[10px] mt-1 text-brand-accent-dark font-medium">{isLoading ? 'Обробка…' : 'Файл'}</span>
            <input type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />
          </label>
        )}
      </div>

      {remaining > 0 && (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-text/40" />
            <input
              type="url"
              value={urlInput}
              onChange={e => setUrlInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addUrl();
                }
              }}
              placeholder="https://… посилання на фото"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-brand-accent/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent/30"
            />
          </div>
          <button
            type="button"
            onClick={addUrl}
            className="px-3 py-2 text-sm rounded-xl border border-brand-accent/50 text-brand-accent-dark hover:bg-brand-accent/10"
          >
            Додати URL
          </button>
        </div>
      )}

      {error && <p className="text-xs text-red-500 ml-1">{error}</p>}

      {preview && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-6" onClick={() => setPreview(null)}>
          <PhotoImg src={preview} alt="Перегляд" className="max-w-full max-h-full rounded-xl shadow-2xl" />
          <button type="button" className="absolute top-4 right-4 p-2 bg-white rounded-full" onClick={() => setPreview(null)}>
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
};

export default PhotoUploader;
