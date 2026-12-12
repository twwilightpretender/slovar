// Frozen before v3. Count tokens with actual form readings only, not bare lemma hits.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const root=process.argv.find(a=>a.startsWith('--root='))?.slice(7)??'.';
const b=await rolldown({input:root+'/src/linguistics/classics.ts'});
const {output}=await b.generate({format:'esm'});await b.close();
const {classicalLookup}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const data=JSON.parse(readFileSync('tools/classic-texts.json','utf8'));
const packages={};
const fold=(s,l)=>l==='grc'?s.normalize('NFC').toLowerCase().replace(/ς/g,'σ'):
 s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/v/g,'u').replace(/j/g,'i');
const flags=t=>t.replace('PST;PFV','PRF').replace('PST;IPFV','IMPF').split(/[;+]/);
const rows={};
for(const [id,p] of Object.entries(data)){
 const l=['ar','pl'].includes(id)?'grc':'la';
 const pack=packages[l]??=JSON.parse(gunzipSync(readFileSync(root+'/public/'+l+'/paradigms.gz')));
 const tokens=p.tokens.split(' ');
 assert.equal(tokens.length,150);assert.equal(p.gold.length,24);
 assert.equal(new Set(p.gold.map(row=>Number(row.split(' ')[0]))).size,24);
 const analyses=tokens.map(word=>classicalLookup(pack,l,word).flatMap(a=>a.matches.map(r=>({
  lemma:fold(a.lemma,l),pos:a.pos,tags:flags(r.tags),exact:!a.approximate
 }))));
 const missed=[],unknown=[];
 const total={};
 for(const [name,from,to] of [['dev',0,100],['last',100,150]]){
  const block=analyses.slice(from,to);
  const gold=p.gold.map(s=>s.split(' ')).filter(([n])=>+n>from&&+n<=to);
  assert.equal(gold.length,(to-from)*.16);
  const score={tokens:block.length,hit:block.filter(a=>a.length).length,exact:block.filter(a=>a.some(x=>x.exact)).length,
   sample:gold.length,lemma:0,morph:0,multi:0,correctMulti:0,firstLemma:0,firstMorph:0};
  for(const [n,h,pos,...expected] of gold){
   const all=analyses[n-1];
   const same=all.filter(r=>h.split('|').some(x=>fold(x,l)===r.lemma));
   if(same.length)score.lemma++;
   const agrees=r=>r.pos===pos&&expected.every(t=>r.tags.includes(t)
    ||['MID','PASS'].includes(t)&&r.tags.includes('MP')||t==='MP'&&r.tags.some(x=>['MID','PASS'].includes(x)));
   const ok=same.some(agrees);
   if(same.includes(all[0])){
    score.firstLemma++;
    if(agrees(all[0]))score.firstMorph++;
   }
   const multi=new Set(all.map(a=>[a.lemma,a.pos,...a.tags.slice().sort()].join('/'))).size>1;
   if(multi)score.multi++;
   if(ok){score.morph++;if(multi)score.correctMulti++;}
   else if(name==='dev'||process.argv.includes('--report'))missed.push(tokens[n-1]+' '+(same.length?'tags':all.length?'lemma':'missing'));
  }
  block.forEach((a,i)=>{if(!a.length&&(name==='dev'||process.argv.includes('--report')))unknown.push(tokens[i+from]);});
  total[name]=score;
 }
 rows[id]=total;
 if(process.argv.includes('--detail'))console.error(id,'missing',Array.from(new Set(unknown)).join(' '),'sample',missed.join(', '));
}
if(process.argv.includes('--check'))assert.deepEqual(rows,JSON.parse(readFileSync('tools/classic-texts-v3.json','utf8')));
console.log(JSON.stringify(rows));
