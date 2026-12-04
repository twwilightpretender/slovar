import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile,mkdir} from 'node:fs/promises';

export async function checkDornseiff({send,evaluate,query,click,enter,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  const real=process.env.SLOVAR_DORNSEIFF;
  let folder=real;
  if(!folder){
    folder=path.join(profile,'Thesauri');await mkdir(folder,{recursive:true});
    const rows=['#NAME "Dornseiff synthetic"','#INDEX_LANGUAGE "German"','#CONTENTS_LANGUAGE "German"',''];
    // Aliases and topics beyond the old heading limit, plus more than eight explicit references.
    for(let i=0;i<1600;i++)rows.push('A'+i,'\tUnused fixture','');
    for(let i=1;i<=10;i++)rows.push('link-'+i,'3.'+i+' Testthema '+i,'\t3.'+i+' Testthema '+i,'\t➔ 3.2 Testthema 2','\tTestwort · Testphrase ■ Andere Wörter','');
    rows.push('Testwort',...Array.from({length:10},(_,i)=>'\t<<link-'+(i+1)+'>> 3.'+(i+1)+' Testthema '+(i+1)),'\t<<link-1>> 3.9 Falsche Zuordnung','','Einzelwort','\t<<link-1>> 3.1 Testthema 1','');
    await writeFile(path.join(folder,'Dornseiff.dsl'),rows.join('\n'));
  }
  const data={items:[],files:[folder],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
  await query('window.__dbg?.state.ready && window.__dbg.state.status.some(s=>s.s==="ready")');
  const word=real?'Geist':'Testwort';
  const results=await evaluate(async word=>{
    const {call,state}=window.__dbg;
    const sourceIds=state.sources.map(s=>s.id);
    const response=await call({t:'thematic-search',generation:state.thematicGeneration,q:word,sourceIds});
    const direct=response.hits.filter(h=>h.kind==='dornseiff');
    const first=direct[0];
    const article=first?await call({t:'thematic-article',...first}):null;
    return {hits:direct.map(h=>h.heading),article:!!article?.article?.text,number:article?.article?.heading?.split(' ')[0]};
  },word);
  console.log('Explicit thematic references:',results.hits.length,'article readable:',results.article);
  assert.equal(results.hits.length,real?9:10);
  assert.ok(results.article);
  await click('#de-open');
  await enter('#fr-panel input',word);
  const install=await query('document.querySelector(".fr-install button")?"install":document.querySelector("[data-section=synonyms]")?"ready":""');
  if(install==='install')await click('.fr-install button');
  await query('document.querySelector("[data-section=synonyms]")');
  await click('[data-section=synonyms]');
  try{
    await query('document.querySelectorAll(".dornseiff-hit").length==='+results.hits.length);
  }catch(e){console.error(await evaluate(()=>({
    word:document.querySelector('#fr-panel input')?.value,
    sources:window.__dbg.state.sources.map((s,i)=>[s.id,window.__dbg.state.enabled[i],window.__dbg.state.status[i]?.s]),
    section:!!document.querySelector('.fr-thematic-mentions'),
    hidden:document.querySelector('.fr-thematic-mentions')?.hidden,
    status:document.querySelector('.fr-thematic-mentions [role=status]')?.textContent,
    hits:document.querySelectorAll('.fr-thematic-hit').length,
    result:document.querySelector('.fr-result')?.textContent.slice(0,200)
  })));throw e;}

  await click('.dornseiff-hit summary');
  await query('document.querySelector(".dornseiff-topic .dornseiff-cluster button")');
  await query('document.querySelector(".dornseiff-references button")');
  await click('.dornseiff-references button');
  await query('document.querySelectorAll(".dornseiff-hit").length===1');
  await query('document.querySelector(".dornseiff-hit details").open && document.querySelector(".dornseiff-cluster button")');
  await click('.dornseiff-panel > button:not([hidden]):not(.dornseiff-refresh)');
  await query('document.querySelectorAll(".dornseiff-hit").length==='+results.hits.length);
  await query('document.querySelector(".dornseiff-panel:not([hidden]) h4").textContent==="Dornseiff"');
  assert.equal(await evaluate(()=>[...document.querySelectorAll('.fr-local-thesauri:not(.fr-thematic-mentions) .fr-thesaurus-source')].some(x=>/Dornseiff/i.test(x.textContent))),false);
  await enter('#fr-panel input',real?'Krankheit':'Einzelwort');
  await query('document.querySelectorAll(".dornseiff-hit").length===1 && document.querySelector(".dornseiff-hit details").open && document.querySelector(".dornseiff-cluster button")');
  assert.equal(await evaluate(()=>document.querySelector('.dornseiff-panel').textContent.includes('link-87')),false);
  for(const [width,height] of [[320,568],[390,844],[844,390]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await query('innerWidth==='+width);
    assert.ok(await evaluate(()=>{const e=document.querySelector('.dornseiff-panel');return e.scrollWidth<=e.clientWidth+1&&document.documentElement.scrollWidth<=document.documentElement.clientWidth+1;}));
  }
  console.log('Dornseiff: dedicated view, no duplicate index entries, single topic auto-open, full list, related topic navigation, mobile layout and return OK');
}
