// Run from the repository root. Tests a sense/tag hit among all analyses, not disambiguation.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rolldown} from 'rolldown';
const bundle=await rolldown({input:'src/linguistics/classics.ts'});
const {output}=await bundle.generate({format:'esm'});
await bundle.close();
const {classicalLookup}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const probes={
 la:`puellae puella DAT SG
hominis homo GEN SG
civium civis GEN PL
regibus rex DAT PL
melior melior NOM SG
fortium fortis GEN PL
haec hic NOM NEUT
eorum is GEN PL
quibus qui DAT PL
mihi ego DAT SG
amāvit amo IND 3 SG
amaremus amo SBJV 1 PL
amaverant amo IND 3 PL
amarentur amo SBJV PASS 3 PL
amari amo NFIN PASS
monuerunt moneo IND 3 PL
legeretur lego SBJV PASS 3 SG
audiebant audio IND 3 PL
capiuntur capio PASS 3 PL
fecissent facio SBJV 3 PL
tulisti fero 2 SG
possent possum SBJV 3 PL
esset sum SBJV 3 SG
fuerunt sum IND 3 PL
dixisse dico NFIN
amantis amo GEN SG
venisset venio SBJV 3 SG
ferre fero NFIN
eunt eo IND 3 PL
uiderunt video IND 3 PL`,
 grc:`λόγου λόγος GEN SG
πόλεως πόλις GEN SG
ἀνδρῶν ἀνήρ GEN PL
γυναικός γυνή GEN SG
σώματα σῶμα NOM PL
βασιλέως βασιλεύς GEN SG
μεγάλων μέγας GEN PL
πολλῶν πολύς GEN PL
τούτων οὗτος GEN PL
αὐτοῦ αὐτός GEN SG
ἐμοί ἐγώ DAT SG
ἡμεῖς ἐγώ NOM PL
ἔλαβον λαμβάνω AOR 3 PL
ἐγένετο γίγνομαι AOR 3 SG
εἶπεν λέγω AOR 3 SG
ἦν εἰμί IND 3 SG
ἔσται εἰμί FUT 3 SG
εἴη εἰμί OPT 3 SG
εἶναι εἰμί NFIN
ὄντος εἰμί GEN SG
ἦλθεν ἔρχομαι AOR 3 SG
λαβεῖν λαμβάνω NFIN AOR
ἔδωκε δίδωμι AOR 3 SG
δοῦναι δίδωμι NFIN AOR
ἰδών ὁράω AOR NOM SG
γεγονέναι γίγνομαι NFIN
ποιεῖν ποιέω NFIN
ἐλύθησαν λύω AOR PASS 3 PL
λύοιμι λύω OPT 1 SG
λύσας λύω AOR NOM SG`
};
const fold=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
for(const [lang,rows] of Object.entries(probes)){
 const file=readFileSync('public/'+lang+'/paradigms.gz'),t=performance.now();
 const raw=gunzipSync(file),data=JSON.parse(raw),unpack=performance.now()-t;
 const list=rows.split('\n').map(s=>s.split(' ')),miss=[];
 for(const [form,lemma,...tags] of list){
  const found=classicalLookup(data,lang,form);
  if(!found.some(a=>fold(a.lemma)===fold(lemma)&&a.matches.some(m=>tags.every(k=>m.tags.split(/[;+]/).includes(k)))))miss.push(form);
 }
 const times=[];
 for(let i=0;i<20;i++)for(const [form] of list){
  const t=performance.now();classicalLookup(data,lang,form);times.push(performance.now()-t);
 }
 times.sort((a,b)=>a-b);
 const pos={};let records=0;
 for(const entry of data.entries){const row=entry.split('|'),p=row[1];pos[p]=(pos[p]||0)+1;records+=row.length-2;}
 console.log(JSON.stringify({lang,pack:file.length,raw:raw.length,entries:data.entries.length,pos,records,keys:data.index.length,unpackMs:+unpack.toFixed(1),p50:+times[300].toFixed(3),p95:+times[570].toFixed(3),hits:list.length-miss.length,total:list.length,miss}));
}
