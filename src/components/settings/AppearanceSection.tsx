import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Palette as PaletteIcon, RotateCcw, Wand2 } from 'lucide-react';
import Button from '../ui/Button';
import { Saved, Section } from './Section';
import { Segmented } from '../dashboard/widgets';
import { THEMES, setTheme, useTheme, type ThemeId } from '../../lib/theme';
import {
  COLOR_FIELDS, DEFAULT_COLORS, MIN_CONTRAST, PRESETS, SWATCHES, contrastIssues, fullPalette, normalizeHex, previewCustomColors,
  revertCustomColors, saveCustomColors, savedCustomColors, type ColorKey, type CustomColors, type Palette,
} from '../../lib/appearance';
import { cn } from '../../lib/utils';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Keeps only values that differ from the standard colours, so «standard» stays standard after updates. */
function setColor(draft: CustomColors, theme: ThemeId, key: ColorKey, hex: string): CustomColors {
  const pal = { ...(draft[theme] ?? {}) };
  if (hex.toUpperCase() === DEFAULT_COLORS[theme][key].toUpperCase()) delete pal[key];
  else pal[key] = hex.toUpperCase();
  const next = { ...draft };
  if (Object.keys(pal).length) next[theme] = pal;
  else delete next[theme];
  return next;
}

function applyPalette(draft: CustomColors, theme: ThemeId, p: Partial<Palette>): CustomColors {
  let next = draft;
  for (const [k, v] of Object.entries(p) as [ColorKey, string][]) next = setColor(next, theme, k, v);
  return next;
}

const ColorRow: React.FC<{ field: (typeof COLOR_FIELDS)[number]; value: string; swatches: string[]; onChange: (hex: string) => void }> = ({ field, value, swatches, onChange }) => {
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(false);
  const id = React.useId();
  const shown = editing ? text : value;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[12rem_minmax(0,1fr)_auto] gap-x-4 gap-y-2 items-center py-3 border-b border-brand-accent/12 last:border-b-0">
      <div>
        <div className="text-sm font-semibold" id={`${id}-l`}>{field.label}</div>
        <div className="text-xs text-brand-text/55">{field.hint}</div>
      </div>
      <div role="radiogroup" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-1.5">
        {swatches.map(s => {
          const on = s.toUpperCase() === value.toUpperCase();
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={s}
              title={s}
              onClick={() => onChange(s)}
              className={cn('size-7 rounded-full border border-[#0002] flex items-center justify-center transition-transform hover:scale-110', on && 'ring-2 ring-offset-2 ring-brand-text ring-offset-[var(--color-surface-card)]')}
              style={{ background: s }}
            >
              {on && <Check size={13} className="mix-blend-difference text-paper" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${field.label}: довільний колір`} value={value} onChange={e => onChange(e.target.value)} className="size-9 rounded-lg border border-brand-accent/30 bg-transparent cursor-pointer p-0.5" />
        <input
          aria-label={`${field.label}: HEX`}
          value={shown}
          maxLength={7}
          spellCheck={false}
          onFocus={() => {
            setText(value);
            setEditing(true);
          }}
          onBlur={() => setEditing(false)}
          onChange={e => {
            setText(e.target.value);
            const hex = normalizeHex(e.target.value);
            if (hex && hex.length === 7 && /^#?[0-9a-f]{6}$/i.test(e.target.value.trim())) onChange(hex);
          }}
          className={cn('w-24 px-2.5 py-2 bg-white border rounded-lg text-sm font-semibold tabular-nums uppercase', editing && !normalizeHex(text) ? 'border-red-400' : 'border-brand-accent/30')}
        />
      </div>
    </div>
  );
};

/** Settings → «Вигляд»: presets and custom colours per theme with live preview and a contrast check. */
const AppearanceSection: React.FC = () => {
  const theme = useTheme();
  const [saved, setSaved] = useState<CustomColors>(savedCustomColors);
  const [draft, setDraft] = useState<CustomColors>(savedCustomColors);
  const [justSaved, setJustSaved] = useState(false);
  const dirty = !same(draft, saved);
  const palette = fullPalette(theme, draft[theme]);
  const issues = contrastIssues(palette);

  // Live preview while editing; leaving the page without saving puts the saved colours back.
  useEffect(() => previewCustomColors(draft), [draft]);
  useEffect(() => () => revertCustomColors(), []);

  const change = (next: CustomColors) => {
    setDraft(next);
    setJustSaved(false);
  };
  const activePreset = PRESETS.find(p => (['beige', 'dark'] as ThemeId[]).every(t => same(fullPalette(t, draft[t]), p.colors[t])));

  return (
    <Section
      icon={<PaletteIcon size={18} className="text-brand-accent-dark" />}
      title="Вигляд"
      description="Кольори для світлої й темної теми окремо. Зміни видно одразу; збережіть, щоб залишити їх. Налаштування діють на цьому комп’ютері."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-semibold text-brand-text/75">Тема, яку налаштовуєте:</span>
          <Segmented<ThemeId> label="Тема" value={theme} onChange={setTheme} options={THEMES.map(t => ({ value: t.id, label: t.label }))} />
        </div>

        <div>
          <h3 className="text-sm font-bold mb-2">Готові набори</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
            {PRESETS.map(p => {
              const on = activePreset?.id === p.id;
              const pal = p.colors[theme];
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => change(applyPalette(applyPalette(draft, 'beige', p.colors.beige), 'dark', p.colors.dark))}
                  className={cn('text-left rounded-2xl border p-3 transition-colors', on ? 'border-brand-primary ring-1 ring-brand-primary bg-white' : 'border-brand-accent/30 hover:bg-white/60')}
                >
                  <div className="flex h-9 rounded-lg overflow-hidden border border-[#0001]" aria-hidden>
                    <span className="w-1/4" style={{ background: pal.sidebar }} />
                    <span className="flex-1 flex items-center justify-center gap-1" style={{ background: pal.bg }}>
                      <span className="h-4 w-8 rounded" style={{ background: pal.card }} />
                      <span className="h-4 w-5 rounded" style={{ background: pal.accent }} />
                      <span className="size-2 rounded-full" style={{ background: pal.icon }} />
                      <span className="h-1.5 w-5 rounded" style={{ background: pal.text }} />
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold">
                    {on && <Check size={13} className="text-brand-wine-ink" aria-hidden />}
                    {p.label}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-brand-text/50">Набір змінює обидві теми одразу.</p>
        </div>

        <div>
          <h3 className="text-sm font-bold">Кольори {theme === 'dark' ? 'темної' : 'світлої'} теми</h3>
          <div className="mt-1">
            {COLOR_FIELDS.map(f => (
              <ColorRow key={`${theme}-${f.key}`} field={f} value={palette[f.key]} swatches={SWATCHES[theme][f.key]} onChange={hex => change(setColor(draft, theme, f.key, hex))} />
            ))}
          </div>
        </div>

        {issues.length > 0 && (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 text-amber-900 p-3.5 text-sm space-y-2">
            <p className="flex items-center gap-2 font-semibold">
              <AlertTriangle size={16} /> Деякий текст буде погано видно (потрібно щонайменше {MIN_CONTRAST}:1)
            </p>
            <ul className="space-y-1.5">
              {issues.map(i => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {i.label}: <b className="tabular-nums">{i.ratio.toFixed(2)}:1</b>
                  </span>
                  <button type="button" onClick={() => change(applyPalette(draft, theme, i.fix))} className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2">
                    <Wand2 size={13} /> Підправити
                  </button>
                </li>
              ))}
            </ul>
            {issues.length > 1 && (
              <button
                type="button"
                onClick={() => change(applyPalette(draft, theme, issues.reduce<Partial<Palette>>((acc, i) => ({ ...acc, ...i.fix }), {})))}
                className="text-xs font-semibold underline underline-offset-2"
              >
                Підправити все автоматично
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-brand-accent/15">
          <Button
            disabled={!dirty}
            onClick={() => {
              saveCustomColors(draft);
              setSaved(draft);
              setJustSaved(true);
            }}
          >
            Зберегти
          </Button>
          <Button variant="secondary" disabled={!dirty} onClick={() => change(saved)}>
            Скасувати
          </Button>
          <Button variant="ghost" disabled={!Object.keys(draft).length} onClick={() => change({})}>
            <RotateCcw size={15} className="mr-1.5" /> Скинути до стандартних
          </Button>
          <Saved show={justSaved && !dirty} />
          {dirty && <span className="text-xs text-brand-text/55">Є незбережені зміни</span>}
        </div>
      </div>
    </Section>
  );
};

export default AppearanceSection;
