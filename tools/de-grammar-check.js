import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import './fr-test-imports.js';
const {compounds,adjectiveTables,auxiliaries,practicalGovernment}=await import('../src/linguistics/de-grammar.ts');
const p=JSON.parse(gunzipSync(readFileSync(new URL('../public/de/paradigms.gz',import.meta.url))));
const analyse=([lemma,pos,gender,source,rows])=>({lemma,pos,gender,source,forms:rows.map(([f,i])=>[f,p.tags[i].split(';')]),matches:[],lemmaMatch:true,approximate:false,aux:p.grammar?.aux[lemma],government:p.grammar?.government[lemma],wikiAux:p.grammar?.wikiAux?.[lemma]});
const get=(lemma,pos)=>analyse(p.records.find(r=>r[0]===lemma&&r[1]===pos));
const c=(lemma,title,aux,index,expected)=>assert.ok(compounds(get(lemma,'V')).some(t=>t.title===title&&t.choice?.aux===aux&&t.forms[index].includes(expected)),lemma+' '+title+' '+expected);
c('verstehen','Perfekt','haben',0,'habe verstanden');
c('gehen','Plusquamperfekt','sein',2,'war gegangen');
c('aufstehen','Futur II','sein',0,'werde aufgestanden sein');
c('sein','Konjunktiv I · Perfekt','sein',2,'sei gewesen');
c('machen','Konjunktiv II · Vergangenheit','haben',0,'hätte gemacht');
c('werden','Perfekt','sein',2,'ist geworden');
assert.ok(!compounds(get('werden','V')).some(t=>t.forms.flat().includes('ist worden')));
assert.deepEqual(auxiliaries(get('fahren','V')).map(x=>x.aux),['haben','sein']);
assert.deepEqual(auxiliaries(get('stehen','V')).map(x=>x.aux),['haben','sein']);
assert.ok(!auxiliaries(get('beschreiben','V')).some(x=>x.aux==='sein'));
const adj=(word,kind,i,j,form)=>assert.ok(adjectiveTables(get(word,'ADJ')).some(x=>x.title.startsWith(kind)&&x.forms[i][j].includes(form)),word+' '+form);
adj('gut','Stark',0,0,'guter');adj('gut','Schwach',0,0,'gute');adj('gut','Gemischt',0,2,'gutes');adj('gut','Gemischt',1,3,'guten');adj('hoch','Schwach',0,0,'hohe');adj('hoch','Stark',2,0,'hohem');
assert.ok(practicalGovernment('helfen').some(([pattern,note])=>pattern==='jemandem helfen'&&/Dativ.*dem Schüler/.test(note)));
assert.ok(practicalGovernment('warten').some(([pattern,note])=>pattern.startsWith('auf jemanden')&&/auf \+ Akkusativ.*auf den Lehrer/.test(note)));
assert.ok(practicalGovernment('teilnehmen').some(([,note])=>note.includes('an + Dativ')));
// The person is accusative with fragen/anrufen and dative with
// antworten/zuhören, even though the Russian equivalents differ.
for(const [lemma,example] of [
 ['fragen','Ich frage den Lehrer nach dem Termin.'],['antworten','Ich antworte dem Lehrer auf seine Frage.'],
 ['anrufen','Ich rufe den Lehrer an.'],['zuhören','Ich höre dem Lehrer zu.'],
 ['glauben','Ich glaube dir.'],['glauben','Ich glaube an dich.'],
 ['überzeugen','Sie überzeugt den Rat von ihrem Plan.'],['erklären','Sie erklärt dem Kind den Satz.'],
 ['rechnen','Wir rechnen mit einer Verspätung.'],['gefallen','Die Bücher gefallen ihm.'],
 ['gehören','Das Buch gehört dem Lehrer.'],['erreichen','Ich erreiche den Arzt telefonisch.']
]){
 assert.ok(practicalGovernment(lemma).some(([,note])=>note.endsWith(example)),lemma);
}
assert.ok(p.grammar.government.warten.some(r=>r[0]==='auf'&&r[1]==='Acc'&&r[3]>=2));
const vs=p.records.filter(r=>r[1]==='V').map(analyse),as=p.records.filter(r=>r[1]==='ADJ').map(analyse);
const result={verbRecords:vs.length,future:vs.filter(a=>compounds(a).some(t=>t.title==='Futur I'&&t.forms.some(f=>f.length))).length,perfect:vs.filter(a=>compounds(a).some(t=>t.title==='Perfekt'&&t.forms.some(f=>f.length))).length,adjectiveRecords:as.length,derivedAdjectives:as.filter(a=>adjectiveTables(a).length).length,governmentLemmas:Object.keys(p.grammar.government).length,governmentPatterns:Object.values(p.grammar.government).reduce((s,r)=>s+r.length,0)};
console.log(JSON.stringify(result,null,2));console.log('German compound, adjective and government rules OK');
