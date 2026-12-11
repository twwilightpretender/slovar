import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {mdxFixture} from './mdx-fixture.js';

const cli = fileURLToPath(new URL('./dictionary-audit.mjs', import.meta.url));
const run = (root, output) => promisify(execFile)(process.execPath, [
  '--experimental-transform-types', '--disable-warning=ExperimentalWarning', cli, root, output,
]);
const temp = await mkdtemp(join(tmpdir(), 'slovar-audit-fixture-'));
try {
  const root = join(temp, 'library'), folder = join(root, 'nested'), report = join(temp, 'report.json');
  await mkdir(folder, {recursive: true});
  const marker = 'SYNTHETIC_ARTICLE_MARKER';
  const records = Array.from({length: 130}, (_, i) => [`word${i}`, marker]);
  records[0][0] = 'café';
  records[1] = ['123456', marker + '\uFFFD']; // Outside the 64 article strata.
  records[2][1] = '@@@LINK=elsewhere';
  records[129] = ['cafe', marker + '\uFFFD'];
  const mdx = mdxFixture(Array.from({length: 100}, (_, i) =>
    [i % 4 === 0 ? `sources_${i}` : `heading-${i}`, marker]), {title: 'GDOS 2024'});
  const gls = '### Glossary section:\n' + records.map(row => row.join('\n')).join('\n\n');
  await Promise.all([
    writeFile(join(folder, 'Sample.gls'), gls),
    writeFile(join(folder, 'GDOS2024.mdx'), mdx.bytes),
    writeFile(join(root, 'unsupported.bgl'), marker),
    writeFile(join(root, 'broken.ifo'), ''),
    writeFile(join(root, 'resource.dsl'), `elsewhere\n [s]found.png[/s] [s]missing.png[/s]\n`),
    writeFile(join(root, 'resource_abrv.dsl'), ''),
    writeFile(join(folder, 'found.png'), ''),
  ]);
  const initial = (await readdir(root, {recursive: true})).sort();
  await assert.rejects(run(root, join(folder, 'forbidden.json')), {stderr: 'Choose a report path outside the library.\n'});
  const {stdout, stderr} = await run(root, report);
  assert.equal(stderr, '');
  const raw = await readFile(report, 'utf8');
  const result = JSON.parse(raw);
  assert.deepEqual(JSON.parse(stdout), result.totals);
  assert.doesNotMatch(stdout, /sourceId|Sample\.gls|nested/);
  for (const value of [JSON.stringify(temp).slice(1, -1), marker, 'café', '123456', 'elsewhere', 'GDOS 2024', 'entries']) {
    assert.ok(!raw.includes(value), 'report omits raw paths, headings, bodies, reader titles and record examples');
  }
  assert.deepEqual(result.totals.readers, {ready: 3, unsupported: 1, failed: 1});
  assert.equal(result.totals.completeHeadwordIndexes, 3);
  assert.equal(result.sampleLimit, 64);
  const sources = Object.fromEntries(result.sources.map(source => [source.sourceId, source]));
  assert.deepEqual(Object.keys(sources).sort(), [
    'broken.ifo', 'nested/GDOS2024.mdx', 'nested/Sample.gls', 'resource.dsl', 'unsupported.bgl',
  ]);
  const glsReport = sources['nested/Sample.gls'];
  assert.deepEqual([glsReport.records, glsReport.visible, glsReport.attempted], [130, 130, 64]);
  assert.deepEqual(glsReport.findings.sameKey, {kind: 'observation', count: 1});
  assert.equal(glsReport.findings.opaque.count, 1);
  assert.equal(glsReport.findings.articleReplacement.count, 1);
  assert.equal(glsReport.findings.missingRedirect.count, 1);
  const hidden = sources['nested/GDOS2024.mdx'];
  assert.deepEqual([hidden.records, hidden.visible, hidden.hidden, hidden.attempted], [100, 75, 25, 64]);
  assert.deepEqual(sources['unsupported.bgl'].findings.unsupported, {kind: 'compatibility', count: 1});
  assert.equal(sources['broken.ifo'].findings.missingIndex.count, 1);
  assert.equal(sources['broken.ifo'].findings.openFailed.count, 1);
  assert.equal(sources['resource.dsl'].resourceChecks, 2);
  assert.equal(sources['resource.dsl'].findings.missingResource.count, 1);
  await assert.rejects(run(root, report), {stderr: 'Dictionary audit could not create the local report.\n'});
  assert.equal(await readFile(report, 'utf8'), raw);
  assert.deepEqual((await readdir(root, {recursive: true})).sort(), initial);
  assert.equal(await readFile(join(folder, 'Sample.gls'), 'utf8'), gls);
} finally {
  await rm(temp, {recursive: true, force: true});
}
console.log('PASS offline audit: disk-backed readers, exhaustive headwords, 64 visible strata, fault and compatibility counts, private output and read-only library');
