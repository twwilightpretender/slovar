import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const syn = '[data-profile-section=synonyms]';
const comparison = '.fr-synonym-compare';
const exactArticle = word => `!document.querySelector('#out').hidden && document.querySelector('#out h1')?.textContent === ${JSON.stringify(word)}`;
const pageText = () => document.querySelector('#reader-page').textContent;
async function capture(send,name) {
  if(!process.env.SLOVAR_SCREENSHOTS)return;
  const {data}=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,name+'.png'),Buffer.from(data,'base64'));
}

export async function checkSynonyms({click, enter, evaluate, key, query, send}) {
  await enter('#fr-panel input', 'parler');
  await query('!!document.querySelector("[data-section=synonyms]")');
  await click('[data-section=synonyms]');
  await query(`document.querySelector('${comparison}') && !document.querySelector('${syn}').hidden`);
  assert.deepEqual(await evaluate(s => [...document.querySelectorAll(s + ' .fr-synonym-groups h4')].slice(0, 2).map(h => h.textContent), syn),
    ['(Verbe)', '(Nom)']);
  await evaluate(s => {
    const select = document.querySelector(s + ' select');
    select.value = 'Nom';
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }, syn);
  assert.deepEqual(await evaluate(s => [...document.querySelectorAll(s + ' .fr-synonym-groups h4')].map(h => h.textContent), syn), ['(Nom)']);
  await click(comparison + ' > summary');
  async function fill(index, value) {
    await click(`${comparison} input:nth-child(${index})`);
    await key('a', 'KeyA', 2);
    await send('Input.insertText', {text:value});
  }
  await fill(1, 'rapide');
  await fill(2, 'prompt');
  await click(comparison + ' [type=submit]');
  await query("document.querySelectorAll('.fr-synonym-columns > div').length === 2");
  assert.deepEqual(await evaluate(() => {
    const column = document.querySelector('.fr-synonym-columns > div');
    const lists = column.querySelectorAll(':scope > .fr-synonym-words');
    return [
      [...column.querySelectorAll(':scope > h4')].map(h => h.textContent),
      [...lists[0].querySelectorAll('button')].some(b => b.textContent === 'agile'),
      [...lists[1].querySelectorAll('button')].some(b => b.textContent === 'cursif'),
    ];
  }), [['Общие', 'Только в этом списке'], true, true]);
  await capture(send,'12-synonyms-compare');
  await fill(3, 'introuvablexyz');
  await click(comparison + ' [type=submit]');
  await query("document.querySelectorAll('.fr-synonym-columns > div').length === 3");
  assert.match(await evaluate(() => document.querySelector('.fr-synonym-columns > div:last-child').textContent), /нет списка синонимов/);
  await enter('#fr-panel input', 'fin');
  await query(`document.querySelector('${syn} .fr-synonym-groups h4')?.textContent === '(Adverbe Adjectif Nom)'`);
  assert.deepEqual(await evaluate(s => [...document.querySelectorAll(s + ' .fr-synonym-groups h4')].map(h => h.textContent), syn),
    ['(Adverbe Adjectif Nom)', '(nom)', '(nom)']);
  await enter('#fr-panel input', 'abaca');
  await query(`document.querySelector('${syn} .fr-synonym-words button')?.textContent === 'chanvre'`);
  await click(syn + ' .fr-synonym-words button');
  await query(exactArticle('chanvre'));
  console.log('myThes source groups, POS filter, arbitrary comparison, missing data and article navigation OK');
}

export async function checkReader({click, evaluate, key, query, send, profile}) {
  await send('Emulation.setDeviceMetricsOverride', {width:1280, height:900, deviceScaleFactor:1, mobile:false});
  await evaluate(() => { if (!document.querySelector('#fr-panel').hidden) document.querySelector('.fr-close').click(); });
  const second = path.join(profile, 'reader-test.gls');
  await writeFile(second, '### Glossary section:\nrésolvions\nsecond exact article\n\nsuivre\n<p>article suivre</p>\n\nGröße\narticle allemand\n');
  const fixture = path.join(profile, 'test.gls');
  const drag = {items:[], files:[fixture, second], dragOperationsMask:1};
  for (const type of ['dragEnter','dragOver','drop']) await send('Input.dispatchDragEvent', {type, x:680, y:300, data:drag});
  await query('window.__dbg?.state.ready && window.__dbg.state.sources.length === 2');
  await evaluate(() => document.querySelector('.star').click());
  await click('#favmode');
  assert.equal(await evaluate(() => document.querySelector('#scope .on').dataset.scope), '__fav');

  const file = path.join(profile, 'reader-input.txt');
  const line = '  résolvions suis\tGröße <img src="bad" onerror="window.__readerExecuted=true">\n\n  l’été contre‑pied vient-il\n';
  const original = line + ('\n  Un paragraphe  avec des espaces.\n').repeat(75);
  await writeFile(file, original);
  await click('#reader-open');
  const {root} = await send('DOM.getDocument');
  const {nodeId} = await send('DOM.querySelector', {nodeId:root.nodeId, selector:'#reader-file'});
  await send('DOM.setFileInputFiles', {nodeId, files:[file]});
  await query("document.querySelector('#reader-page .reader-word')?.textContent === 'résolvions'");
  assert.equal(await evaluate(pageText), original);
  assert.equal(await evaluate(() => document.querySelector('#reader-page img')), null);
  assert.equal(await evaluate(() => !!window.__readerExecuted), false);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('#reader-page .reader-word')].slice(0, 9).map(w => w.textContent)),
    ['résolvions', 'suis', 'Größe', 'img', 'src', 'bad', 'onerror', 'window', 'readerExecuted']);
  assert.ok(await evaluate(() => ['l’été', 'contre‑pied', 'vient-il'].every(word =>
    [...document.querySelectorAll('#reader-page .reader-word')].some(span => span.textContent === word))));

  // Paste through the actual clipboard and verify the dictionary shortcut did not run.
  await click('#reader-edit');
  await send('Browser.grantPermissions', {permissions:['clipboardReadWrite', 'clipboardSanitizedWrite']});
  await evaluate(async () => {
    const editor = document.querySelector('#reader-text');
    editor.focus();
    editor.setSelectionRange(0, 0);
    await navigator.clipboard.writeText('  \t\n');
  });
  for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent', {
    type, key:'v', code:'KeyV', modifiers:2, windowsVirtualKeyCode:86,
  });
  const saved = '  \t\n' + original;
  await query(`document.querySelector('#reader-text').value === ${JSON.stringify(saved)}`);
  assert.equal(await evaluate(() => document.querySelector('#q').value), '');
  await click('#reader-edit');
  assert.equal(await evaluate(pageText), saved);

  await click('#reader-page .reader-word:first-of-type');
  await query(exactArticle('résolvions'));
  assert.equal(await evaluate(() => document.querySelectorAll('#out .card').length), 2);
  assert.equal(await evaluate(() => document.querySelector('#reader-lookup').hidden), true);
  assert.equal(await evaluate(() => {
    const reader = document.querySelector('#reader-panel').getBoundingClientRect();
    return reader.width > 0 && reader.right <= document.querySelector('main').getBoundingClientRect().left;
  }), true);
  const point = await evaluate(() => {
    const box = document.querySelector('#reader-page [data-index="1"]').getBoundingClientRect();
    return {x:(box.left + box.right) / 2, y:(box.top + box.bottom) / 2};
  });
  for (const clickCount of [1,2]) {
    for (const type of ['mousePressed','mouseReleased']) {
      await send('Input.dispatchMouseEvent', {type, button:'left', clickCount, ...point});
    }
  }
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(await evaluate(() => getSelection().toString().trim()), 'suis');
  assert.equal(await evaluate(() => document.querySelector('#reader-lookup').hidden), true);
  await evaluate(() => getSelection().removeAllRanges());
  await capture(send,'13-reader-desktop');
  await evaluate(() => document.querySelector('#reader-page .reader-word:first-of-type').focus());
  await key('ArrowRight');
  assert.equal(await evaluate(() => document.activeElement.textContent), 'suis');
  await key('Enter');
  await query("Array.from(document.querySelectorAll('#reader-lookup button')).some(b=>b.textContent.startsWith('suivre ·'))");
  assert.ok(await evaluate(() => [...document.querySelectorAll('#reader-lookup button')].some(b=>b.textContent.startsWith('être ·'))));
  assert.equal(await evaluate(() => document.querySelector('#out').hidden), true);
  assert.equal(await evaluate(() => JSON.parse(localStorage.getItem('recent')).includes('suis')), false);
  await evaluate(() => [...document.querySelectorAll('#reader-lookup button')].find(b=>b.textContent.startsWith('suivre ·')).click());
  await query(exactArticle('suivre'));
  assert.match(await evaluate(() => document.querySelector('#out .body').shadowRoot.textContent), /article suivre/);

  await click('#reader-french');
  await click('#reader-settings-toggle');
  await click('#reader-page [data-index="1"]');
  await query("document.querySelector('#reader-lookup p').textContent.includes('Точного совпадения нет.')");
  assert.equal(await evaluate(() => document.querySelectorAll('#reader-lookup button').length), 0);
  await click('#reader-page [data-index="2"]');
  await query(exactArticle('Größe'));
  await click('#reader-french');
  await click('#reader-settings-toggle');
  if(!await evaluate(()=>document.body.classList.contains('drawer')))await click('#reader-menu');
  await click('#favmode');
  if(await evaluate(()=>document.body.classList.contains('drawer')))await click('#scrim');

  await send('Emulation.setDeviceMetricsOverride', {width:390, height:844, deviceScaleFactor:1, mobile:true});
  await query("getComputedStyle(document.querySelector('main')).display === 'none'");
  const touch = await evaluate(() => {
    const node=document.querySelector('#reader-page [data-index="0"]');
    node.scrollIntoView({block:'center'});
    const r=node.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  });
  // A desktop-to-mobile viewport change animates the dictionary drawer out.
  // Wait for the word to receive pointer events before dispatching a real tap.
  await query(`document.elementFromPoint(${touch.x},${touch.y})?.closest('.reader-word')?.dataset.index === '0'`);
  await capture(send,'14-reader-mobile-before');
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  try { await query(exactArticle('résolvions')); } catch(error) {
    console.error(await evaluate(()=>({
      reader:document.querySelector('.workspace').dataset.reader,
      compact:document.querySelector('.workspace').dataset.readerCompact,
      word:document.querySelector('#reader-page [data-index="0"]').getBoundingClientRect().toJSON(),
      selection:getSelection()?.toString(), output:document.querySelector('#out').textContent?.slice(0,200),
      lookup:document.querySelector('#reader-lookup').textContent,
    })));
    throw error;
  }
  await query("getComputedStyle(document.querySelector('#reader-panel')).display === 'none'");
  await click('#reader-open');
  const y = await evaluate(() => {
    const page = document.querySelector('#reader-page');
    page.scrollTop = 500;
    return page.scrollTop;
  });
  assert.ok(y > 0);
  await capture(send,'14-reader-mobile');
  await click('#reader-dictionary');
  await query("getComputedStyle(document.querySelector('#reader-panel')).display === 'none'");
  await click('#fr-open');
  await query("document.querySelector('#fr-panel').getClientRects().length > 0");
  await click('.fr-close');
  await click('#reader-open');
  assert.equal(await evaluate(() => document.querySelector('#reader-page').scrollTop), y);
  assert.equal(await evaluate(() => document.documentElement.scrollWidth), 390);
  await send('Page.enable');
  await evaluate(() => { setTimeout(() => document.querySelector('#reader-clear').click(), 0); });
  let blocked = true;
  for (let i = 0; i < 10 && blocked; i++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    try { await send('Page.handleJavaScriptDialog', {accept:false}); blocked = false; }
    catch (error) { if (i === 9) throw error; }
  }
  assert.equal(await evaluate(pageText), saved);
  await send('Emulation.setDeviceMetricsOverride', {width:1280, height:900, deviceScaleFactor:1, mobile:false});
  await evaluate(() => { document.querySelector('#reader-page').scrollTop = 600; });
  await query("JSON.parse(localStorage.getItem('reader-view-v1')).readingScroll === 600");
  return saved;
}

export async function checkOfflineReader({click, evaluate, query}, saved) {
  await query('document.fonts.ready.then(() => !document.querySelector("#reader-panel").hidden)');
  assert.equal(await evaluate(pageText), saved);
  assert.equal(await evaluate(() => document.querySelector('#reader-page').scrollTop), 600);
  await click('#reader-close');
  console.log('Reader TXT import, native paste, literal text, exact articles, explicit ambiguity, mobile switching and offline restoration OK');
}
