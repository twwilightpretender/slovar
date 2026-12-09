import '../style.css';
import '../ui/workspace.css';
import '../ui/visual-polish.css';
import './private.css';
import type {ArticlePart} from '../core/protocol';
import {PrivateApi, type SearchMode} from './api';
import {articleContent} from './article';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const q = byId<HTMLInputElement>('q');
const out = byId('out');
const status = byId('status');
const modes = document.createElement('select');
const browseMode = new Option('По словарю', 'browse');
browseMode.title = 'Для просмотра списка слов выберите один словарь';
const enabled: boolean[] = [];
let api: PrivateApi;
let revision = 0;
let timer: ReturnType<typeof setTimeout>;

function button(text: string, click: () => void) {
  const el = document.createElement('button');
  el.className = 'chip';
  el.textContent = text;
  el.onclick = click;
  return el;
}

function drawer(open: boolean) {
  document.body.classList.toggle('drawer', open);
  byId('menubtn').setAttribute('aria-expanded', String(open));
}
byId('menubtn').onclick = () => drawer(!document.body.classList.contains('drawer'));
byId('scrim').onclick = () => drawer(false);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') drawer(false);
});

for (const el of document.querySelectorAll<HTMLButtonElement>('.workspace-tabs button, aside .chip')) {
  el.disabled = true;
  el.title = 'Недоступно в серверном режиме';
}
for (const id of ['resizer','mrzL','mrzR']) byId(id).remove();
byId('mode').replaceWith(modes);
document.querySelector('.sbox kbd')?.remove();
modes.className = 'chip';
modes.setAttribute('aria-label', 'Режим поиска');
modes.append(new Option('Начало слова','prefix'), new Option('Слово','exact'),
  new Option('Написание','spelling'), browseMode);
modes.disabled = true;
q.maxLength = 512;
q.setAttribute('aria-label', 'Поиск по словарям');
out.setAttribute('aria-live', 'polite');
byId('scope').textContent = 'Серверный поиск · Ресурсы статей, лексические индексы и полнотекстовый поиск недоступны.';
function home() {
  drawer(false);
  if (!api) return;
  q.value = '';
  modes.value = 'prefix';
  refresh();
}
byId('brand-home').onclick = home;
const homeButton = byId<HTMLButtonElement>('home-button');
homeButton.disabled = false;
homeButton.title = 'На главную';
homeButton.onclick = home;

function currentError(id: number, error: unknown) {
  if (id === revision) out.textContent = error instanceof Error ? error.message : 'Ошибка запроса.';
}

function renderArticle(parts: ArticlePart[]) {
  out.replaceChildren();
  if (!parts.length) { out.textContent = 'Статья не найдена.'; return; }
  for (const {dict, entries} of parts) {
    const card = document.createElement('section');
    card.className = 'card';
    const header = document.createElement('header');
    header.textContent = api.sources[dict].source;
    const body = document.createElement('div');
    body.className = 'body';
    for (const entry of entries) {
      const title = document.createElement('strong');
      title.textContent = entry.h;
      const section = document.createElement('div');
      section.className = 'entry';
      section.append(title, articleContent(entry.html));
      body.append(section);
    }
    card.append(header, body);
    out.append(card);
  }
}

async function openArticle(h: string, at?: {sourceId:string; entry:number}, exact = true) {
  const id = ++revision;
  clearTimeout(timer);
  q.value = h;
  out.textContent = 'Загрузка статьи…';
  try {
    const response = at
      ? await api.sourceEntry({t:'source-entry', id, generation:0, ...at})
      : await api.article({t:'article', id, h, exact, enabled});
    if (id === revision) renderArticle(response.parts);
  } catch (error) { currentError(id, error); }
}

async function results(id: number, previous: number[], offset: number) {
  const word = q.value.trim();
  try {
    const list = document.createElement('div');
    list.className = 'recent';
    if (modes.value === 'browse') {
      const sourceId = String(api.sources[enabled.indexOf(true)].sourceId);
      const page = await api.browse({t:'browse', id, generation:0, sourceId, offset, prefix:word, locale:'ru'});
      if (id !== revision) return;
      for (const {entry,h} of page.items) list.append(button(h, () => void openArticle(h, {sourceId,entry})));
      const nav = document.createElement('div');
      const end = offset + page.items.length;
      if (previous.length) nav.append(button('Назад', () => refresh(previous.slice(0,-1), previous.at(-1)!)));
      if (end > offset && end < page.total) nav.append(button('Далее', () => refresh([...previous,offset], end)));
      if (page.items.length) nav.append(' ' + (offset+1) + '–' + end + ' / ' + page.total);
      list.append(nav);
      if (!page.items.length) list.prepend('Слов не найдено.');
    } else {
      const page = await api.search({t:'search', id, q:word, enabled}, modes.value as SearchMode);
      if (id !== revision) return;
      list.className = 'sug open';
      for (const hit of page.items) {
        const row = button(hit.h, () => void openArticle(hit.h));
        row.className = 'row';
        const dots = document.createElement('span');
        dots.className = 'dots';
        for (const dict of hit.dicts) {
          const dot = document.createElement('i');
          dot.style.backgroundColor = 'var(--d' + (dict % 8 + 1) + ')';
          dots.append(dot);
        }
        row.append(dots);
        row.title = hit.dicts.map(i => api.sources[i].source).join(', ');
        list.append(row);
      }
      if (!page.items.length) list.textContent = 'Слов не найдено.';
    }
    out.replaceChildren(list);
  } catch (error) { currentError(id,error); }
}

function refresh(previous: number[] = [], offset = 0) {
  clearTimeout(timer);
  const id = ++revision;
  const count = enabled.filter(Boolean).length;
  browseMode.disabled = count !== 1;
  if (browseMode.disabled && modes.value === 'browse') modes.value = 'prefix';
  if (!count || (!q.value.trim() && modes.value !== 'browse')) {
    out.textContent = count ? 'Введите слово.' : 'Выберите словарь для поиска.';
    return;
  }
  out.textContent = 'Поиск…';
  timer = setTimeout(() => void results(id, previous, offset), 120);
}
q.oninput = () => refresh();
modes.onchange = () => refresh();
q.onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing && enabled.some(Boolean) && q.value.trim() && modes.value !== 'browse')
    void openArticle(q.value.trim(), undefined, modes.value === 'spelling');
};

async function connect() {
  status.textContent = 'Загрузка списка словарей…';
  try {
    api = await PrivateApi.connect();
    api.sources.forEach((s,i) => {
      const label = document.createElement('label');
      label.className = 'dict';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = enabled[i] = true;
      box.onchange = () => { enabled[i] = box.checked; refresh(); };
      const name = document.createElement('span');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.backgroundColor = 'var(--d' + (i % 8 + 1) + ')';
      name.className = 'nm';
      name.textContent = s.source;
      const meta = document.createElement('small');
      meta.textContent = [s.format, s.lang, s.count.toLocaleString('ru')].filter(Boolean).join(' · ');
      name.append(meta);
      label.title = s.filename;
      label.append(box, dot, name);
      byId('dictlist').append(label);
    });
    status.textContent = 'Словарей на сервере: ' + api.sources.length;
    q.disabled = modes.disabled = !api.sources.length;
    refresh();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Ошибка загрузки словарей.';
    status.append(' ', button('Повторить', () => void connect()));
    out.textContent = status.firstChild?.textContent ?? '';
  }
}
void connect();
