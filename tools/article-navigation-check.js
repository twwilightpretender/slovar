import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Invoked by fr-browser-check.js against the built app and a disposable profile.
export async function checkArticleNavigation({ send, evaluate, query, enter, click, profile }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate(() => { if (!document.querySelector('#fr-panel').hidden) document.querySelector('.fr-close').click(); });
  const words = ['départ', 'été', 'Größe', 'λόγος', 'слово', 's’habiller', 'contre-pied'];
  const files = [];
  for (let i = 0; i < 3; i++) {
    const file = path.join(profile, `navigation-${i}.gls`);
    const entries = [...words, ...(i === 1 ? [] : ['absent-source'])].map((word, n) =>
      `${word}\n<p><span id="plain">${words.filter(w => w !== word).join(' ')}</span> <span id="missing">introuvablexyz</span> <span id="fallback-word">absent-source</span> <a href="bword:été" id="link">été</a> <button id="button">été</button> <span contenteditable="true" id="edit">été</span></p>${'<p>article filler</p>'.repeat((i + 1) * (n % 2 ? 18 : 32))}`);
    // Same title deliberately: matching by dictionary name must fail this suite.
    await writeFile(file, `### Glossary title: Same title\n### Glossary section:\n${entries.join('\n\n')}\n`);
    files.push(file);
  }
  const drag = { items: [], files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await send('Input.dispatchDragEvent', { type, x: 700, y: 300, data: drag });
  await query('window.__dbg?.state.ready && window.__dbg.state.sources.length === 3');
  const heading = word => query(`document.querySelector('#out h1')?.textContent === ${JSON.stringify(word)}`);
  const typed = async word => {
    await evaluate(() => { window.__previousArticle = document.querySelector('#out h1'); });
    await enter('#q', word);
    await query(`document.querySelector('#out h1') !== window.__previousArticle && document.querySelector('#out h1')?.textContent === ${JSON.stringify(word)}`);
  };
  const index = await evaluate(() => window.__dbg.state.sources.findIndex(s => s.main.name === 'navigation-1.gls'));
  await typed('départ');
  const dictionaryOrder = await evaluate(() => [...document.querySelectorAll('#out .body')].map(el => +el.dataset.dict));
  const body = `.body[data-dict="${index}"]`;
  const viewSource = () => evaluate(body => {
    const card = document.querySelector(body).closest('.card');
    // Give sticky positioning a frame to settle, and put the reading line inside this card.
    window.scrollBy(0, card.getBoundingClientRect().top - document.querySelector('.search').getBoundingClientRect().bottom - 12);
  }, body);
  const position = async (selector = '#plain', word) => evaluate(({ body, selector, word }) => {
    const host = document.querySelector(body), el = host.shadowRoot.querySelector(selector);
    el.scrollIntoView({ block: 'center' });
    if (word) {
      const node = el.firstChild, offset = node.textContent.indexOf(word);
      const range = document.createRange(); range.setStart(node, offset + 1); range.setEnd(node, offset + 2);
      const r = range.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, { body, selector, word });
  const mouse = async (point, count = 1, button = 'left', modifiers = 0) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, button, clickCount: count, modifiers, ...point });
  };
  const double = async (selector, word, modifiers = 0) => {
    const p = await position(selector, word); await mouse(p, 1, 'left', modifiers); await mouse(p, 2, 'left', modifiers);
  };
  const anchored = async () => {
    await query(`Math.abs(document.querySelector(${JSON.stringify(body)}).closest('.card').getBoundingClientRect().top - (document.querySelector('.search').getBoundingClientRect().bottom + 18)) < 3`);
    assert.equal(await evaluate(() => document.querySelectorAll('#out .card').length), 3);
    assert.deepEqual(await evaluate(() => [...document.querySelectorAll('#out .body')].map(el => +el.dataset.dict)), dictionaryOrder, 'Dictionary ordering is preserved');
  };
  // The Classic sidebar jump must leave the entire heading below sticky search.
  await evaluate(i=>document.querySelector('#dictlist .dict[data-i="'+i+'"]').click(),index);
  await anchored();
  // Use the browser clipboard and real Ctrl+V, including the native input event.
  await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  const paste = async (word, focused) => {
    await evaluate(async ({ word, focused }) => {
      await navigator.clipboard.writeText(word);
      if (focused) { const q = document.querySelector('#q'); q.focus({ preventScroll: true }); q.select(); }
      else document.activeElement?.blur();
    }, { word, focused });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86 });
  };
  for (const focused of [true, false]) {
    await typed('départ');
    await viewSource(); // no explicit click: use the card at the reference line
    await paste('ete', focused);
    try { await heading('été'); await anchored(); } catch (error) {
      console.error('Paste regression', focused, await evaluate(() => ({ value:document.querySelector('#q').value, active:document.activeElement?.id, suggestion:document.querySelector('#sug').textContent, heading:document.querySelector('#out h1')?.textContent, profile:document.querySelector('.workspace').dataset.profile, scrollY, cards:[...document.querySelectorAll('#out .card')].map(e=>[e.querySelector('.body').dataset.dict,e.getBoundingClientRect().top]) })));
      throw error;
    }
  }
  // Simulate a resource above the destination finishing after initial layout.
  await evaluate(() => {
    const root = document.querySelector('#out .card .body').shadowRoot;
    root.querySelector('.art').style.minHeight = '2400px';
  });
  await anchored();
  // An old click on an offscreen dictionary must not beat the current viewport.
  await typed('départ');
  await click('#out .card:first-of-type header');
  await viewSource(); await paste('ete', true); await heading('été'); await anchored();
  await viewSource(); await paste('absent-source', true); await heading('absent-source');
  await query('window.scrollY === 0');
  await typed('départ'); await position(); await typed('été'); await query('window.scrollY === 0');
  for (const word of words.slice(1)) {
    await typed('départ'); await double('#plain', word); await heading(word); await anchored();
  }
  await typed('départ'); await double('#fallback-word'); await heading('absent-source'); await query('window.scrollY === 0');
  await typed('départ');
  await double('#missing');
  await query('document.querySelector("#sug").classList.contains("open")');
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  await paste('déparx', true); // fuzzy suggestion must never auto-open
  await query('document.querySelector("#sug").classList.contains("open")');
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  // Untrusted article controls are sanitized. Separately test navigation guards
  // with trusted, locally constructed DOM controls.
  await evaluate(body=>{
    const root=document.querySelector(body).shadowRoot;
    if(root.querySelector('#button') || root.querySelector('#edit')?.hasAttribute('contenteditable'))throw Error('Imported controls must not be active');
    const original=root.querySelector('#edit');
    const button=document.createElement('button');button.id='trusted-button';button.type='button';button.textContent=original.textContent;
    const edit=document.createElement('span');edit.id='trusted-edit';edit.contentEditable='true';edit.textContent=original.textContent;
    original.after(button,edit);
  },body);
  for (const selector of ['#trusted-button', '#trusted-edit']) {
    await double(selector);
    assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  }
  // Test actual native selection and copying, independent of headless CDP drag limitations.
  // Shift-click extends the native selection without triggering double-click navigation.
  await double('#plain', 'été', 2); // modified clicks preserve the article
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  await typed('départ');
  const point = await position('#plain', 'été');
  const end = await position('#plain', 'λόγος');
  await mouse(point);
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  await mouse(end, 1, 'left', 8);
  const selected = await evaluate(body => {
    const root = document.querySelector(body).shadowRoot;
    return root.getSelection?.()?.toString() || getSelection()?.toString();
  }, body);
  assert.match(selected, /Größe/, 'Native text range selection survives');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'c', code: 'KeyC', modifiers: 2, windowsVirtualKeyCode: 67 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'c', code: 'KeyC', modifiers: 2, windowsVirtualKeyCode: 67 });
  assert.equal(await evaluate(() => navigator.clipboard.readText()), selected, 'Native selection remains copyable');
  await mouse(await position('#link'), 2); await heading('été'); await query('window.scrollY === 0');
  await typed('départ'); await viewSource();
  await paste('été', true); await paste('λόγος', true); await heading('λόγος');
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'λόγος');
  // A stale article resource build must not overwrite the latest navigation.
  await evaluate(() => { void window.__dbg.show('départ'); void window.__dbg.show('слово'); });
  await heading('слово');
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'слово');
  await typed('départ');
  // Double taps must retain normal touch selection/zoom behavior.
  const touchPoint = await position('#plain', 'été');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (let i = 0; i < 2; i++) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchPoint, id: 1 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(await evaluate(() => document.querySelector('#out h1').textContent), 'départ');
  console.log('Article navigation: clipboard, source identity, fallback, Unicode shadow double click, controls, selection and stale renders OK');
}
