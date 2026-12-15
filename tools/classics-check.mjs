// Run from the project root. Only uses packaged files and an in-memory cache.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rolldown} from 'rolldown';

async function load(input){
 const bundle=await rolldown({input});
 try{
  const {output}=await bundle.generate({format:'esm'});
  return await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
 }finally{await bundle.close();}
}
const {classicalStatus}=await load('src/linguistics/classics-status.ts');
const {classicalModule}=await load('src/linguistics/classics.ts');
const {classicPackages}=await load('src/linguistics/classics-package.ts');
const base='https://local.invalid/';
const files=new Map();
globalThis.caches={open:async()=>({
 match:async key=>files.get(String(key))?.clone(),
 put:async(key,r)=>files.set(String(key),r),
})};
globalThis.fetch=async url=>{
 assert.ok(String(url).startsWith(base));
 return new Response(await readFile('public'+url.pathname));
};
const la=classicalModule('la'),grc=classicalModule('grc');
assert.equal(await la.lemmas(base,'puellae'),undefined);
for(const pack of Object.values(classicPackages))await pack.install(base,()=>{});
globalThis.fetch=async()=>{throw Error('offline');};
const puella=(await la.analyse(base,'puellae')).find(r=>r.lemma==='puella');
assert.deepEqual(puella.matches.map(r=>r.tags).sort(),['DAT;SG','GEN;SG','NOM;PL','VOC;PL']);
assert.ok((await la.analyse(base,'puella')).some(a=>a.approximate&&a.matches.some(m=>m.form==='puellā')));
assert.ok((await la.lemmas(base,'hominis')).some(r=>r.lemma==='homō'));
assert.ok((await la.lemmas(base,'amāvit')).some(r=>r.lemma==='amō'));
assert.ok((await grc.lemmas(base,'ἀνθρώποις')).some(r=>r.lemma==='ἄνθρωπος'));
assert.equal((await grc.analyse(base,'λογου'))[0].approximate,true);
assert.equal((await grc.analyse(base,'λόγου'.normalize('NFD')))[0].lemma,'λόγος');
assert.equal((await grc.analyse(base,'λόγου'))[0].approximate,false);
assert.ok((await grc.analyse(base,'λόγος'))[0].forms.some(f=>f.tags==='NOM;DU'));
assert.deepEqual((await grc.analyse(base,'ἔλαβον'))[0].matches.map(r=>r.tags),['IND;ACT;AOR;1;SG','IND;ACT;AOR;3;PL']);
assert.deepEqual(await grc.analyse(base,'nonsense'),[]);
for(const [form,lemma] of [['dixit','dīcō'],['fēcērunt','faciō'],['scripsi','scrībō'],['posse','possum'],['videt','videō']]){
 assert.ok((await la.lemmas(base,form)).some(r=>r.lemma===lemma),form);
}
for(const [form,lemma] of [['ἐγένετο','γίγνομαι'],['εἰσίν','εἰμί'],['πόλεως','πόλις'],['ἔγραψαν','γράφω'],['εἶπεν','λέγω'],['ψυχῆς','ψυχή']]){
 assert.ok((await grc.lemmas(base,form)).some(r=>r.lemma===lemma),form);
}
const neutral=await grc.analyse(base,'ὄν');
assert.ok(neutral.some(a=>a.lemma==='εἰμί'&&a.pos==='V.PTCP'&&a.matches.length===2));
assert.ok(!(await grc.analyse(base,'ἔγραψανν')).length);
assert.ok(!(await grc.analyse(base,'ἐγένετον')).length);
assert.equal((await grc.analyse(base,'ὄρος'))[0].lemma,'ὄρος');
assert.equal((await grc.analyse(base,'ὅρος'))[0].lemma,'ὅρος');
assert.equal((await grc.analyse(base,'τῶν')).filter(a=>a.pos==='ART').length,3);
for(const [mod,form,source,tag] of [
 [grc,'ἰδών','Perseus AGLDT','AOR'],[grc,'λύοιμι','Platinum Dict','OPT'],
 [grc,'ἐλύθησαν','Platinum Dict','PASS'],[grc,'ἐπαίδευσαν','Platinum Dict','AOR'],
 [la,'legeretur','LatInfLexi','SBJV'],[la,'uiderunt','LatInfLexi','PRF'],
 [la,'esset','Perseus AGLDT','SBJV'],[la,'quibus','Perseus AGLDT','PL'],
]){
 const found=await mod.analyse(base,form);
 assert.ok(found.some(a=>a.source===source&&a.matches.some(m=>m.tags.split(';').includes(tag))),form);
 assert.ok(!found.some(a=>a.pos==='SUP'&&a.source==='Perseus AGLDT'));
}
assert.ok((await grc.analyse(base,'ἰδών')).some(a=>a.lemma==='εἶδον'));
assert.ok((await grc.lemmas(base,'ἰδών')).some(a=>a.lemma==='ὁράω'));
assert.ok((await grc.analyse(base,'εἶπε')).some(a=>a.lemma==='εἶπον'&&a.related==='λέγω'));
assert.ok((await la.analyse(base,'uiderunt')).some(a=>a.approximate||a.matches.some(m=>m.form==='uiderunt')));
for(const [token,lemma,features] of [
 ['δʼ','δέ',''],["δι'","διά",""],['προσευξόμενός','προσεύχομαι','FUT MID NOM MASC SG'],
 ['θεωρήσαντες','θεωρέω','AOR ACT NOM MASC PL'],['ποιησασῶν','ποιέω','AOR ACT GEN FEM PL'],
 ['δραμόντα','τρέχω','AOR ACC MASC SG'],['ἐγγίγνεται','ἐγγίγνομαι','PRS IND 3 SG'],
 ['ποιήσουσιν','ποιέω','FUT ACT IND 3 PL'],['εἴη','εἰμί','OPT 3 SG'],['εἶδον','ὁράω','AOR 3 PL'],
 ['πράττωμεν','πράττω','SBJV 1 PL'],['πράσσωμεν','πράσσω','SBJV 1 PL'],['ἰδεῖν','ὁράω','AOR NFIN'],
]){
 const readings=await grc.analyse(base,token.normalize('NFD'));
 assert.ok(readings.some(a=>a.lemma===lemma&&!a.approximate&&a.matches.some(m=>
  features.split(' ').every(t=>!t||m.tags.split(';').includes(t)))),token);
}
assert.ok(!(await grc.analyse(base,'πράσσσωμεν')).length);
assert.ok(!(await grc.analyse(base,'ποιήσαντες')).some(a=>a.matches.some(m=>m.tags.includes('PASS'))));
for(const pack of Object.values(classicPackages))assert.match(await pack.readNotice(base,'NOTICE.txt'),/AGLDT/);
// Fresh text, manually marked vowel lengths. The right reading must occur
// somewhere in the list. This does not claim contextual disambiguation.
for(const [mod,source,passage,gold] of [
 [la,'Vergil, Aeneid 1.1–2','Arma virumque canō Trōiae quī prīmus ab ōrīs Ītaliam fātō profugus Lāvīniaque vēnit',[
  [0,'arma','ACC PL'],[1,'vir','ACC SG'],[2,'canō','IND PRS 1 SG'],[3,'Troia','GEN SG'],
  [4,'quī','NOM MASC SG'],[5,'prīmus','NOM MASC SG'],[7,'ōra','ABL PL'],[8,'Italia','ACC SG'],
  [9,'fātum','ABL SG'],[10,'profugus','NOM SG'],[11,'Lāvīnius','ACC NEUT PL'],[12,'veniō','IND 3 SG PFV'],
 ]],
 [grc,'John 1.1–3','Ἐν ἀρχῇ ἦν ὁ λόγος καὶ ὁ λόγος ἦν πρὸς τὸν θεόν καὶ θεὸς ἦν ὁ λόγος οὗτος ἦν ἐν ἀρχῇ πρὸς τὸν θεόν πάντα δι’ αὐτοῦ ἐγένετο',[
  [0,'ἐν','INVAR'],[1,'ἀρχή','DAT SG'],[2,'εἰμί','IND IMPF 3 SG'],[3,'ὁ','NOM MASC SG'],
  [4,'λόγος','NOM SG'],[5,'καί','INVAR'],[9,'πρός','INVAR'],[10,'ὁ','ACC MASC SG'],
  [11,'θεός','ACC SG'],[13,'θεός','NOM SG'],[17,'οὗτος','NOM MASC SG'],[24,'πᾶς','NOM NEUT PL'],
  [25,'διά','INVAR'],[26,'αὐτός','GEN MASC SG'],[27,'γίγνομαι','AOR MID 3 SG'],
 ]],
]){
 const tokens=passage.split(' ');
 const readings=await Promise.all(tokens.map(w=>mod.analyse(base,w.normalize('NFD'))));
 for(const [i,lemma,tags] of gold){
  assert.ok(readings[i].some(a=>a.lemma===lemma&&a.matches.some(m=>tags.split(' ').every(t=>m.tags.split(';').includes(t)))),source+' '+tokens[i]);
 }
 const hits=readings.filter(list=>list.some(a=>a.matches.length)).length;
 console.log(source,hits+'/'+tokens.length,'tokens with readings,',gold.length,'lemma + feature checks');
 assert.equal(hits,tokens.length);
}
assert.equal(classicalStatus(await grc.analyse(base,'ἦν')),'multiple');
assert.equal(classicalStatus(await la.analyse(base,'fātō')),'multiple');
assert.equal(classicalStatus(await la.analyse(base,'lēgit')),'single');
assert.equal(classicalStatus(await la.analyse(base,'zzzzzzque')),'missing');
assert.equal(classicalStatus(await grc.analyse(base,'ξξξξξξξ')),'missing');
assert.equal(classicalStatus([{matches:[]}]),'lemma');
assert.ok((await la.analyse(base,'virumque')).every(a=>a.enclitic==='que'));
assert.ok((await la.analyse(base,'quisque')).every(a=>!a.enclitic));
assert.ok(!(await la.analyse(base,'virumqueque')).length);
// A damaged update cannot displace the offline active release.
const current=await classicPackages.grc.release(base);
globalThis.fetch=async url=>url.pathname.endsWith('manifest.json')?
 Response.json({'paradigms.gz':'a'.repeat(64)}):new Response('wrong digest');
await assert.rejects(classicPackages.grc.install(base,()=>{}),/контрольная сумма/);
assert.equal((await classicPackages.grc.release(base)).hash,current.hash);
globalThis.fetch=async()=>{throw Error('offline');};
assert.ok((await grc.analyse(base,'λύοιμι')).length);
console.log('Classical packages: local install, offline lookup, variants, ambiguous forms and reader lemmas passed.');
