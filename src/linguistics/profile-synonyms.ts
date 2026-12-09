import {tr} from '../ui/locale';
import { synonyms } from './client';
import type { SynonymEntry } from './fr';

const key = (word: string) => word.trim().normalize('NFC').toLowerCase().replaceAll('’', "'");
const tags: Readonly<Record<string, string>> = {
  nom:'Nom', adjectif:'Adjectif', adj:'Adjectif', verbe:'Verbe', adverbe:'Adverbe',
  interjection:'Interjection', interj:'Interjection', pronom:'Pronom', conjonction:'Conjonction',
  preposition:'Préposition', préposition:'Préposition', determinant:'Déterminant',
};
const parts = (label: string) => (label.match(/^\((.+)\)$/u)?.[1] ?? '').toLowerCase()
  .split(' ').flatMap(tag => Object.hasOwn(tags, tag) ? [tags[tag]] : []);
const listed = (entries: SynonymEntry[]) => new Map(entries.flatMap(([, groups]) =>
  groups.flatMap(([, words]) => words.filter(key)
    .map(word => [key(word), word] as const))));
const paragraph = (text: string) => Object.assign(document.createElement('p'), {className:'fr-note', textContent:text});
const button = (text: string, action: () => void) => Object.assign(document.createElement('button'), {
  type:'button', className:'fr-action', textContent:text, onclick:action,
});

export async function showSynonyms(
  element: HTMLElement, word: string, lemmas: string[], open: (word: string) => void,
  selectLemma: (word: string) => void,
  lookup= synonyms, language='fr', source='myThes 2.3',
) {
  const entries = await lookup(word);
  const missing=tr('В ')+source+tr(' нет списка синонимов для этого слова.');
  const update=tr('Обновите ')+(language==='de'?tr('немецкий'):tr('французский'))+tr(' пакет, чтобы открыть синонимы.');
  if (!entries) { element.textContent = update; return; }
  const label = (tag: 'h3' | 'h4' | 'summary', value: string) =>
    Object.assign(document.createElement(tag), {textContent:value});
  function links(words: Iterable<string>) {
    const list = document.createElement('div');
    list.className = 'fr-synonym-words';
    list.lang = language;
    for (const word of words) list.append(button(word, () => open(word)));
    if (!list.childElementCount) list.textContent = '—';
    return list;
  }
  function sourceGroups(entries: SynonymEntry[], pos = '') {
    const list = document.createElement('div');
    list.className = 'fr-synonym-groups';
    for (const [head, groups] of entries) {
      for (const [sourceLabel, words] of groups) {
        if (pos && !parts(sourceLabel).includes(pos)) continue;
        const heading = label('h4', entries.length > 1 ? head + ' · ' + sourceLabel : sourceLabel);
        heading.lang = language;
        const values = words.filter(word => key(word));
        list.append(heading, values.length ? links(values) : paragraph(tr('В этой группе нет слов.')));
      }
    }
    return list;
  }

  element.replaceChildren(paragraph(source+tr(' · группы и пометы источника')));
  if (entries.length) {
    const groups = document.createElement('div');
    const poses = [...new Set(entries.flatMap(([, rows]) => rows.flatMap(([label]) => parts(label))))];
    if (poses.length) {
      const filter = document.createElement('select');
      filter.setAttribute('aria-label', tr('Часть речи в синонимах'));
      filter.add(new Option(tr('Все части речи'), ''));
      for (const pos of poses) filter.add(new Option(pos));
      filter.onchange = () => groups.replaceChildren(sourceGroups(entries, filter.value));
      element.append(filter);
    }
    groups.append(sourceGroups(entries));
    element.append(groups);
  } else {
    element.append(paragraph(missing));
    if (lemmas.length) element.append(paragraph(tr('Проверить синонимы для начальной формы')), ...lemmas.map(lemma =>
      button(lemma, () => selectLemma(lemma))));
  }

  const comparison = document.createElement('details');
  comparison.className = 'fr-synonym-compare';
  const form = document.createElement('form');
  const inputs = [tr('Первое слово'), tr('Второе слово'), tr('Третье слово (необязательно)')].map((name, i) => {
    const input = document.createElement('input');
    input.setAttribute('aria-label', name);
    input.placeholder = name;
    input.required = i < 2;
    input.value = i === 0 ? word : '';
    input.lang = language;
    return input;
  });
  const submit = Object.assign(document.createElement('button'), {type:'submit', className:'fr-action', textContent:tr('Сравнить')});
  const status = paragraph('');
  status.setAttribute('role', 'status');
  const output = document.createElement('div');
  output.className = 'fr-synonym-columns';
  let sequence = 0;
  form.append(...inputs, submit);
  form.oninput = () => { sequence++; status.textContent = ''; output.replaceChildren(); };
  form.onsubmit = async event => {
    event.preventDefault();
    const queries = inputs.map(input => input.value.trim()).filter(Boolean);
    const id = ++sequence;
    output.replaceChildren();
    if (queries.length < 2 || new Set(queries.map(key)).size !== queries.length) {
      status.textContent = tr('Введите два или три разных слова.');
      return;
    }
    status.textContent = tr('Чтение пакета…');
    try {
      const results = await Promise.all(queries.map(lookup));
      if (id !== sequence) return;
      if (results.some(result => !result)) { status.textContent = update; return; }
      const sets = results.map(result => listed(result ?? []));
      const counts = new Map<string, number>();
      for (const set of sets) for (const value of set.keys()) counts.set(value, (counts.get(value) ?? 0) + 1);
      const comparable = sets.filter(set => set.size).length >= 2;
      status.textContent = comparable
        ? tr('Общие встречаются хотя бы в двух найденных списках. «Только в этом списке» относится к найденным записям ')+source+'.'
        : tr('Для сравнения нужны как минимум два найденных списка.');
      output.replaceChildren(...queries.map((query, i) => {
        const column = document.createElement('div');
        const title = label('h3', query);
        title.lang = language;
        column.append(title);
        const set = sets[i];
        if (!set.size) column.append(paragraph(missing));
        else if (comparable) {
          const byCount = (shared: boolean) => [...set].filter(([key]) =>
            (counts.get(key)! > 1) === shared).map(([, word]) => word);
          column.append(label('h4', tr('Общие')), links(byCount(true)), label('h4', tr('Только в этом списке')), links(byCount(false)));
        }
        const rows = results[i];
        if (rows?.length) {
          const original = document.createElement('details');
          original.append(label('summary', tr('Группы источника')), sourceGroups(rows));
          column.append(original);
        }
        return column;
      }));
    } catch (error) {
      if (id === sequence) status.textContent = tr('Не удалось сравнить слова. ') + String(error);
    }
  };
  comparison.append(label('summary', tr('Сравнить слова')), form, status, output);
  element.append(comparison);
}
