import { validPlatinumPreference } from '../core/platinum-preferences';
import { preferenceGet, preferenceRemove, preferenceSet } from '../private/profile-storage';
import { uiEnglish } from './locale';
import { setting, strings } from './settings';

export const label = (ru: string, en: string) => uiEnglish() ? en : ru;
export const choices = {
  density: ['book', 'compact'],
  font: ['auto', 'serif', 'sans'],
  spacing: ['auto', 'tight', 'normal', 'loose'],
  contrast: ['normal', 'high'],
} as const;
export type Field = keyof typeof choices;
const originalsKey = 'article-originals-v1';
const legacyKey = 'article-original:';

function read(field: Field) {
  try {
    const saved = preferenceGet('article-' + field);
    return choices[field].find(value => value === saved) ?? choices[field][0];
  } catch { return choices[field][0]; }
}

// The private profile has been loaded by the time the first card or settings panel mounts.
function load() {
  const values = {density: read('density'), font: read('font'), spacing: read('spacing'), contrast: read('contrast')};
  const originals = new Set(setting(originalsKey, strings, []).filter(id => id && id.length <= 1024));
  return {values, originals};
}
let current: ReturnType<typeof load> | undefined;
export const preferences = () => current ??= load();

export function setField(field: Field, value: string) {
  const option = choices[field].find(item => item === value);
  if (!option) return;
  preferences().values[field] = option;
  try { preferenceSet('article-' + field, option); } catch { /* Still usable in this tab. */ }
}

export function saveOriginals() {
  const { originals } = preferences();
  const data = JSON.stringify([...originals]);
  if (!validPlatinumPreference(originalsKey, data)) return false;
  try { preferenceSet(originalsKey, data); return true; } catch { return false; }
}

export function migrateOriginal(sourceId: string) {
  try {
    const key = legacyKey + sourceId;
    if (sourceId && sourceId.length <= 1024 && preferenceGet(key) === '1') {
      preferences().originals.add(sourceId);
      if (saveOriginals()) preferenceRemove(key);
      document.querySelector('#article-settings')?.dispatchEvent(new Event('article-refresh'));
    }
  } catch { /* Browser storage is optional. */ }
}

export function applyPreferences(art: HTMLElement) {
  const { values } = preferences();
  art.dataset.apDensity = values.density;
  art.dataset.apFont = values.font;
  art.dataset.apSpacing = values.spacing;
  art.dataset.apContrast = values.contrast;
}

// Query only mounted cards. A global listener per result would retain old ShadowRoots.
export function refreshPresentations() {
  for (const host of document.querySelectorAll('.card .body')) {
    host.shadowRoot?.querySelector('.article-presentation-toggle')?.dispatchEvent(new Event('article-refresh'));
  }
  document.querySelector('#article-settings')?.dispatchEvent(new Event('article-refresh'));
}
