// Exercise the real browser parser and sanitizer using synthetic dictionary fragments.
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

function checkMarkup(lexBefore, prepare) {
  const latin = '<html><body><entry><form><orth>lemmaLatin</orth><gramGrp><itype>nounLatin</itype></gramGrp></form>' +
    '<sense><trans><tr>meaningLatin <foreign>usageLatin</foreign></tr></trans></sense></entry></body></html>';
  const cases = [
    ['Larousse Chambers.mdx',
      '<wt><dtype1>lemmaFrench<ct>meaningFrench <gender>genderFrench</gender></ct></dtype1></wt>',
      ['lemmaFrench', 'meaningFrench', 'genderFrench']],
    ['Redmond2005-eng-lat.slob',
      '<dictionary><entryFree><orth>lemmaEnglish</orth><sense>meaningEnglish</sense></entryFree></dictionary>',
      ['lemmaEnglish', 'meaningEnglish']],
    ...['Lewis1890-lat-eng.slob', 'Simpson1959-lat-eng.slob'].map(name =>
      [name, latin, ['lemmaLatin', 'nounLatin', 'meaningLatin', 'usageLatin']]),
    ['Poliachev2002-rus-lat.slob',
      '<dictionary><headword>слово</headword><entryFree><sense><dtrn><hi>verbum</hi></dtrn>' +
      '<gramm>grammarLatin</gramm><ex><ex_orig>пример</ex_orig><ex_tran>exemplum</ex_tran></ex></sense></entryFree></dictionary>',
      ['слово', 'verbum', 'grammarLatin', 'пример', 'exemplum']],
    ['Longman Activator 2th edition.mdx',
      '<idx:iform><idx:iform><div>lemmaActivator</div><a name="filepos125">meaningActivator</a></idx:iform></idx:iform>',
      ['lemmaActivator', 'meaningActivator']],
    ['unrelated.mdx', '<p>ordinaryText</p><wt><dtype1>unknownText</dtype1></wt><entryFree>unknownText</entryFree>',
      ['ordinaryText']],
  ];
  const controls = '<form action="/submit" onsubmit="return false"><orth>actionText</orth><input name="field"></form>' +
    '<form><orth>controlText</orth><button onclick="void 0">submit</button>' +
    '<select><option>opt</option></select><textarea>comment</textarea></form>' +
    '<span onclick="void 0">plainSpan</span><custom-unknown>unknownText</custom-unknown>';
  const errors = [];
  for (const privateMode of [false, true]) {
    for (const [name, html, markers] of cases) {
      const label = name + (privateMode ? ' (private)' : ' (local)');
      const source = html.replace(/^<([a-z0-9:-]+)/i, '<$1 onmouseover="void 0"') + controls;
      const result = prepare(lexBefore(name, source), false, privateMode);
      const article = document.createElement('div');
      article.innerHTML = result.body;
      document.body.append(article);
      const visible = article.innerText;
      for (const marker of [...markers, 'plainSpan']) {
        if (!visible.includes(marker)) errors.push(label + ' lost ' + marker);
      }
      if (article.textContent.includes('unknownText')) errors.push(label + ' allowed unknown content');
      if (/actionText|controlText/.test(article.textContent)) errors.push(label + ' converted a real form');
      if (article.querySelector('form,input,button,select,option,textarea,script,[action],[formaction]') ||
          [...article.querySelectorAll('*')].some(el => el.getAttributeNames().some(attr => /^on/i.test(attr)))) {
        errors.push(label + ' retained interactive markup');
      }
      if (name.startsWith('Longman') && !article.querySelector('#filepos125')) errors.push(label + ' lost cross-reference');
      article.remove();
    }
  }
  document.querySelector('#result').textContent = errors.length ? errors.join('\n') : 'PASS';
}

const profile = await mkdtemp(path.join(tmpdir(), 'platinum-markup-'));
const vite = await createVite({configFile:false, publicDir:false, cacheDir:path.join(profile, 'cache'),
  server:{middlewareMode:true, hmr:false}, optimizeDeps:{noDiscovery:true, include:[]}});
const server = createServer((req, res) => {
  if (req.url !== '/') return vite.middlewares(req, res);
  res.setHeader('content-type', 'text/html;charset=utf-8');
  res.end(`<!doctype html><meta charset="utf-8"><pre id="result"></pre>
    <script type="module">
      import {lexBefore} from '/src/ui/renaissance.ts';
      import {prepare} from '/src/ui/render.ts';
      try { (${checkMarkup.toString()})(lexBefore, prepare); }
      catch (error) { document.getElementById("result").textContent = error.stack; }
    </script>`);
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
  assert.equal(result, 'PASS', result || 'No result from Chromium');
  console.log('PASS dictionary markup in local and private mode, cross-references and sanitizer controls');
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
