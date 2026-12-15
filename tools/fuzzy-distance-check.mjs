import assert from 'node:assert/strict';
import {lev} from '../src/worker/fuzzy-distance.ts';
import {syntheticWorker} from './synthetic-worker.mjs';

function reference(a,b){
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const cur=[i];
  for(let j=1;j<=b.length;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
  prev=cur;
 }
 return prev[b.length];
}
const words=['','🙂','🙃','café','cafe','наука','science','sience','sciense','sciece','sciience','scienece','sciene'];
for(let n=1;n<128;n++)words.push(n.toString(2).slice(1).replaceAll('0','a').replaceAll('1','b'));
words.push('z'.repeat(78),'z'.repeat(77)+'a','y'.repeat(79),'z'.repeat(80),'zz'+'a'.repeat(76),'a'.repeat(78),'a'.repeat(77)+'z');
let checks=0;
for(const a of words)for(const b of words)for(const max of [1,2]){
 const expected=b.length>78?max+1:Math.min(reference(a,b),max+1);
 assert.equal(Math.min(lev(a,b,max),max+1),expected,JSON.stringify([a,b,max]));
 checks++;
}
console.log('PASS bounded fuzzy distance against full matrix:',checks,'cases');

async function suggestions(baseline){
 const {call}=await syntheticWorker(baseline);
 const sources=[['concept','conceptual','café','concerto'],['conception','conceptual','cafe']].map((words,i)=>{
  const id='words'+i+'.gls';
  return {id,format:'gls',main:new File(['### Glossary section:\n',...words.map(w=>w+'\nexample\n\n')],id),mdd:[],aux:{},res:{},folder:''};
 });
 await call({t:'load',sources});
 const responses=[];
 for(const enabled of [[true,true],[false,true],[true,false],[false,false]]){
  for(const q of ['conxeptual','conxept','cafe','co','concept','cafés','missing']){
   const {items,fuzzy}=await call({t:'search',enabled,q});responses.push({items,fuzzy});
  }
 }
 return responses;
}
assert.deepEqual(await suggestions(true),await suggestions(false));
console.log('PASS 28 complete suggestion lists and fuzzy flags against the published worker');
