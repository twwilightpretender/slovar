import {pageSocket} from './browser-page.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer as createVite} from 'vite';

function fixture({installArticleSettings,configure, prepare, appendStyles, formatTlf, grimmArticle, sheets}) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const mount = (name, family, html, native = '', options = {}) => {
    const host = document.createElement('div');
    const card = document.createElement('section');
    card.className = 'card';
    host.className = 'body';
    card.append(host);
    document.body.append(card);
    const root = host.attachShadow({mode:'open'});
    appendStyles(root, sheets);
    const art = document.createElement('div');
    art.className = 'art ' + native;
    const entry = document.createElement('div');
    entry.className = 'entry';
    const stripped = prepare(html, false, options.private).body;
    entry.innerHTML = family === 'grimm' ? grimmArticle(stripped) : stripped;
    art.append(entry);
    if (family === 'tlf') formatTlf(art);
    const before = art.textContent;
    if (options.css) {
      appendStyles(root, [options.css]);
      options.sourceStyles = [root.lastElementChild];
    }
    const nodes = [...art.querySelectorAll('img,table,[data-snd],a,.tr')];
    const toggle = configure(art, name, {sourceId:name, unifiedFont:false, unifiedColor:false, ...options});
    check(art.dataset.apFamily === family, 'family selection ' + name);
    check(art.textContent === before, 'preserve source text ' + name);
    check(nodes.every(node => art.contains(node)), 'preserve resources ' + name);
    root.append(...(toggle ? [toggle] : []), art);
    return {art, entry, root, toggle};
  };
  const mk = 'French/МАКАРОВА.dsl.dz';
  const marked = '<div class="m m1"><b>1)</b> <span class="trn">перевод</span></div>' +
    '<div class="m m3"><span class="ex"><i>un exemple</i></span></div>' +
    '<a href="entry://parler">parler</a><span data-snd="parler.wav">🔊</span>' +
    '<a href="#introduction">source anchor</a><a href="https://example.invalid">source site</a>' +
    '<span onclick="void 0">text</span><template>nested</template><img data-res="test.png">';
  const makarov = mount(mk, 'makarov', marked);
  const {art, toggle} = makarov;
  check(toggle.getAttribute('aria-pressed') === 'false' && art.classList.contains('ap-custom'), 'default style');
  check(toggle.textContent === 'Original' && toggle.dataset.current === 'Book' && !art.textContent.includes(toggle.textContent), 'localization and copy');
  check(!art.querySelector('[onclick],template') && art.querySelector('img[data-res]'), 'sanitized attributes and resources');
  check(art.querySelector('[data-ap-role="sense"] b').textContent === '1)', 'Makarov sense marker');
  check(art.querySelector('[data-ap-role="example"] i').textContent === 'un exemple', 'Makarov example');
  const sense = art.querySelector('[data-ap-role="sense"]');
  check(getComputedStyle(sense.firstElementChild).color === 'rgb(160, 54, 35)', 'enhanced sense number');
  check(getComputedStyle(art.querySelector('.m3')).marginInlineStart === '8px', 'narrow-screen spacing');
  const clicks = [];
  document.addEventListener('click', event => {
    const target = event.composedPath()[0];
    if (target.dataset?.w || target.dataset?.snd) clicks.push(target.dataset.w || target.dataset.snd);
  });
  const link = art.querySelector('[data-w]');
  const audio = art.querySelector('[data-snd]');
  link.focus();
  check(makarov.root.activeElement === link && link.tabIndex === 0 && link.role === 'link', 'entry link keyboard focus');
  link.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true}));
  audio.dispatchEvent(new KeyboardEvent('keydown', {key:' ', bubbles:true, cancelable:true}));
  check(clicks.join('|') === 'parler|parler.wav' && audio.ariaLabel === 'Play sound', 'keyboard delegation');
  check(art.querySelector('a[href="#introduction"]').getAttribute('role') === null, 'native anchors retain behavior');
  check(art.querySelector('a[href^="https:"]').rel === 'noopener noreferrer', 'safe external link');
  toggle.click();
  check(toggle.getAttribute('aria-pressed') === 'true' && getComputedStyle(sense).borderInlineStartWidth === '0px', 'original formatting');
  const reopened = mount(mk, 'makarov', marked);
  check(reopened.toggle.ariaPressed === 'true' && reopened.art.textContent === art.textContent, 'choice restored for source');
  reopened.toggle.click();

  const universal = mount('UniversalFR.ru.ifo', 'universal-fr-ru', '<p><strong>I.</strong> référence</p><p class="example">expression</p>');
  check(universal.art.querySelector('[data-ap-role="label"]').textContent === 'I.', 'UniversalFR.ru section');
  check(getComputedStyle(universal.art.querySelector('.example')).borderInlineStartWidth === '2px', 'UniversalFR.ru example');
  const littre = mount('fr-fr_Dictionnaire_Littré.mdx', 'littre', '<b>ÉTYMOLOGIE</b><br><i>origine</i><p><strong>HISTORIQUE</strong> citation</p>', '', {unifiedFont:true, unifiedColor:true});
  check(littre.art.querySelectorAll('[data-ap-role="section"]').length === 2, 'Littré sections');
  check(!getComputedStyle(littre.art).fontFamily.includes('Georgia'), 'unified font');
  check(getComputedStyle(littre.art.querySelector('[data-ap-role="section"]')).color === 'rgb(88, 85, 82)', 'unified color');
  document.documentElement.dataset.theme = 'dark';
  check(getComputedStyle(littre.art.querySelector('[data-ap-role="section"]')).color === 'rgb(188, 185, 182)', 'dark theme color');

  const grimm = mount('Grimm 2.gls', 'grimm', '<b>I.</b>historischer Text<br><b>1)</b>Beleg', 'dict grimm-native');
  check(grimm.art.querySelectorAll('.grimm-sense').length === 2, 'Grimm native structure');
  const robert = mount('Le_Robert_CLE_Dictionnaire_du_francais.mdx', 'robert', '<div class="robert"><div class="rb-example">un renvoi</div><a href="#" class="robert-tableau-link">Tableau</a></div>', 'dict cle-native');
  check(robert.art.querySelector('.robert-tableau-link').getAttribute('href') === '#', 'Robert references');
  const grand = mount('GrandRobert.mdx', 'robert',
    '<p class="m1"><font><b></b>1. <b>essai</b></font> [ɛsɛ] <b>n.</b></p>' +
    '<p class="m2">Origine</p><p class="m8">❖</p><p class="m6">———</p>' +
    '<p class="m1"><b>I</b> Rubrique</p><p class="m1"><font><b> A </b></font></p>' +
    '<p class="m1"><font><b> 1 </b></font> Définition</p><p class="m8">Note</p><p class="m6">Suite</p>' +
    '<p class="m1">1. Autre sens</p><p class="m1"><font><b></b>2. <b>essai</b></font> n.</p>',
    'dict', {headings:['essai'], css:'.m8{padding-right:20%}'});
  const [title, origin, jewel, rule, section, letter, definition, note, rest, senseRow, second] = grand.entry.children;
  const head = title.querySelector('font b:last-child');
  check(getComputedStyle(grand.entry, '::before').content === 'none' && head.dataset.apRole === 'head', 'one numbered Grand Robert heading');
  check(!title.matches('[data-ap-role="sense"]') && senseRow.dataset.apRole === 'sense', 'homonym is not a numbered sense');
  check(second.querySelector('[data-ap-role="head"]')?.textContent === 'essai', 'later homonym in the same record');
  check(Math.abs(letter.offsetTop - definition.offsetTop) <= 1, 'subsection letter sits beside its first definition');
  check(section.offsetTop - origin.offsetTop - origin.offsetHeight < 42, 'ornament occupies one short line');
  check(note.offsetHeight && rest.offsetHeight, 'ordinary notes using the same classes remain visible');
  grand.art.style.width = '1240px';
  check(grand.entry.clientWidth === grand.art.clientWidth, 'respect the selected reading width');
  grand.art.style.removeProperty('width');
  const bookHeight = grand.entry.offsetHeight;
  const sourceText = grand.entry.textContent;
  grand.toggle.click();
  check(jewel.offsetHeight && rule.offsetHeight && grand.entry.offsetHeight > bookHeight, 'original Robert paragraph spacing');
  grand.toggle.click();
  check(grand.entry.textContent === sourceText && grand.entry.offsetHeight === bookHeight, 'restore Robert layout in place');
  const other = mount('Le Grand Robert.mdx', 'robert', '<p class="m1"><font>1. <b>Autre</b></font> terme</p>', 'dict', {headings:['mot']});
  check(other.entry.dataset.apHeading === 'mot', 'keep the index heading when the numbered text is a definition');
  const tlf = mount('fra-fra_TLF_le_1_1.dsl', 'tlf', '<div class="m m1"><b>I.</b> Définition</div><div class="m m1">• 1. Citation.</div><div class="m m1">AUTEUR, Texte.</div>', 'tlf-native');
  check(tlf.art.querySelectorAll('.tlf-sense,.tlf-quote,.tlf-citation').length === 3, 'TLF native apparatus');
  const oed = mount('OED2024❹V2(网络版).mdx', 'oed', '<div class="entryContent"><div class="senseSect"><p class="def">definition</p><div class="quotationParagraph"><span class="quotation"><b>1880</b> Citation.</span></div></div></div>', 'dict oed-native');
  check(oed.art.querySelector('.quotation b').textContent === '1880', 'OED quotation date');
  const privateCard = mount('UniversalFR.ru.dsl', 'universal-fr-ru', marked, '', {private:true});
  check(!privateCard.art.querySelector('img,[data-snd],[href]'), 'private sanitization retained');
  const unknown = mount('ordinary.gls', undefined, '<div class="m m1">1. ordinary entry</div>');
  check(unknown.toggle && unknown.art.classList.contains('ap-custom'), 'shared typography for unknown sources');
  const styled = mount('sample.mdx', 'universal-fr-ru',
    '<span class="tr">[paʁ.le]</span> <span class="p">verb</span>' +
    '<p class="rule" style="font-family:Arial;font-size:30px"><b>1.</b> parler <span class="trn">говорить</span></p>' +
    '<p class="example">Je voudrais parler.</p><span style="font-family:Charis SIL">ɲ</span>' +
    '<table style="width:1600px"><tr><td style="min-width:860px">first</td><td>second</td></tr></table>',
    'dict', {sourceTitle:'Lingvo Universal · FR→RU', headings:['parler'], unifiedFont:true, css:'.rule{font-family:Verdana;font-size:26px}'});
  const table = styled.entry.querySelector('table');
  const line = styled.entry.querySelector('p');
  const range = document.createRange();
  range.selectNodeContents(line);
  const quote = range.toString();
  check(styled.entry.dataset.apHeading === 'parler' && styled.entry.hasAttribute('data-ap-inline'), 'index heading and transcription');
  check(!line.style.fontSize && !getComputedStyle(line).fontFamily.includes('Verdana'), 'unification');
  check(table.clientWidth <= styled.art.clientWidth && table.scrollWidth > table.clientWidth, 'table scrolls locally');
  check(getComputedStyle(table.previousElementSibling).fontFamily.includes('Charis'), 'special glyph font');
  const modal = document.createElement('div');
  modal.innerHTML = '<div class="srow"><button id="fsm">−</button><button id="fsp">+</button></div>';
  document.body.append(modal);
  let size = 16;
  const set = value => { size = value; document.documentElement.style.setProperty('--fs', size + 'px'); };
  modal.querySelector('#fsp').onclick = () => set(size + 2);
  installArticleSettings(modal, {get:()=>size, set, initial:16});
  const preview = modal.querySelector('#article-preview').shadowRoot.querySelector('.art');
  const field = (name, value) => {
    const select = modal.querySelector('#article-' + name);
    select.value = value;
    select.dispatchEvent(new Event('change'));
    check(localStorage.getItem('article-' + name) === value, 'persist ' + name);
  };
  const book = styled.art.offsetHeight;
  field('density', 'compact');
  check(grand.entry.offsetHeight < bookHeight && grand.entry.scrollWidth <= grand.entry.clientWidth, 'compact Robert on a narrow screen');
  check(styled.art.offsetHeight < book && styled.toggle.dataset.current === 'Compact', 'compact layout');
  field('font', 'sans');
  field('spacing', 'loose');
  field('contrast', 'high');
  modal.querySelector('#fsp').click();
  for (const article of [styled.art, preview]) {
    const css = getComputedStyle(article);
    check(css.fontSize === '18px' && css.fontFamily.includes('system-ui') && Math.abs(parseFloat(css.lineHeight) - 33.3) < .1, 'preview and source match');
    check(getComputedStyle(article.querySelector('.p')).fontWeight === '650', 'strong labels');
  }
  styled.toggle.click();
  check(!styled.art.classList.contains('ap-custom') && unknown.art.classList.contains('ap-custom'), 'single-source exception');
  check(JSON.parse(localStorage.getItem('article-originals-v1')).join('|') === 'sample.mdx', 'persist source id');
  check(line.style.fontSize === '30px' && getComputedStyle(line).fontFamily === 'Arial', 'restore inline formatting');
  check(styled.root.lastElementChild === styled.art && styled.root.querySelector('style:last-of-type').textContent.includes('Verdana'), 'restore source stylesheet');
  modal.querySelector('#article-reset').click();
  check(!styled.art.classList.contains('ap-custom') && unknown.toggle.dataset.current === 'Book' && size === 16, 'reset preferences only');
  modal.querySelector('#article-reset-originals').click();
  check(styled.art.classList.contains('ap-custom') && localStorage.getItem('article-originals-v1') === '[]', 'clear exceptions');
  check(styled.entry.querySelector('table') === table && range.toString() === quote && range.startContainer === line, 'selection and table identity');
  localStorage.setItem('article-original:legacy.gls','1');
  const legacy = mount('legacy.gls', undefined, '<p>text</p>');
  check(legacy.toggle.ariaPressed === 'true' && !localStorage.getItem('article-original:legacy.gls'), 'legacy exception transfer');
  const classic = document.documentElement;
  delete classic.dataset.platinum;
  classic.lang = 'ru';
  const ru = mount('Oxford Dictionary of English.mdx', undefined, '<p>ambiguous 1. 2. text</p>');
  check(ru.toggle.textContent === 'Оригинал' && !ru.art.querySelector('[data-ap-role]'), 'Classic labels and ambiguous data');
}

// Synthetic DSL markup only. Isolate annotation, dark color adaptation and the
// first forced layout from file access, decompression and HTML sanitization.
function benchmark({configure, appendStyles, adaptColors, base, styles}) {
  const host = document.createElement('div');
  host.style.font = '19px Georgia';
  document.body.prepend(host);
  const root = host.attachShadow({mode:'open'});
  appendStyles(root, [base, styles]);
  const art = document.createElement('div');
  art.className = 'art';
  art.style.setProperty('--fs', '19px');
  const rows = '<div class="m m1"><b>1.</b> <span class="p">verb</span> <b>parler</b> <span class="trn" style="color:#002a51">говорить</span></div>' +
    '<div class="m m2"><span class="ex" style="color:#003a51">Je voudrais parler au professeur.</span> … </div>';
  art.innerHTML = '<div class="entry">' + rows.repeat(2500) + '</div>';
  const before = art.textContent;
  const start = performance.now();
  const button = configure(art, 'Makarov.gls', {sourceId:'performance', headings:['parler'], unifiedFont:false, unifiedColor:false});
  root.append(button, art);
  adaptColors(art, true);
  const height = art.offsetHeight;
  const elapsed = performance.now() - start;
  if (!height || before !== art.textContent || art.querySelectorAll('[data-ap-role=sense]').length !== 2500) throw Error('long article lost data');
  const colored = art.querySelector('.trn');
  if (colored.style.color === colored.dataset.c) throw Error('dark color missing');
  adaptColors(art, false);
  if (colored.style.color !== colored.dataset.c) throw Error('source color lost');
  host.remove();
  return elapsed;
}

const profile = await mkdtemp(path.join(tmpdir(), 'slovar-article-'));
const vite = await createVite({configFile:false, publicDir:false, server:{middlewareMode:true, hmr:false}, optimizeDeps:{noDiscovery:true, include:[]}});
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><html lang="en" data-platinum="1"><meta charset="utf-8">
      <style>body{font:16px sans-serif;--text:#111;--muted:rgb(88,85,82);--line:#aaa;--panel2:#eee}
      html[data-theme=dark] body{--text:#eee;--muted:rgb(188,185,182)}</style>
      <script type="module" src="/fixture.js"></script><pre id="result"></pre>`);
  } else if (req.url === '/fixture.js') {
    res.setHeader('content-type', 'text/javascript');
    res.end(`import {installArticleSettings} from '/src/ui/article-settings.ts';
      import {configureArticlePresentation as configure} from '/src/ui/article-presentation.ts';
      import {prepare,appendStyles,adaptColors} from '/src/ui/render.ts';
      import {formatTlf} from '/src/ui/tlf-native.ts';
      import {grimmArticle} from '/src/ui/grimm.ts';
      import base from '/src/ui/article.css?inline';
      import styles from '/src/ui/article-presentation.css?inline';
      import grimm from '/src/ui/grimm.css?inline';
      import oed from '/src/ui/oed2.css?inline';
      import cle from '/src/ui/robert-cle.css?inline';
      const result = document.getElementById('result');
      try {
        (${fixture.toString()})({installArticleSettings,configure,prepare,appendStyles,formatTlf,grimmArticle,sheets:[base,grimm,oed,cle,styles]});
        window.runBenchmark = () => (${benchmark.toString()})({configure,appendStyles,adaptColors,base,styles});
        result.textContent = 'PASS';
      } catch (error) { result.textContent = error.stack; }`);
  } else vite.middlewares(req, res);
});

let browser, socket;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const userDirectory = path.join(profile, 'browser');
  browser = spawn(process.env.SLOVAR_BROWSER ?? 'chromium', [
    '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--window-size=420,850', '--user-data-dir=' + userDirectory, '--remote-debugging-port=0',
    ...(process.env.SLOVAR_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    `http://127.0.0.1:${server.address().port}/`,
  ], {stdio:'ignore', env:{...process.env, XDG_CONFIG_HOME:profile, XDG_CACHE_HOME:profile}});
  let port, launchError;
  browser.on('error', error => { launchError = error; });
  for (let attempt = 0; attempt < 120 && !port; attempt++) {
    if (launchError) throw launchError;
    assert.equal(browser.exitCode, null, 'browser must stay open');
    try { port = (await readFile(path.join(userDirectory, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
    catch { await wait(100); }
  }
  assert.ok(port, 'browser debugging port');
  socket=await pageSocket(port);
  await once(socket, 'open', {signal:AbortSignal.timeout(6000)});
  let result;
  for (let id = 1; id <= 140 && !result; id++) {
    const response = once(socket, 'message', {signal:AbortSignal.timeout(5000)});
    socket.send(JSON.stringify({id, method:'Runtime.evaluate', params:{expression:'document.getElementById("result")?.textContent', returnByValue:true}}));
    const [event] = await response;
    result = JSON.parse(event.data).result?.result?.value;
    if (!result) await wait(100);
  }
  assert.equal(result, 'PASS');
  let requestId = 200;
  async function send(method, params) {
    const response = once(socket, 'message', {signal:AbortSignal.timeout(30000)});
    socket.send(JSON.stringify({id:++requestId, method, params}));
    const [event] = await response;
    const message = JSON.parse(event.data);
    assert.ok(!message.error && !message.result?.exceptionDetails, JSON.stringify(message));
    return message.result;
  }
  for (const width of [1366, 320]) {
    const times = [];
    await send('Emulation.setDeviceMetricsOverride', {width,height:850,deviceScaleFactor:1,mobile:false});
    const count = process.argv.includes('--benchmark') ? 6 : 1;
    for (let i=0; i<count; i++) {
      const result = await send('Runtime.evaluate', {expression:'runBenchmark()',returnByValue:true});
      times.push(result.result.value);
    }
    if (count > 1) times.shift();
    const median = times.sort((a,b)=>a-b)[Math.floor(times.length/2)];
    console.log(`5000 rows, dark colors, first layout at ${width}px, ${times.length} sample(s), ${median.toFixed(1)} ms`);
  }
  console.log('Article presentation fixtures passed for seven families, unknown sources, reversible formatting, live controls, keyboard, tables, themes and sanitization.');
} finally {
  socket?.close();
  if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
    const exited = once(browser, 'exit', {signal:AbortSignal.timeout(6000)});
    browser.kill();
    await exited;
  }
  server.close();
  await vite.close();
  await rm(profile, {recursive:true, force:true, maxRetries:4});
}
