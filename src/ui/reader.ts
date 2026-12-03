import './reader.css';

const textKey = 'reader-text-v1';
const viewKey = 'reader-view-v1';
const words = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘ʼ\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;

export function attachReader(lookup: (word: string, french: boolean) => void, closeProfile: () => void,
  resetLookup: () => void) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById('reader-' + id) as T;
  const panel = get('panel'), workspace = panel.parentElement!;
  const trigger = get<HTMLButtonElement>('open'), editor = get<HTMLTextAreaElement>('text'), page = get('page');
  const edit = get<HTMLButtonElement>('edit'), file = get<HTMLInputElement>('file');
  const clear = get<HTMLButtonElement>('clear'), download = get<HTMLButtonElement>('export');
  const french = get<HTMLInputElement>('french'), saveStatus = get('save'), error = get('error');
  const narrow = matchMedia('(max-width: 1030px)');
  const compact = () => narrow.matches || workspace.clientWidth < 740;
  let readingScroll = 0, editorScroll = 0, caret = 0, wordOffset = -1;
  let editing = true, opened = false, rendered: string | undefined;
  let textTimer = 0, positionTimer = 0, lookupTimer = 0, fileRequest = 0;
  let dirty = false, textError = '', viewError = '';
  let wordsOnPage: HTMLElement[] = [], active = -1;

  function notice() {
    const text = textError || viewError || (dirty ? 'Сохранение…' : 'Текст хранится в этом браузере.');
    if (saveStatus.textContent !== text) saveStatus.textContent = text;
  }
  try {
    editor.value = localStorage.getItem(textKey) ?? '';
    const state = JSON.parse(localStorage.getItem(viewKey) ?? '{}');
    readingScroll = Math.max(0, Number(state.readingScroll) || 0);
    editorScroll = Math.max(0, Number(state.editorScroll) || 0);
    caret = Math.max(0, Number(state.caret) || 0);
    wordOffset = Number.isInteger(state.wordOffset) ? state.wordOffset : -1;
    editing = state.editing !== false || !editor.value;
    french.checked = state.french !== false;
    opened = state.opened === true;
  } catch {
    textError = 'Не удалось восстановить текст или позицию чтения.';
  }
  function saveText() {
    clearTimeout(textTimer);
    if (!dirty) return;
    try {
      localStorage.setItem(textKey, editor.value);
      dirty = false;
      textError = '';
    } catch (reason) {
      textError = reason instanceof DOMException && reason.name === 'QuotaExceededError'
        ? 'Хранилище заполнено. Скачайте текст, чтобы сохранить изменения.'
        : 'Не удалось сохранить текст. Скачайте TXT.';
    }
    notice();
  }
  function saveView() {
    clearTimeout(positionTimer);
    try {
      localStorage.setItem(viewKey, JSON.stringify({
        opened, editing, readingScroll, editorScroll, caret, wordOffset, french:french.checked,
      }));
      viewError = '';
    } catch {
      viewError = 'Не удалось сохранить позицию чтения.';
    }
    notice();
  }
  function trackPosition() {
    if (opened && workspace.dataset.reader !== 'dictionary') {
      if (editing) { editorScroll = editor.scrollTop; caret = editor.selectionStart; }
      else readingScroll = page.scrollTop;
    }
    clearTimeout(positionTimer);
    positionTimer = window.setTimeout(saveView, 150);
  }
  function select(index: number, focus = false) {
    if (index < 0 || index >= wordsOnPage.length) return;
    if (active >= 0) wordsOnPage[active].tabIndex = -1;
    active = index;
    const word = wordsOnPage[index];
    word.tabIndex = 0;
    wordOffset = Number(word.dataset.offset);
    if (focus) word.focus();
  }
  function renderText() {
    if (rendered === editor.value) return;
    const fragment = document.createDocumentFragment();
    const source = editor.value;
    wordsOnPage = [];
    active = -1;
    let position = 0;
    for (const match of source.matchAll(words)) {
      fragment.append(document.createTextNode(source.slice(position, match.index)));
      const word = document.createElement('span');
      word.className = 'reader-word';
      word.setAttribute('role', 'button');
      word.tabIndex = -1;
      word.dataset.index = String(wordsOnPage.length);
      word.dataset.offset = String(match.index);
      word.textContent = match[0];
      wordsOnPage.push(word);
      fragment.append(word);
      position = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(source.slice(position)));
    page.replaceChildren(fragment);
    select(Math.max(0, wordsOnPage.findIndex(word => Number(word.dataset.offset) === wordOffset)));
    rendered = source;
  }
  function renderMode() {
    editor.lang = french.checked ? 'fr' : '';
    page.lang = editor.lang;
    editor.hidden = !editing;
    page.hidden = editing;
    edit.textContent = editing ? 'Читать' : 'Редактировать';
    edit.disabled = editing && !editor.value;
    download.disabled = clear.disabled = !editor.value;
    if (!editing) renderText();
  }
  function restorePosition() {
    if (editing) {
      editor.setSelectionRange(caret, caret);
      editor.scrollTop = editorScroll;
    } else page.scrollTop = readingScroll;
  }
  function setView(view: 'off' | 'reading' | 'dictionary') {
    trackPosition();
    opened = view !== 'off';
    workspace.dataset.reader = view;
    panel.hidden = !opened;
    trigger.setAttribute('aria-expanded', String(opened && (view === 'reading' || !compact())));
    trigger.textContent = view === 'dictionary' ? 'К тексту' : 'Чтение';
    if (view === 'reading') restorePosition();
    saveView();
  }
  function close() {
    clearTimeout(lookupTimer);
    setView('off');
    resetLookup();
    trigger.focus({preventScroll:true});
  }
  function showReading() {
    const returning = workspace.dataset.reader === 'dictionary';
    closeProfile();
    setView('reading');
    const currentWord = returning ? wordsOnPage[active] : undefined;
    (editing ? editor : currentWord ?? get('title')).focus({preventScroll:true});
    restorePosition();
  }
  trigger.onclick = () => {
    if (opened && workspace.dataset.reader === 'reading') close();
    else showReading();
  };
  get('close').onclick = close;
  get('dictionary').onclick = () => {
    clearTimeout(lookupTimer);
    setView('dictionary');
    window.scrollTo({top:0, behavior:'instant'});
    trigger.focus({preventScroll:true});
  };
  function resize() {
    const narrowLayout = compact();
    workspace.toggleAttribute('data-reader-compact', narrowLayout);
    if (!narrowLayout && workspace.dataset.reader === 'dictionary') setView('reading');
    else if (opened && workspace.dataset.reader === 'reading') restorePosition();
  }
  narrow.addEventListener('change', resize);
  let lastWidth = workspace.clientWidth;
  new ResizeObserver(() => {
    const width = workspace.clientWidth;
    if (width === lastWidth) return;
    lastWidth = width;
    resize();
  }).observe(workspace);
  resize();
  edit.onclick = () => {
    clearTimeout(lookupTimer);
    trackPosition();
    editing = !editing;
    saveText();
    renderMode();
    (editing ? editor : wordsOnPage[active] ?? get('title')).focus({preventScroll:true});
    restorePosition();
    saveView();
  };
  function changed() {
    dirty = true;
    download.disabled = clear.disabled = edit.disabled = !editor.value;
    clearTimeout(textTimer);
    textTimer = window.setTimeout(saveText, 250);
    notice();
  }
  editor.oninput = () => { changed(); trackPosition(); };
  editor.addEventListener('select', trackPosition);
  editor.addEventListener('scroll', trackPosition);
  page.addEventListener('scroll', trackPosition);
  window.addEventListener('pagehide', () => { trackPosition(); saveText(); saveView(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveText(); saveView(); }
  });
  french.onchange = () => { clearTimeout(lookupTimer); resetLookup(); renderMode(); saveView(); };

  function replace(text: string, editMode: boolean) {
    clearTimeout(lookupTimer);
    resetLookup();
    editor.value = text;
    editing = editMode || !editor.value;
    editorScroll = readingScroll = caret = 0;
    wordOffset = -1;
    changed();
    renderMode();
    (editing ? editor : get('title')).focus({preventScroll:true});
    restorePosition();
    saveText();
    saveView();
  }
  get('import').onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    if (editor.value && !confirm('Заменить текущий текст содержимым файла?')) return;
    const id = ++fileRequest, before = editor.value;
    error.hidden = true;
    try {
      const text = new TextDecoder('utf-8', {fatal:true}).decode(await selected.arrayBuffer());
      if (id !== fileRequest || !opened) return;
      if (editor.value !== before && !confirm('Текст изменился. Заменить его содержимым файла?')) return;
      replace(text, false);
    } catch {
      if (id !== fileRequest) return;
      error.textContent = 'Не удалось открыть файл. Выберите текстовый файл в UTF-8.';
      error.hidden = false;
    }
  };
  clear.onclick = () => {
    if (!confirm('Очистить сохранённый текст?')) return;
    fileRequest++;
    error.hidden = true;
    replace('', true);
  };
  download.onclick = () => {
    const url = URL.createObjectURL(new Blob([editor.value], {type:'text/plain;charset=utf-8'}));
    Object.assign(document.createElement('a'), {href:url, download:'slovar-reader.txt'}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function openWord(word: HTMLElement) {
    const index = Number(word.dataset.index);
    if (!word.isConnected || wordsOnPage[index] !== word) return;
    select(index);
    trackPosition();
    if (compact()) {
      setView('dictionary');
      trigger.focus({preventScroll:true});
    }
    lookup(word.textContent ?? '', french.checked);
  }
  function target(event: Event) { return (event.target as HTMLElement).closest<HTMLElement>('.reader-word'); }
  page.onclick = event => {
    clearTimeout(lookupTimer);
    const word = target(event);
    if (!word || event.detail > 1 || event.shiftKey || event.ctrlKey || event.metaKey ||
      event.altKey || window.getSelection()?.toString()) return;
    // Let native double-click and drag selection finish before opening an article.
    const show = () => { if (!window.getSelection()?.toString()) openWord(word); };
    if (event.detail === 0) show();
    else lookupTimer = window.setTimeout(show, 350);
  };
  page.ondblclick = () => clearTimeout(lookupTimer);
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target as Node)) clearTimeout(lookupTimer);
  });
  page.onkeydown = event => {
    const word = target(event);
    if (!word || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const index = Number(word.dataset.index);
    if (event.key === 'Enter' || event.key === ' ') openWord(word);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      select(index + (event.key === 'ArrowRight' ? 1 : -1), true);
      trackPosition();
    } else return;
    event.preventDefault();
  };
  notice();
  renderMode();
  workspace.dataset.reader = opened ? 'reading' : 'off';
  panel.hidden = !opened;
  trigger.setAttribute('aria-expanded', String(opened));
  if (opened) {
    restorePosition();
    if (!editing && document.fonts.status !== 'loaded') void document.fonts.ready.then(() => {
      if (opened && !editing && workspace.dataset.reader === 'reading') restorePosition();
    });
  }
}
