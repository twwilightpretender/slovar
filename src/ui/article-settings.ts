import './article-settings.css';
import base from './article.css?inline';
import styles from './article-presentation.css?inline';
import { appendStyles } from './render';
import { previewArticlePresentation } from './article-presentation';
import { applyPreferences, choices, label, preferences, refreshPresentations, saveOriginals, setField, type Field } from './article-preferences';

export function installArticleSettings(settings: HTMLElement, size: {get: () => number; set: (value: number) => void; initial: number}) {
  const panel = document.createElement('div');
  panel.id = 'article-settings';
  const heading = document.createElement('h3');
  heading.textContent = label('Словарная статья', 'Dictionary entry');
  const current = preferences();
  const preview = document.createElement('div');
  preview.id = 'article-preview';
  preview.setAttribute('role', 'group');
  preview.setAttribute('aria-label', label('Образец оформления', 'Style preview'));
  const root = preview.attachShadow({mode: 'open'});
  appendStyles(root, [base, styles]);
  const art = document.createElement('div');
  art.className = 'art';
  art.innerHTML = `<div class="entry"><b class="headword" lang="fr">parler</b> <span class="tr">[paʁ.le]</span> <span class="p">${label('глагол','verb')}</span>
    <div class="m m1"><b>1</b> <b lang="fr">parler à quelqu’un</b> <span class="trn">${label('говорить с кем-либо','to speak to someone')}</span></div>
    <div class="m m2"><span class="ex" lang="fr">Je voudrais parler au professeur.</span><br><span class="trn">${label('Я хотел бы поговорить с преподавателем.', 'I’d like to speak to the teacher.')}</span></div></div>`;
  previewArticlePresentation(art, 'sample.dsl', 'parler');
  root.append(art);
  panel.append(heading, preview);

  const controls = new Map<Field, HTMLSelectElement>();
  function select(field: Field, name: string, labels: string[]) {
    const row = document.createElement('label');
    const control = document.createElement('select');
    control.id = 'article-' + field;
    choices[field].forEach((value, i) => control.add(new Option(labels[i], value)));
    control.onchange = () => {
      setField(field, control.value);
      refreshPresentations();
    };
    row.append(name, control);
    panel.append(row);
    controls.set(field, control);
  }
  select('density', label('Плотность', 'Layout'), [label('Книжный', 'Book'), label('Компактный', 'Compact')]);
  select('font', label('Шрифт', 'Font'), [label('Авто', 'Auto'), label('С засечками', 'Serif'), label('Без засечек', 'Sans serif')]);
  select('spacing', label('Интервал', 'Line spacing'), [label('Авто', 'Auto'), '1.25', '1.5', '1.85']);
  select('contrast', label('Контраст помет', 'Label contrast'), [label('Обычный', 'Standard'), label('Высокий', 'High')]);

  const smaller = settings.querySelector<HTMLButtonElement>('#fsm')!;
  const larger = settings.querySelector<HTMLButtonElement>('#fsp')!;
  const sizeRow = smaller.closest('.srow')!;
  const output = document.createElement('output');
  output.setAttribute('aria-label', label('Размер текста', 'Text size'));
  smaller.after(output);
  sizeRow.before(panel);
  panel.append(sizeRow);
  function showSize() {
    output.value = size.get() + ' px';
    smaller.disabled = size.get() <= 14;
    larger.disabled = size.get() >= 34;
  }
  smaller.addEventListener('click', showSize);
  larger.addEventListener('click', showSize);

  const reset = document.createElement('button'), clear = document.createElement('button');
  reset.type = clear.type = 'button';
  reset.id = 'article-reset';
  clear.id = 'article-reset-originals';
  reset.textContent = label('Сбросить оформление', 'Reset reading settings');
  reset.onclick = () => {
    controls.forEach((_, field) => setField(field, choices[field][0]));
    size.set(size.initial);
    refreshPresentations();
  };
  clear.onclick = () => {
    current.originals.clear();
    saveOriginals();
    refreshPresentations();
  };
  const actions = document.createElement('div');
  actions.className = 'ap-actions';
  actions.append(reset, clear);
  panel.append(actions);
  function refresh() {
    applyPreferences(art);
    controls.forEach((control, field) => control.value = current.values[field]);
    clear.disabled = !current.originals.size;
    clear.textContent = label('Сбросить исключения', 'Clear exceptions') + ' · ' + current.originals.size;
    showSize();
  }
  panel.addEventListener('article-refresh', refresh);
  refresh();
}
