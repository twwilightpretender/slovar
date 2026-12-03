import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

export async function checkThematicMentions({ send, evaluate, query, enter, click, profile }) {
  const folder = path.join(profile, 'Thesauri');
  await mkdir(folder);
  const thematic = path.join(folder, 'fr-fr thesaurus larousse 1.2.dsl');
  const ordinary = path.join(profile, 'ordinary-synthetic.gls');
  await writeFile(thematic, [
    '#NAME "Thèmes synthétiques"', '#INDEX_LANGUAGE "French"', '#CONTENTS_LANGUAGE "French"', '',
    'Verger fictif', '\t[m1]On [b]parler[/b] avant un temps   calme. Puis ÉTE\u0301 et l’été.[/m]',
    'Bordure fictive', '\t[m1]reparler, ete, temps, calme.[/m]', '',
  ].join('\n'));
  await writeFile(ordinary, '### Glossary section:\nVerger fictif\narticle ordinaire témoin\n\nAutre sujet\nparler\n');
  async function drop(...files) {
    const data = { items: [], files, dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await send('Input.dispatchDragEvent', { type, x:660, y:300, data });
    }
  }
  await drop(folder, ordinary);
  await query("window.__dbg?.state.ready && window.__dbg.state.status.filter(s => s.s === 'ready').length === 2");
  await click('#fr-open');
  await enter('#fr-panel input', 'parler');
  const install = await query('document.querySelector(".fr-install button") ? "install" : document.querySelector("[data-section=synonyms]") ? "ready" : ""');
  if (install === 'install') await click('.fr-install button');
  await click('[data-section=synonyms]');
  await query('document.querySelector(".fr-thematic-hit mark")?.textContent === "parler"');
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.fr-thematic-hit strong')].map(e => e.textContent)),
    ['Verger fictif']);
  await click('.fr-thematic-hit summary');
  await query('document.querySelector(".fr-thematic-hit details .fr-local-article")?.textContent.includes("temps   calme")');
  assert.equal(await evaluate(() => document.querySelector('.fr-thematic-hit details').textContent.includes('article ordinaire témoin')), false);
  const toggleSource = () => evaluate(() => {
    const index = window.__dbg.state.sources.findIndex(source => source.format === 'dsl');
    document.querySelector('#dictlist .sw input[data-i="' + index + '"]').click();
  });
  await toggleSource();
  await query('document.querySelector(".fr-thematic-mentions").hidden');
  await toggleSource();
  await query('document.querySelector(".fr-thematic-hit mark")?.textContent === "parler"');

  const hit = await evaluate(async () => {
    const { call, state } = window.__dbg;
    const sourceIds = state.sources.map(source => source.id);
    const search = async q => (await call({ t:'thematic-search', generation:state.thematicGeneration, q, sourceIds })).hits;
    return {
      accent: (await search('éte\u0301')).map(h => [h.heading, h.snippet.match]),
      plain: (await search('ete')).map(h => h.heading),
      apostrophe: (await search("l'été")).map(h => h.snippet.match),
      phrase: (await search('temps calme')).map(h => [h.heading, h.snippet.match]),
      ordinaryExcluded: (await search('parler')).length,
      reference: (await search('parler'))[0],
    };
  });
  assert.deepEqual(hit.accent, [['Verger fictif', 'ÉTE\u0301']]);
  assert.deepEqual(hit.plain, ['Bordure fictive']);
  assert.deepEqual(hit.apostrophe, ['l’été']);
  assert.deepEqual(hit.phrase, [['Verger fictif', 'temps   calme']]);
  assert.equal(hit.ordinaryExcluded, 1);
  await drop(ordinary);
  await query('window.__dbg.state.ready && window.__dbg.state.sources.length === 1 && document.querySelector(".fr-thematic-mentions").hidden');
  const stale = await evaluate(async ({ generation, sourceId, entry }) => {
    const { call } = window.__dbg;
    const r = await call({ t:'thematic-article', generation, sourceId, entry });
    const s = await call({ t:'thematic-search', generation, sourceIds:[sourceId], q:'parler' });
    return [r.article, s.hits];
  }, hit.reference);
  assert.deepEqual(stale, [null, []]);
  console.log('Synthetic thematic DSL: exact mentions, source-specific original, Unicode and stale generation OK');
}

export async function checkReaderLibrary({ send, evaluate, query, click, profile }) {
  await send('Emulation.setDeviceMetricsOverride', { width:1280, height:900, deviceScaleFactor:1, mobile:false });
  const original = 'Un texte à lire.\n\n'.repeat(100);
  // Populate the legacy single-document keys through the UI before reload.
  // This avoids racing the application's pagehide autosave.
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:900,deviceScaleFactor:1,mobile:false});
  await click('#reader-open');
  await evaluate(text=>{
    const ed=document.querySelector('#reader-text');
    ed.value=text;ed.dispatchEvent(new Event('input',{bubbles:true}));
  },original);
  await click('#reader-french');
  await click('#reader-edit');
  await query('document.querySelector("#reader-page")?.textContent.length > 1000');
  await evaluate(()=>{const page=document.querySelector('#reader-page');page.scrollTop=240;page.dispatchEvent(new Event('scroll'));});
  await query('JSON.parse(localStorage.getItem("reader-view-v1")||"{}").readingScroll === 240');
  assert.equal(await evaluate(()=>localStorage.getItem('reader-library-v1')),null);
  await send('Page.reload');
  try { await query('document.fonts.ready.then(() => document.querySelector("#reader-page")?.scrollTop === 240)'); }
  catch(e) { console.error(await evaluate(()=>({
    saved:localStorage.getItem('reader-view-v1'),txt:localStorage.getItem('reader-text-v1')?.length,
    page:document.querySelector('#reader-page')?.scrollTop, height:document.querySelector('#reader-page')?.scrollHeight,
    client:document.querySelector('#reader-page')?.clientHeight, state:document.querySelector('.workspace')?.dataset.reader,
    hidden:document.querySelector('#reader-panel')?.hidden, error:document.querySelector('#reader-error')?.textContent,
  }))); throw e; }
  assert.equal(await evaluate(() => document.querySelector('#reader-french').checked), false);
  assert.equal(await evaluate(() => document.querySelector('#reader-count').textContent), 'Слов: 400');
  const legacy = await evaluate(() => document.querySelector('#reader-document').value);
  const fixture = path.join(profile, 'second-synthetic.txt');
  await writeFile(fixture, Buffer.from('\ufeffUn été.\n', 'utf16le'));
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId:root.nodeId, selector:'#reader-file' });
  await send('DOM.setFileInputFiles', { nodeId, files:[fixture] });
  await query(String.raw`document.querySelector("#reader-page").textContent === "Un été.\n" && document.querySelector("#reader-document").options.length === 2`);
  const imported = await evaluate(() => document.querySelector('#reader-document').value);
  await click('#reader-french');

  const pick = id => evaluate(value => {
    const select = document.querySelector('#reader-document');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles:true }));
  }, id);
  await pick(legacy);
  assert.deepEqual(await evaluate(() => [
    document.querySelector('#reader-page').scrollTop,
    document.querySelector('#reader-french').checked,
    document.querySelector('#reader-page').textContent,
  ]), [240, false, original]);
  await pick(imported);
  assert.equal(await evaluate(() => document.querySelector('#reader-french').checked), true);

  await send('Page.enable');
  async function dialog(button, options) {
    await evaluate(id => { setTimeout(() => document.querySelector('#reader-' + id).click(), 0); }, button);
    for (let i = 0; i < 10; i++) {
      try { await send('Page.handleJavaScriptDialog', options); return; }
      catch (error) {
        if (i === 9) throw error;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }
  }
  await dialog('rename', { accept:true, promptText:'Texte renommé' });
  await query('document.querySelector("#reader-document").selectedOptions[0].textContent === "Texte renommé"');
  const exported = await evaluate(async () => {
    const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    let bytes, filename;
    try {
      URL.createObjectURL = blob => { bytes = blob.text(); return create(blob); };
      HTMLAnchorElement.prototype.click = function () { filename = this.download; };
      document.querySelector('#reader-export').click();
      return [filename, await bytes];
    } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
  });
  assert.deepEqual(exported, ['Texte renommé.txt', 'Un été.\n']);
  await dialog('add', { accept:true, promptText:'Brouillon' });
  await query('document.querySelector("#reader-document").options.length === 3');
  const draft = await evaluate(imported => {
    const select = document.querySelector('#reader-document');
    const draft = select.value;
    const editor = document.querySelector('#reader-text');
    editor.value = 'Brouillon synthétique';
    editor.dispatchEvent(new Event('input'));
    for (const [id, value] of [['size', '25'], ['width', '55']]) {
      const option = document.querySelector('#reader-' + id);
      option.value = value;
      option.dispatchEvent(new Event('input'));
      option.dispatchEvent(new Event('change'));
    }
    const set = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = function(key, value) {
        if (key === 'reader-text-v1:' + draft) throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
        return set.call(this, key, value);
      };
      select.value = imported;
      select.dispatchEvent(new Event('change', { bubbles:true }));
    } finally { Storage.prototype.setItem = set; }
    return draft;
  }, imported);
  assert.equal(await evaluate(() => document.querySelector('#reader-document').value), draft);
  assert.equal(await evaluate(() => document.querySelector('#reader-text').value), 'Brouillon synthétique');
  await pick(imported);
  await pick(draft);
  assert.equal(await evaluate(() => document.querySelector('#reader-text').value), 'Brouillon synthétique');
  await dialog('delete', { accept:false });
  assert.equal(await evaluate(() => document.querySelector('#reader-document').options.length), 3);
  await dialog('delete', { accept:true });
  await query('document.querySelector("#reader-document").options.length === 2');
  await pick(imported);
  await send('Page.reload');
  await query(String.raw`document.querySelector("#reader-page")?.textContent === "Un été.\n"`);
  assert.deepEqual(await evaluate(() => [
    document.querySelector('#reader-document').selectedOptions[0].textContent,
    getComputedStyle(document.querySelector('#reader-page')).fontSize,
    document.querySelector('#reader-width').value,
  ]), ['Texte renommé', '25px', '55']);
  await click('#reader-close');
  console.log('Synthetic reader library: legacy text and position, UTF-16 import, save on switch, rename, delete, export and preferences OK');
}
