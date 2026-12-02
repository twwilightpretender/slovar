// Count records by whether the current generator can produce a finite compound
// row. This is coverage of the available data, not a count of lexical senses.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { constructions } from '../src/linguistics/constructions.ts';
import { acceptsParticiple, compoundNames, compoundSlot, person } from '../src/linguistics/grammar.ts';

const directory = new URL('../public/fr/', import.meta.url);
const read = name => readFileSync(new URL(name,directory));
const tags = JSON.parse(read('frames.json'));
const lefff = JSON.parse(read('lefff.json')).records;
const verbs = readdirSync(directory).filter(name=>name.startsWith('entries-')).flatMap(name=>
  Object.values(JSON.parse(gunzipSync(read(name)))).filter(([lemma])=>lemma[2]==='Verbe'));
const auxiliaries = new Map(verbs.filter(([lemma])=>['67366','7569'].includes(lemma[1])).map(([lemma,forms])=>[lemma[0],forms]));
function hasFiniteCompound(entry,frame) {
  const participles = entry[1].filter(form=>form[3]==='participle' && form[5]==='past');
  return auxiliaries.get(frame.auxiliary).some(form=>
    person(form)>=0 && compoundNames[form[3]+':'+form[5]] && compoundSlot(entry,form) &&
    participles.some(participle=>acceptsParticiple(frame,participle,form[2])));
}
const result={verbRecords:verbs.length, coveredRecords:0, coveredSpellings:0, nonReflexiveRecords:0, reflexiveRecords:0, bothAuxiliariesRecords:0};
const spellings=new Set();
for(const entry of verbs){
  const name=entry[0][0], data={tags:tags[name] || [],lefff:lefff[name] || []};
  const nonReflexive=constructions(entry,data,false).filter(frame=>hasFiniteCompound(entry,frame));
  const reflexive=constructions(entry,data,true,name==='rendre'?'compte':'').some(frame=>hasFiniteCompound(entry,frame));
  if(nonReflexive.length)result.nonReflexiveRecords++;
  if(reflexive)result.reflexiveRecords++;
  if(new Set(nonReflexive.map(frame=>frame.auxiliary)).size > 1)result.bothAuxiliariesRecords++;
  if(reflexive || nonReflexive.length){result.coveredRecords++;spellings.add(name);}
}
result.coveredSpellings=spellings.size;
console.log(JSON.stringify(result,null,2));
