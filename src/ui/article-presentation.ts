import { preferenceGet, preferenceSet } from '../private/profile-storage';
import { tr } from './locale';

type Family = 'makarov' | 'universal-fr-ru' | 'littre' | 'grimm' | 'robert' | 'tlf' | 'oed';

const families: [RegExp, Family][] = [
  [/(?:^| )(?:makarova?|макаров[а-я]*)(?: |$)/u, 'makarov'],
  [/(?:^| )universal ?fr ?ru(?: |$)/u, 'universal-fr-ru'],
  [/(?:^| )littre(?: |$)/u, 'littre'],
  [/(?:^| )(?:grimm ?\d*|deutsches worterbuch)(?: |$)/u, 'grimm'],
  [/(?:^| )(?:grand ?robert|le robert|robert cle)(?: |$)/u, 'robert'],
  [/(?:^| )(?:tlf|tresor de la langue francaise)(?: |$)/u, 'tlf'],
  [/^(?:oed(?:\d| |$)|oxford english dictionary(?: |$)(?!of ))/u, 'oed'],
];

export function articleFamily(filename: string): Family | undefined {
  const name = filename.split(/[\\/]/).at(-1)?.normalize('NFD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() ?? '';
  return families.find(([pattern]) => pattern.test(name))?.[1];
}

const sensePrefix = /^(?:[IVXLCDM]+\.|\d{1,2}[.)]|[a-z]\))(?=\s+\S)/;
const senseLabel = /^(?:[IVXLCDM]+\.|\d{1,2}[.)]|[a-z]\))$/;
const littreSection = /^(?:prononciation|historique|etymologie|supplement au dictionnaire|supplement|remarque(?:s)?|synonyme(?:s)?)\s*[:.]?$/;
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function markRows(art: HTMLElement, family: Family) {
  if (art.matches('.grimm-native,.oed-native,.cle-native,.tlf-native')) return;
  const rootRows = ':scope > .entry > :is(.m,p,div,h2,h3), :scope > .entry > section > :is(p,div,h2,h3)';
  for (const row of art.querySelectorAll<HTMLElement>(rootRows)) {
    if (row.querySelector('div,p,section,table,ul,ol')) continue;
    const text = row.textContent?.trim() ?? '';
    const first = row.querySelector<HTMLElement>(':scope > :first-child');
    const label = first?.matches('b,strong') ? first.textContent?.trim() ?? '' : '';
    const startsWithLabel = !!label && text.startsWith(label);
    if (family === 'littre' && littreSection.test(plain(startsWithLabel ? label : text))) {
      (first && startsWithLabel && label !== text ? first : row).dataset.apRole = 'section';
    } else if (sensePrefix.test(text) || (startsWithLabel && senseLabel.test(label))) {
      row.dataset.apRole = 'sense';
      if (first && senseLabel.test(label) && startsWithLabel) first.dataset.apRole = 'label';
    } else if (first?.matches('.ex') && first.textContent?.trim() && text.startsWith(first.textContent.trim())) {
      row.dataset.apRole = 'example';
    }
  }
  for (const label of art.querySelectorAll<HTMLElement>(':scope > .entry > :is(b,strong)')) {
    const text = label.textContent?.trim() ?? '';
    if (family === 'littre' && littreSection.test(plain(text))) label.dataset.apRole = 'section';
    else if (senseLabel.test(text)) label.dataset.apRole = 'label';
  }
}

function enableArticleKeyboard(art: HTMLElement) {
  const controls = 'a[href],button,input,textarea,select,summary,[contenteditable]';
  for (const el of art.querySelectorAll<HTMLElement>('[data-w],[data-snd]')) {
    if (!(el.dataset.w || el.dataset.snd) || el.closest(controls) || el.querySelector(controls)) continue;
    if (el.parentElement?.closest('[data-ap-keyboard]')) continue;
    const role = el.dataset.snd ? 'button' : 'link';
    el.tabIndex = 0;
    el.dataset.apKeyboard = role;
    el.setAttribute('role', role);
    if (el.dataset.snd && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) {
      const label = el.textContent?.trim();
      if (!label || label === '🔊') el.setAttribute('aria-label', tr('Воспроизвести звук'));
    }
  }
  art.addEventListener('keydown', event => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.dataset.apKeyboard || event.defaultPrevented) return;
    if (event.key !== 'Enter' && !(event.key === ' ' && target.dataset.apKeyboard === 'button')) return;
    event.preventDefault();
    if (!event.repeat) target.click();
  });
}

interface PresentationOptions {
  sourceId: string;
  unifiedFont: boolean;
  unifiedColor: boolean;
}

/** Add reversible presentation to already-prepared article nodes. */
export function configureArticlePresentation(art: HTMLElement, filename: string, options: PresentationOptions): HTMLButtonElement | undefined {
  const family = articleFamily(filename);
  if (!family || !art.querySelector(':scope > .entry:not(.article-error)')) return;
  art.dataset.apFamily = family;
  art.classList.toggle('ap-unified-font', options.unifiedFont);
  art.classList.toggle('ap-unified-color', options.unifiedColor);
  markRows(art, family);
  enableArticleKeyboard(art);

  const key = 'article-original:' + options.sourceId;
  let original = false;
  try { original = preferenceGet(key) === '1'; } catch { /* Storage may be unavailable. */ }
  const toggle = art.ownerDocument.createElement('button');
  toggle.type = 'button';
  toggle.className = 'article-presentation-toggle';
  toggle.textContent = tr('Исходное оформление');
  const update = () => {
    art.classList.toggle('ap-custom', !original);
    toggle.setAttribute('aria-pressed', String(original));
  };
  toggle.addEventListener('click', () => {
    original = !original;
    update();
    try { preferenceSet(key, original ? '1' : ''); } catch { /* The current card still updates. */ }
  });
  update();
  return toggle;
}
