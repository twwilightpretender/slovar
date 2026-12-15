import assert from 'node:assert/strict';
import {key} from '../src/core/normalize.ts';
import {syntheticWorker} from './synthetic-worker.mjs';

for (let i = 0; i < 128; i++) {
  const c = String.fromCharCode(i);
  const expected = "-'` .\t\n\v\f\r".includes(c) ? '' : c.toLowerCase();
  assert.equal(key('A' + c + 'B'), 'a' + expected + 'b');
}
for (const [word, normalized] of [
  ['Côte-D’Azur', 'cotedazur'], ['Œuvre', 'oeuvre'], ['Straße', 'strasse'],
  ['на́ука', 'наука'], ['παῖς', 'παισ'], ['ガ', 'ガ'], [" l'école ", 'lecole'], ['A\u200bB', 'ab']
]) {
  assert.equal(key(word), normalized);
}

const {call} = await syntheticWorker();
function source(id, entries) {
  const file = new File(['### Glossary section:\n', ...entries.map(([h, body]) => h + '\n' + body + '\n\n')], id);
  return {id, main:file, folder:'', format:'gls', mdd:[], aux:{}, res:{}};
}
const first = source('first.gls', [['school', 'old body'], ['école', 'example'], ['lecolo', 'literal example']]);
const second = source('second.gls', [['school', 'another example'], ['scold', 'example']]);
const oldAsset = new File(['old image'], 'school.png');
first.res['school.png'] = oldAsset;
const search = (q, enabled = [true, true]) => call({t:'search', q, enabled});
const load = (...sources) => call({t:'load', sources});
const article = h => call({t:'article', h, enabled:[true]});
await load(first, second);

assert.deepEqual((await search('school')).items[0].dicts, [0, 1]);
assert.deepEqual((await search('school', [true, false])).items[0].dicts, [0]);
assert.deepEqual((await search('school')).items[0].dicts, [0, 1]);
assert.equal((await search("l’école", [true, false])).items[0].h, 'école');
assert.equal((await search('lecole', [true, false])).items[0].h, 'lecolo');
assert.equal((await search('école', [true, false])).items[0].h, 'école');
const typo = await search('schoel');
const repeatedTypo = await search('schoel');
assert.deepEqual(repeatedTypo.items, typo.items);
assert.equal(repeatedTypo.fuzzy, typo.fuzzy);

const previous = search('school');
const latest = search('école');
assert.deepEqual((await previous).items, []);
assert.equal((await latest).items[0].h, 'école');

let release;
const held = new Promise(resolve => { release = resolve; });
const slice = first.main.slice.bind(first.main);
first.main.slice = (...args) => {
  const blob = slice(...args);
  const read = blob.arrayBuffer.bind(blob);
  blob.arrayBuffer = async () => { await held; return read(); };
  return blob;
};
const readAsset = oldAsset.arrayBuffer.bind(oldAsset);
oldAsset.arrayBuffer = async () => { await held; return readAsset(); };
const oldArticle = article('school');
const oldScan = call({t:'ftsearch', q:'old body', all:false, enabled:[true], order:[0]});
const oldResource = call({t:'resource', dict:0, name:'school.png'});
await Promise.resolve();
const newSource = source('new.gls', [['school', 'new body'], ['scholar', 'example']]);
let openReplacement;
const openGate = new Promise(resolve => { openReplacement = resolve; });
const stream = newSource.main.stream.bind(newSource.main);
newSource.main.stream = () => {
  const reader = stream().getReader();
  return new ReadableStream({async pull(controller) {
    await openGate;
    const {value, done} = await reader.read();
    if (done) controller.close();
    else controller.enqueue(value);
  }});
};
const replacement = load(newSource);
assert.deepEqual((await search('school', [true])).items, []);
assert.deepEqual((await article('school')).parts, []);
assert.equal((await call({t:'stats'})).entries, 0);
openReplacement();
await replacement;
release();
assert.deepEqual((await oldArticle).parts, []);
assert.equal((await oldResource).data, null);
const scan = await oldScan;
assert.equal(scan.stopped, true);
assert.deepEqual(scan.hits, []);
assert.deepEqual((await search('school')).items[0].dicts, [0]);
assert.equal((await article('school')).parts[0].entries[0].html, 'new body');

console.log('PASS key compatibility, scoped repeat lookup, superseded search and reads, and clean reload');
