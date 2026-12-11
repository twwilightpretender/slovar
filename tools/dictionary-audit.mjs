import {openAsBlob} from 'node:fs';
import {readdir, realpath, stat, writeFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {basename, dirname, extname, isAbsolute, join, relative, sep} from 'node:path';

const sampleLimit = 64;
const counts = () => ({
  records: 0, visible: 0, hidden: 0, sampleSlots: 0, attempted: 0,
  resourceChecks: 0, skippedResourceRefs: 0,
});
const noop = () => {};

async function loadPublicCode() {
  const src = new URL('../src/', import.meta.url);
  // Vite resolves these extensionless TypeScript imports in the browser build.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(src.href) && specifier.startsWith('.') && !extname(specifier)) {
        return next(specifier + '.ts', context);
      }
      return next(specifier, context);
    },
  });
  try {
    const modules = await Promise.all([
      import('../src/storage/folder.ts'),
      import('../src/readers/registry.ts'),
      import('../src/readers/resources.ts'),
      import('../src/core/normalize.ts'),
      import('../src/worker/diagnostics.ts'),
    ]);
    const [{groupSources, isWanted}, {FORMATS}, {NameIndex}, {key}, {inspectDictionary}] = modules;
    return {groupSources, isWanted, FORMATS, NameIndex, key, inspectDictionary};
  } finally {
    hooks.deregister();
  }
}

async function listEntries(root, isWanted) {
  const entries = [];
  const pending = [''];
  while (pending.length) {
    const folder = pending.pop();
    for (const dirent of await readdir(join(root, folder), {withFileTypes: true})) {
      const path = folder ? folder + '/' + dirent.name : dirent.name;
      if (dirent.isDirectory()) pending.push(path);
      else if (dirent.isFile() && isWanted(dirent.name)) {
        const absolute = join(root, path);
        const info = await stat(absolute);
        entries.push({path, file: {absolute, name: dirent.name, size: info.size, lastModified: info.mtimeMs}});
      }
    }
  }
  return entries;
}

async function diskFile(file) {
  const blob = await openAsBlob(file.absolute);
  return Object.assign(blob, {name: file.name, lastModified: file.lastModified});
}

async function openSource(source, format) {
  const main = await diskFile(source.main);
  const aux = {};
  for (const [kind, file] of Object.entries(source.aux)) aux[kind] = await diskFile(file);
  const mdd = [];
  for (const file of source.mdd) mdd.push(await diskFile(file));
  const {reader} = await format.open({...source, main, aux, mdd}, undefined, noop);
  return reader;
}

function sourceIndex(reader, key) {
  const keys = reader ? reader.headwords.map(heading => key(heading)) : [];
  const order = new Uint32Array(keys.length);
  for (let i = 0; i < order.length; i++) order[i] = i;
  order.sort((a, b) => keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b);
  function lowerBound(target) {
    let low = 0, high = order.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (keys[order[middle]] < target) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  return {order, keys, lowerBound};
}

async function auditSource(source, {FORMATS, NameIndex, key, inspectDictionary}) {
  const format = FORMATS[source.format];
  let reader = null;
  let resolved = source;
  if (format) {
    try {
      resolved = {...source};
      reader = await openSource(resolved, format);
    }
    catch { /* The diagnostic report counts open failures without exposing reader errors. */ }
  }
  const resources = new NameIndex();
  if (reader && source.format === 'dsl' && !source.aux['files.zip']) {
    for (const name of Object.keys(resolved.res)) resources.add(name, true);
  }
  const index = {...sourceIndex(reader, key), hasLooseResource: name => !!resources.get(name)};
  const result = await inspectDictionary(source, reader, !!format, 0, 0, sampleLimit, index, () => true, noop, true);
  const findings = Object.fromEntries(Object.entries(result.findings).map(([code, {kind, count}]) => [code, {kind, count}]));
  const fields = Object.fromEntries(Object.keys(counts()).map(field => [field, result[field]]));
  return {sourceId: result.sourceId, format: result.format, reader: result.reader,
    indexComplete: result.indexComplete, ...fields, findings};
}

function addTotals(totals, source) {
  totals.sources++;
  totals.readers[source.reader]++;
  if (source.indexComplete) totals.completeHeadwordIndexes++;
  for (const field of Object.keys(counts())) totals[field] += source[field] ?? 0;
  for (const [code, {kind, count}] of Object.entries(source.findings)) {
    (totals.findings[code] ??= {kind, count: 0}).count += count;
  }
}

async function run(library, output) {
  let stage = 'resolve the library and report directories';
  try {
    const root = await realpath(library);
    const report = join(await realpath(dirname(output)), basename(output));
    const fromRoot = relative(root, report);
    if (!isAbsolute(fromRoot) && fromRoot !== '..' && !fromRoot.startsWith('..' + sep)) {
      console.error('Choose a report path outside the library.');
      return 1;
    }
    stage = 'load the public readers';
    const code = await loadPublicCode();
    stage = 'scan the library';
    const sources = code.groupSources(await listEntries(root, code.isWanted), {deferResources: true});
    const totals = {sources: 0, readers: {ready: 0, unsupported: 0, failed: 0},
      completeHeadwordIndexes: 0, ...counts(), findings: {}};
    const summaries = [];
    stage = 'complete source diagnostics';
    for (const source of sources) {
      const summary = await auditSource(source, code);
      summaries.push(summary);
      addTotals(totals, summary);
    }
    stage = 'create the local report';
    const reportBody = {version: 1, sampleLimit, totals, sources: summaries};
    await writeFile(report, JSON.stringify(reportBody, null, 2) + '\n', {flag: 'wx', mode: 0o600});
    console.log(JSON.stringify(totals, null, 2));
    return 0;
  } catch {
    console.error(`Dictionary audit could not ${stage}.`);
    return 1;
  }
}

const [library, output, ...extra] = process.argv.slice(2);
if (!library || !output || extra.length) {
  console.error('Usage: node --experimental-transform-types tools/dictionary-audit.mjs <library-directory> <new-report.json>');
  process.exitCode = 1;
} else {
  process.exitCode = await run(library, output);
}
