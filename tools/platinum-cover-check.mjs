import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {rolldown} from 'rolldown';

const bundle = await rolldown({input: fileURLToPath(new URL('../src/core/dictionary-cover.ts', import.meta.url))});
const {output} = await bundle.generate({format: 'esm'});
await bundle.close();
const {dictionaryCover,lessonCover} = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const svg = id => decodeURIComponent(dictionaryCover(id).split(',')[1]);
const label = id => {
 const match = /<g class="cover-title"><path fill="#fff0cc" d="([^"]+)"\/><\/g>/.exec(svg(id));
 assert.ok(match, 'front cover has a visible, light-colored pixel path');
 return match[1];
};
for (const [row, expected] of [
 '.## .#. ###', '#.. #.# .#.', '#.. ### .#.', '#.. #.# .#.', '.## #.# .#.',
].entries()) {
 const pixels = Array(11).fill('.');
 for (const [, x, y, width] of label('CAT.mdx').matchAll(/M(\d+) (\d+)h(\d+)v2h-\d+z/g)) {
  if (Number(y) !== 32 + 2 * row) continue;
  const left = (Number(x) - 26) / 2;
  pixels.fill('#', left, left + Number(width) / 2);
 }
 assert.equal(pixels.join(''), expected.replaceAll(' ', '.'));
}

assert.match(svg('Cat.mdx'), /width="64" height="80" viewBox="0 0 64 80"/);
assert.equal(label('Cat.MDX'), label('CAT.dsl.dz'));
assert.equal(label('Словари/ЁЙ.dsl.dz'), label('Е\u0308И\u0306.ifo'));
assert.notEqual(label('ЁЙ.ifo'), label('ЕИ.ifo'));
assert.equal(label('ÉÇ.gls'), label('e\u0301c\u0327.gls'));
assert.notEqual(label('ÉÇ.gls'), label('EC.gls'));
assert.notEqual(label('Θεά2.slob'), label('Θεα2.slob'));
assert.notEqual(label('Θεά2.slob'), label('Θεά3.slob'));
assert.notEqual(label('Θεά2.slob'), label('TEA2.slob'));
assert.ok(label('漢字😀.bgl').length);
assert.ok(label('A'.repeat(240) + '.mdx').length < 2500);
const injected = svg('C:\\PRIVATE_PARENT\\<script onload="alert(1)"> & \ud800.mdx');
assert.doesNotMatch(injected, /PRIVATE_PARENT|script|onload|alert|<text\b|<image\b|href=|url\(/i);
assert.equal(label('C:\\Invented parent\\ÉÇ.gls'), label('Other parent/ÉÇ.gls'));

const ids=Array.from({length:2048},(_,i)=>'English/Dictionary '+i+'/same-title.mdx');
assert.equal(new Set(ids.map(dictionaryCover)).size,ids.length);
assert.equal(dictionaryCover(ids[0]),dictionaryCover(ids[0]));
assert.notEqual(dictionaryCover('Folder A/same.mdx'),dictionaryCover('Folder B/same.mdx'));
assert.equal(label('Folder A/same.mdx'),label('Folder B/same.mdx'));
assert.ok(!decodeURIComponent(dictionaryCover('private path/example.mdx')).includes('private path'));
if(process.argv[2]){
 const paths=await readdir(process.argv[2],{recursive:true});
 const sourceIds=paths.filter(p=>/\.(?:mdx|dsl(?:\.dz)?|ifo|slob|bgl|gls)$/i.test(p)&&!/_abrv\.dsl(?:\.dz)?$/i.test(p));
 assert.equal(new Set(sourceIds.map(dictionaryCover)).size,sourceIds.length);
 console.log('Local library identities: '+sourceIds.length+' distinct cover designs (no article content read).');
}
console.log('PASS 64×80 covers, visible CAT bitmap, Unicode, escaping, 2048 distinct IDs, equal basenames, repeatability and path privacy');

const lessons = [];
for (let language = 1; language <= 5; language++) {
 lessons.push('0'+language, '1'+language);
 for (let slot = 1; slot <= 82; slot++) {
  if (slot <= 26 || slot >= 31) lessons.push(language + String(slot).padStart(2, '0'));
 }
}
const bindings = lessons.map(lessonCover);
assert.equal(new Set(bindings).size, lessons.length);
for (const [i, code] of lessons.entries()) {
 const cover = decodeURIComponent(bindings[i]);
 assert.equal(lessonCover(code), bindings[i]);
 assert.match(cover, /width="64" height="80" viewBox="0 0 64 80"/);
 assert.doesNotMatch(cover, /undefined|NaN|<text|<image|href=|url\(/i);
 const task = Number(code.slice(-2));
 const grammar = code.length === 2 ? code.startsWith('1') : (task >= 31 && task <= 33) || task >= 75;
 assert.equal(cover.includes('#e64535'), grammar, 'grammar seal on ' + code);
}
assert.doesNotMatch(decodeURIComponent(lessonCover('PRIVATE/<script onload="alert(1)">')), /PRIVATE|script|onload|alert/i);
console.log('PASS '+lessons.length+' distinct lesson covers, grammar seals, escaping and repeatability');
