import { applyPreferences, label, migrateOriginal, preferences, refreshPresentations, saveOriginals } from './article-preferences';
import { sourceStyle, type SourceStyle } from './article-source-style';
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
const senseLabel = /^(?:[IVXLCDM]+\.|\d{1,2}[.)°]?|[a-z]\))$/;
const littreSection = /^(?:prononciation|historique|etymologie|supplement au dictionnaire|supplement|remarque(?:s)?|synonyme(?:s)?)\s*[:.]?$/;
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Grand Robert uses one paragraph per line, even for the two halves of
// an ornament. Keep the publisher's nodes intact for the original view.
function markGrandRobert(entry: HTMLElement, heading?: string) {
  if (!entry.firstElementChild?.matches('p.m1')) return;
  entry.dataset.apRobert = '';
  for (const jewel of entry.querySelectorAll<HTMLElement>(':scope > p.m8')) {
    if (jewel.childElementCount || jewel.textContent.trim() !== '❖') continue;
    jewel.dataset.apRole = 'ornament';
    const rule = jewel.nextElementSibling;
    if (rule instanceof HTMLElement && rule.matches('p.m6') &&
        !rule.childElementCount && rule.textContent.trim() === '———') rule.dataset.apRole = 'rule';
  }
  const key = heading && plain(heading);
  for (const row of entry.querySelectorAll<HTMLElement>(':scope > p.m1')) {
    const field = row.firstElementChild;
    if (!field?.matches('font')) continue;
    const label = field.textContent.trim();
    if (/^[A-Z]$/.test(label) && row.textContent.trim() === label) {
      const next = row.nextElementSibling;
      const number = next?.matches('p.m1') && next.querySelector(':scope > font:first-child > b')?.textContent.trim();
      if (number && /^\d{1,2}$/.test(number)) row.dataset.apRole = 'division';
      continue;
    }
    // One record may contain multiple homonyms. A number after an empty
    // <b> belongs to the title only if the bold word matches the index.
    const name = label.replace(/^\d{1,2}\.\s*/u, '');
    if (!key || (row !== entry.firstElementChild && name === label) || plain(name) !== key) continue;
    for (const word of field.querySelectorAll<HTMLElement>('b,strong')) {
      if (plain(word.textContent.trim()) !== key) continue;
      row.dataset.apRole = 'title';
      delete row.dataset.apPlainNumber;
      word.dataset.apRole = 'head';
      break;
    }
  }
}

function markRows(art: HTMLElement, family?: Family) {
  if (art.matches('.grimm-native,.oed-native,.cle-native,.tlf-native,.gdos-native')) return;
  const rootRows = ':scope > .entry > :is(.m,p,div,h2,h3), :scope > .entry > section > :is(p,div,h2,h3), .m .m';
  for (const row of art.querySelectorAll<HTMLElement>(rootRows)) {
    if (row.querySelector('div,p,section,table,ul,ol')) continue;
    const text = row.textContent?.trim() ?? '';
    const first = row.firstElementChild as HTMLElement | null;
    const numbered = first && (first.tagName === 'B' || first.tagName === 'STRONG' ||
      first.matches('.numbering,.sense-number,.num') ||
      (first.tagName === 'SPAN' && first.firstElementChild?.matches('b:only-child')));
    const label = numbered ? first.textContent?.trim() ?? '' : '';
    const startsWithLabel = !!label && text.startsWith(label);
    const hasNumber = startsWithLabel && senseLabel.test(label);
    if (family === 'littre' && littreSection.test(plain(startsWithLabel ? label : text))) {
      (first && startsWithLabel && label !== text ? first : row).dataset.apRole = 'section';
    } else if (hasNumber || sensePrefix.test(text)) {
      row.dataset.apRole = 'sense';
      if (first && hasNumber) first.dataset.apRole = 'label';
      else row.dataset.apPlainNumber = '';
    } else if (first?.matches('.ex,.example,.usage-example')) {
      const example = first.textContent?.trim();
      if (example && text.startsWith(example)) row.dataset.apRole = 'example';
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

interface PresentationOptions extends SourceStyle {
  sourceId: string;
  sourceTitle?: string;
  headings?: string[];
}

// Many DSL files keep the headword in the index only. Supply it as a visual
// heading without adding any text to copied quotations or flashcard ranges.
function markHeadwords(art: HTMLElement, headings: string[]) {
  if (art.matches('.grimm-native,.oed-native,.cle-native,.gdos-native')) return;
  art.querySelectorAll<HTMLElement>(':scope > .entry').forEach((entry, i) => {
    const heading = headings[i]?.trim();
    if (art.dataset.apFamily === 'robert') {
      markGrandRobert(entry, heading);
      if (entry.firstElementChild?.matches('[data-ap-role="title"]')) return;
    }
    if (!heading || entry.matches('.article-error') || entry.querySelector('h1,h2,.headword,.hw,.lemma,.tlf-head')) return;
    const walker = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT);
    let start = '';
    while (start.length < heading.length + 8 && walker.nextNode()) {
      start += (walker.currentNode.nodeValue ?? '').trimStart().slice(0, heading.length + 8);
    }
    const first = entry.querySelector<HTMLElement>('b,strong');
    if (first && plain(first.textContent?.trim() ?? '') === plain(heading) && start.startsWith(first.textContent?.trim() ?? '')) {
      first.dataset.apRole = 'head';
    } else if (!plain(start).startsWith(plain(heading))) {
      entry.dataset.apHeading = heading;
      const meta = entry.firstElementChild;
      if (meta?.matches('.tr,.p,.com,.register,.pos,.ipa,.pronunciation') && start.startsWith(meta.textContent?.trim() ?? '')) {
        entry.dataset.apInline = '';
      }
    }
  });
}

function annotate(art: HTMLElement, filename: string, headings: string[], title = '') {
  const family = articleFamily(filename) ?? articleFamily(title);
  if (family) art.dataset.apFamily = family;
  markRows(art, family);
  markHeadwords(art, headings);
}

/** Read-only sample, independent of the current user's saved editions. */
export function previewArticlePresentation(art: HTMLElement, filename: string, heading: string, sourceTitle?: string) {
  annotate(art, filename, [heading], sourceTitle);
  art.classList.add('ap-custom');
  art.dataset.apDensity = 'book';
  art.dataset.apFont = 'auto';
  art.dataset.apSpacing = 'auto';
  art.dataset.apContrast = 'normal';
}

/** Add reversible presentation to already-prepared article nodes. */
export function configureArticlePresentation(art: HTMLElement, filename: string, options: PresentationOptions): HTMLButtonElement | undefined {
  if (!art.querySelector(':scope > .entry:not(.article-error)')) return;
  annotate(art, filename, options.headings ?? [], options.sourceTitle);
  art.classList.toggle('ap-unified-font', options.unifiedFont);
  art.classList.toggle('ap-unified-color', options.unifiedColor);
  enableArticleKeyboard(art);
  const style = sourceStyle(art, options);
  const {sourceId} = options;
  migrateOriginal(sourceId);
  const {originals, values} = preferences();
  const toggle = art.ownerDocument.createElement('button');
  toggle.type = 'button';
  toggle.className = 'article-presentation-toggle';
  toggle.setAttribute('aria-label', [tr('Исходное оформление'), options.sourceTitle].filter(Boolean).join(' · '));
  const update = () => {
    const original = originals.has(sourceId);
    art.classList.toggle('ap-custom', !original);
    applyPreferences(art);
    style(!original);
    const density = values.density === 'book' ? label('Книжный', 'Book') : label('Компактный', 'Compact');
    const source = label('Оригинал', 'Original');
    toggle.dataset.current = original ? source : density;
    toggle.textContent = original ? density : source;
    toggle.title = original ? label('Вернуть общее оформление', 'Use reading settings') : tr('Исходное оформление');
    toggle.setAttribute('aria-description', label('Сейчас', 'Current') + ' · ' + toggle.dataset.current);
    toggle.setAttribute('aria-pressed', String(original));
  };
  toggle.addEventListener('article-refresh', update);
  toggle.addEventListener('click', event => {
    event.stopPropagation(); // An appearance choice must not affect dictionary ranking.
    if (originals.has(sourceId)) originals.delete(sourceId);
    else originals.add(sourceId);
    refreshPresentations();
    if (toggle.getAttribute('aria-pressed') !== String(originals.has(sourceId))) update();
    if (!saveOriginals()) toggle.textContent += label(' · только в этой вкладке', ' · this tab only');
  });
  update();
  return toggle;
}
