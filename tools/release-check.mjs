import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const nodeChecks = [
  ['Native PDF annotations and archives', ['tools/reader-pdf-mark-check.mjs']],
  ['Grammar notes and teacher worksheet', ['tools/government-check.mjs']],
  ['Classical morphology', ['tools/classics-check.mjs']],
  ['Reading references, preferences and PDF range mapping', ['tools/reading-bridges-check.mjs']],
  ['Reader grammar', ['tools/reader-grammar-check.mjs']],
  ['Private coverage request boundaries', ['--test', 'tools/private-coverage-check.mjs']],
  ['Shared language packs and course content', ['tools/release-language-check.mjs']],
  ['Analytics privacy and collector', ['--test', 'analytics/analytics.test.mjs']],
  ['Published profile and storage compatibility', ['tools/release-upgrade-check.mjs']],
  ['Published index cache compatibility', ['tools/release-index-check.mjs']],
  ['Service worker upgrade and rollback', ['tools/release-shell-check.mjs']],
  ['Search normalization and stale results', ['tools/search-generation-check.mjs']],
  ['Reader archive recovery', ['tools/reader-archive-check.mjs']],
  ['EPUB import cancellation', ['tools/reader-epub-cancel-check.mjs']],
  ['Lesson slots and catalogue integrity', ['tools/study-check.mjs']],
  ['Flashcard storage and full archive', ['tools/study-storage-check.mjs']],
  ['Catalogue filters, limits and browsing', ['tools/study-shelf-check.mjs']],
  ['FSRS practice and grammar feedback', ['tools/recall-check.mjs']],
  ['Progress collection', ['tools/study-collection-check.mjs']],
  ['Lesson transfer', ['tools/study-pack-check.mjs']],
  ['Reading recommendations', ['tools/reading-picks-check.mjs']],
  ['Pixel cover rendering', ['tools/platinum-cover-check.mjs']],
  ['Exam', ['tools/exam-check.mjs']],
  ['Syntax', ['tools/syntax-check.mjs']],
];

const browserChecks = [
  ['Paired passages and ungraded review', ['tools/fr-browser-check.js'], { SLOVAR_READING_BRIDGES_ONLY: '1' }],
  ['Reader grammar on text and PDF', ['tools/fr-browser-check.js'], { SLOVAR_READER_GRAMMAR_ONLY: '1' }],
  ['Production analytics with a mocked receiver', ['tools/fr-browser-check.js'], { SLOVAR_PUBLIC_ANALYTICS_ONLY: '1' }],
  ['PWA update, offline reload and profile data', ['tools/fr-browser-check.js'], { SLOVAR_PWA_ONLY: '1' }],
  ['Language package download, failed update and offline lookup', ['tools/fr-browser-check.js'], { SLOVAR_EN_ONLY: '1' }],
  ['Cloud source selection and offline recovery', ['tools/mobile-cloud-check.mjs']],
  ['Offline help and mobile layout', ['tools/fr-browser-check.js'], { SLOVAR_HELP_ONLY: '1' }],
  ['Classic palettes and reading from home', ['tools/fr-browser-check.js'], { SLOVAR_VISUAL_POLISH_ONLY: '1' }],
  ['Platinum layout and unavailable storage', ['tools/fr-browser-check.js'], { SLOVAR_PLATINUM_AUDIT_ONLY: '1' }],
  ['Study UI', ['tools/fr-browser-check.js'], { SLOVAR_STUDY_ONLY: '1' }],
  ['Study progress after reload', ['tools/fr-browser-check.js'], { SLOVAR_STUDY_FLOW_ONLY: '1' }],
  ['Web textbook, reading and flashcard progress', ['tools/fr-browser-check.js'], { SLOVAR_WEB_READERS_ONLY: '1' }],
  ['Lessons and offline lesson packs', ['tools/fr-browser-check.js'], { SLOVAR_LESSONS_ONLY: '1' }],
  ['Exam UI', ['tools/fr-browser-check.js'], { SLOVAR_EXAM_ONLY: '1' }],
  ['Library downloads and browser storage recovery', ['tools/storage-manager-check.mjs']],
  ['Reader archive in browser storage', ['tools/reader-archive-browser-check.mjs']],
  ['EPUB import and offline reading', ['tools/fr-browser-check.js'], { SLOVAR_EPUB_ONLY: '1' }],
  ['PDF extraction, rendering and offline reading', ['tools/fr-browser-check.js'], { SLOVAR_PDF_ONLY: '1' }],
  ['Mobile reader', ['tools/fr-browser-check.js'], { SLOVAR_MOBILE_READER_ONLY: '1' }],
  ['Reader library and thematic search', ['tools/fr-browser-check.js'], { SLOVAR_READING_DEPTH_ONLY: '1' }],
  ['Dictionary search and article navigation', ['tools/fr-browser-check.js'], { SLOVAR_NAV_ONLY: '1' }],
  ['Large index recovery and cache consistency', ['tools/fr-browser-check.js'], { SLOVAR_PERF_CACHE_ONLY: '1' }],
  ['Article rendering and CSS isolation', ['tools/fr-browser-check.js'], { SLOVAR_ARTICLE_OPENING_ONLY: '1' }],
  ['Article editions, keyboard and safe rendering', ['tools/article-presentation-check.mjs']],
  ['Dictionary markup and form safety', ['tools/dictionary-markup-check.mjs']],
];

// Test modes and fixture directories come only from the release suite.
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('SLOVAR_')));
const chromium = process.env.SLOVAR_BROWSER || (process.platform === 'linux' ? 'chromium' : '');

async function run(name, command, args, env, seconds) {
  const started = Date.now();
  console.log(`\n--- ${name}`);
  const child = spawn(command, args, { cwd: root, env, stdio: ['inherit', 'inherit', 'pipe'], detached: true });
  let detail = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => {
    process.stderr.write(chunk);
    detail = (detail + chunk).slice(-3000);
  });
  const stop = () => {
    // Stop Chromium and the test together so its temporary profile can be removed.
    if (!child.pid) return;
    try { process.kill(-child.pid, 'SIGKILL'); }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, seconds * 1000);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    const [code, signal] = await once(child, 'close');
    if (timedOut) throw new Error(`${name} exceeded ${seconds} seconds`);
    if (code !== 0) throw new Error(`${name} failed (${signal || `exit ${code}`})`);
    console.log(`PASS ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (error) {
    // Expose the specific failed check in the Checks API and the Actions summary.
    if (process.env.GITHUB_ACTIONS === 'true') {
      const message = [error.message, detail.trim()].filter(Boolean).join('\n')
        .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
      console.error('::error::' + message);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

if (process.platform === 'win32' || !chromium) {
  throw new Error('Run the release checks on Linux or macOS with SLOVAR_BROWSER set to the Chromium executable.');
}
await access(path.join(root, 'dist/index.html')).catch(() => {
  throw new Error('Pages build missing. Run npm run build:pages before npm run check:release.');
});

const scratch = await mkdtemp(path.join(tmpdir(), 'slovar-release-'));
const proxy = createServer((_request, response) => response.writeHead(403).end());
proxy.on('connect', (_request, socket) => socket.destroy());
try {
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const browserLauncher = path.join(scratch, 'chromium');
  // Loopback fixture sites are direct. Every other browser request goes to a
  // denying proxy, including requests to the production analytics IP address.
  await writeFile(browserLauncher, `#!/bin/sh
exec "$SLOVAR_RELEASE_CHROMIUM" "$@" \\
  --disable-background-networking --disable-quic \\
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1' \\
  '--proxy-bypass-list=127.0.0.1;localhost;[::1]' \\
  "--proxy-server=http://127.0.0.1:$SLOVAR_RELEASE_PROXY_PORT"
`, { mode: 0o700 });
  const fixtures = { ...environment, TMPDIR: scratch };
  const browserEnv = {
    ...fixtures,
    SLOVAR_BROWSER: browserLauncher,
    SLOVAR_RELEASE_CHROMIUM: chromium,
    SLOVAR_RELEASE_PROXY_PORT: String(proxy.address().port),
    XDG_CACHE_HOME: scratch,
    XDG_CONFIG_HOME: scratch,
  };
  await run('Chromium version', browserLauncher, ['--version'], browserEnv, 10);
  for (const [name, args] of nodeChecks) {
    await run(name, process.execPath, args, fixtures, 45);
  }
  for (const [name, args, variables] of browserChecks) {
    await run(name, process.execPath, args, { ...browserEnv, ...variables }, 90);
  }
} finally {
  proxy.close();
  await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
}
