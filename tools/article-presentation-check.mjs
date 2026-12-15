import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer as createVite} from 'vite';

function fixture({configure, prepare, appendStyles, formatTlf, grimmArticle, sheets}) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const mount = (name, family, html, native = '', options = {}) => {
    const host = document.createElement('div');
    document.body.append(host);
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
    const toggle = configure(art, name, {sourceId:name, unifiedFont:false, unifiedColor:false, ...options});
    check(art.dataset.apFamily === family, 'family selection ' + name);
    check(art.textContent === before, 'preserve source text ' + name);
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
  check(toggle.textContent === 'Original formatting' && !art.textContent.includes(toggle.textContent), 'localization and copy');
  check(!art.querySelector('[onclick],template') && art.querySelector('img[data-res]'), 'sanitized attributes and resources');
  check(art.querySelector('[data-ap-role="sense"] b').textContent === '1)', 'Makarov sense marker');
  check(art.querySelector('[data-ap-role="example"] i').textContent === 'un exemple', 'Makarov example');
  const sense = art.querySelector('[data-ap-role="sense"]');
  check(getComputedStyle(sense).borderInlineStartWidth === '2px', 'enhanced formatting applied');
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
  const tlf = mount('fra-fra_TLF_le_1_1.dsl', 'tlf', '<div class="m m1"><b>I.</b> Définition</div><div class="m m1">• 1. Citation.</div><div class="m m1">AUTEUR, Texte.</div>', 'tlf-native');
  check(tlf.art.querySelectorAll('.tlf-sense,.tlf-quote,.tlf-citation').length === 3, 'TLF native apparatus');
  const oed = mount('OED2024❹V2(网络版).mdx', 'oed', '<div class="entryContent"><div class="senseSect"><p class="def">definition</p><div class="quotationParagraph"><span class="quotation"><b>1880</b> Citation.</span></div></div></div>', 'dict oed-native');
  check(oed.art.querySelector('.quotation b').textContent === '1880', 'OED quotation date');
  const privateCard = mount('UniversalFR.ru.dsl', 'universal-fr-ru', marked, '', {private:true});
  check(!privateCard.art.querySelector('img,[data-snd],[href]'), 'private sanitization retained');
  const unknown = mount('ordinary.gls', undefined, '<div class="m m1">1. ordinary entry</div>');
  check(!unknown.toggle && !unknown.art.querySelector('[data-ap-role]'), 'unknown format untouched');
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
    res.end(`import {configureArticlePresentation as configure} from '/src/ui/article-presentation.ts';
      import {prepare,appendStyles} from '/src/ui/render.ts';
      import {formatTlf} from '/src/ui/tlf-native.ts';
      import {grimmArticle} from '/src/ui/grimm.ts';
      import base from '/src/ui/article.css?inline';
      import styles from '/src/ui/article-presentation.css?inline';
      import grimm from '/src/ui/grimm.css?inline';
      import oed from '/src/ui/oed2.css?inline';
      import cle from '/src/ui/robert-cle.css?inline';
      const result = document.getElementById('result');
      try {
        (${fixture.toString()})({configure,prepare,appendStyles,formatTlf,grimmArticle,sheets:[base,grimm,oed,cle,styles]});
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
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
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
  console.log('Article presentation fixtures passed for all seven families, source formatting, keyboard, themes, and sanitization.');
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
