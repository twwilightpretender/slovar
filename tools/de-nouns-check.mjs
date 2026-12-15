import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import './fr-test-imports.js';

const {analyseGerman}=await import('../src/linguistics/de.ts');
const {installGerman}=await import('../src/linguistics/de-package.ts');
const {correctNounGender}=await import('../src/linguistics/de-nouns.ts');
const base='https://local.invalid/';
const packageDir=new URL('../public/de/',import.meta.url);
const bytes=await readFile(new URL('paradigms.gz',packageDir));
const manifest=await readFile(new URL('manifest.json',packageDir));
const {records,tags}=JSON.parse(gunzipSync(bytes));
const files=new Map();
globalThis.caches={open:async name=>{
  assert.equal(name,'slovar-de-pack-v1');
  return {
    match:async key=>files.get(String(key))?.clone(),
    put:async (key,response)=>files.set(String(key),response),
  };
}};
globalThis.fetch=async url=>{
  assert.equal(url.origin,new URL(base).origin);
  if(url.pathname==='/de/manifest.json')return new Response(manifest);
  assert.equal(url.pathname,'/de/paradigms.gz');
  return new Response(bytes);
};
await installGerman(base,()=>{});
globalThis.fetch=async ()=>{throw Error('offline');};

const expectedLemmas={
  FEM:'Ahnung Antwort Empfehlung Fabrik Fahrt Form Freundschaft Gefahr Gegend Hand Heimat Hoffnung Kamera Kleidung Kultur Lösung Mauer Mitte Notiz Ordnung Polizei Schrift Trauer Welt Wiese Wissenschaft Zahl Zeit Zutat',
  MASC:'Berg Kuchen Mittag Morgen Mund Salat Tee',
  NEUT:'Buch Dach Essen Foto Pfund',
};
const genderTag=/^(?:MASC|FEM|NEUT)(?:\+(?:MASC|FEM|NEUT))*$/u;
for(const [gender,lemmas] of Object.entries(expectedLemmas)){
  for(const lemma of lemmas.split(' ')){
    const raw=records.filter(([l,pos,,source])=>l===lemma&&pos==='N'&&source==='U');
    assert.equal(raw.length,1,lemma);
    const expected=raw[0][4].map(([form,id])=>{
      const features=tags[id].split(';');
      const index=features.findIndex(tag=>genderTag.test(tag));
      features.splice(index===-1?1:index,index===-1?0:1,gender);
      return [form,features];
    });
    const result=(await analyseGerman(base,lemma)).filter(r=>r.lemma===lemma&&r.pos==='N'&&r.source==='U');
    assert.equal(result.length,1,lemma);
    assert.equal(result[0].gender,gender,lemma);
    assert.deepEqual(result[0].forms,expected,lemma);
    assert.deepEqual(result[0].matches,expected.filter(([form])=>form===lemma),lemma);
  }
}

for(const [query,lemma,gender,number] of [['Zeiten','Zeit','FEM','PL'],['Münder','Mund','MASC','PL'],['Buches','Buch','NEUT','SG']]){
  const result=(await analyseGerman(base,query)).find(r=>r.lemma===lemma&&r.pos==='N');
  assert.equal(result.gender,gender,query);
  assert.equal(result.lemmaMatch,false,query);
  assert.ok(result.matches.length,query);
  assert.ok(result.matches.every(([form,features])=>form===query&&features.includes(gender)&&features.includes(number)),query);
}

for(const [query,pos] of [['Gehalt','N'],['Reis','N'],['Band','N'],['Tor','N'],['See','N'],['Teil','N'],['Mundwasser','N'],['Zeitspanne','N'],['essen','V']]){
  const expected=records.filter(([lemma,p])=>lemma===query&&p===pos).map(([, ,gender,source,rows])=>({
    gender,source,forms:rows.map(([form,id])=>[form,tags[id].split(';')]),
  }));
  assert.ok(expected.length,query);
  const actual=(await analyseGerman(base,query)).filter(r=>r.lemma===query&&r.pos===pos).map(({gender,source,forms})=>({gender,source,forms}));
  assert.deepEqual(actual,expected,query);
}

for(const [source,gender] of [['M','MASC'],['W','MASC'],['U','FEM']]){
  const forms=[['Zeit',['NOM',gender,'SG']]];
  assert.equal(correctNounGender('Zeit',source,gender,forms),gender,source);
  assert.deepEqual(forms,[['Zeit',['NOM',gender,'SG']]],source);
}
console.log('PASS German noun genders: 41 corrected lemmas, inflected lookups, homonyms and source guards');
