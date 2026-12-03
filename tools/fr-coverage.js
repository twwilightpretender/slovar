// Count records by whether the current generator can produce a finite compound
// row. This is coverage of the available data, not a count of lexical senses.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import './fr-test-imports.js';
const { constructions } = await import('../src/linguistics/constructions.ts');
const { compound } = await import('../src/linguistics/conjugation.ts');

const directory = new URL('../public/fr/', import.meta.url);
const read = name => readFileSync(new URL(name,directory));
const tags = JSON.parse(read('frames.json'));
const lefff = JSON.parse(read('lefff.json')).records;
const lexical = JSON.parse(gunzipSync(read('lefff-frames.gz'))).records;
const h = JSON.parse(read('elision.json'));
const wiki = JSON.parse(read('wiktionary-aux.json')).records;
const corpus = JSON.parse(read('corpus-aux.json')).records;
const wikiConj = JSON.parse(read('wiki-conjugation-aux.json')).records;
const verbs = readdirSync(directory).filter(name=>name.startsWith('entries-')).flatMap(name=>
  Object.values(JSON.parse(gunzipSync(read(name)))).filter(([lemma])=>lemma[2]==='Verbe'));
const auxiliaries = new Map(verbs.filter(([lemma])=>['67366','7569'].includes(lemma[1])).map(entry=>[entry[0][0],entry]));
function hasFiniteCompound(entry,frame) {
  const tables = compound({entry,matches:[],approximate:false,prefix:''},auxiliaries.get(frame.auxiliary),frame);
  return [...tables.values()].some(rows=>rows.some(row=>row.order>=0));
}
const result={verbRecords:verbs.length, coveredRecords:0, coveredSpellings:0, nonReflexiveRecords:0,
  reflexiveRecords:0, reflexiveRecordsWithResolvedAgreement:0, bothAuxiliariesRecords:0};
const spellings=new Set();
for(const entry of verbs){
  const name=entry[0][0], data={tags:tags[name] || [],lefff:lefff[name] || [],
    rows:lexical['v:'+name], initialH:h[name] && h[name]==='hm',wiktionary:wiki[name],corpusAvoir:corpus[name],wikiConjugation:wikiConj[name]};
  const nonReflexive=constructions(entry,data,false).filter(frame=>hasFiniteCompound(entry,frame));
  const reflexive=constructions(entry,data,true,name==='rendre'?'compte':'').filter(frame=>hasFiniteCompound(entry,frame));
  if(nonReflexive.length)result.nonReflexiveRecords++;
  if(reflexive.length)result.reflexiveRecords++;
  if(reflexive.some(frame=>frame.agreement!=='shared'))result.reflexiveRecordsWithResolvedAgreement++;
  if(new Set(nonReflexive.map(frame=>frame.auxiliary)).size > 1)result.bothAuxiliariesRecords++;
  if(reflexive.length || nonReflexive.length){result.coveredRecords++;spellings.add(name);}
}
result.coveredSpellings=spellings.size;
console.log(JSON.stringify(result,null,2));
