import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

export async function checkDisplayNames({send,evaluate,query,click,enter,profile}){
  const root=path.join(profile,'NamesFixture'),sub=path.join(root,'French');
  await mkdir(sub,{recursive:true});
  const file='cafe\u0301.dsl';
  const dsl='#NAME "Technical metadata"\n#INDEX_LANGUAGE "French"\n#CONTENTS_LANGUAGE "French"\n\ncafé\n\tArticle témoin\n';
  await writeFile(path.join(sub,file),dsl);
  await writeFile(path.join(sub,'other.dsl'),dsl.replace('Technical metadata','Other technical name'));
  const manifest=path.join(root,'Slovar names.json');
  await writeFile(manifest,JSON.stringify({version:1,names:{'French/café.dsl':'Café — dictionnaire','French/other.dsl':'Autre dictionnaire','unmatched.dsl':'Never applied'}}));
  async function drop(){
    for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:{items:[],files:[root],dragOperationsMask:1}});
    await query("window.__dbg?.state.ready && window.__dbg.state.status.filter(s=>s.s==='ready').length===2");
  }
  await drop();
  const labels=()=>evaluate(()=>[...document.querySelectorAll('#dictlist .dict .nm')].map(e=>e.firstChild?.textContent));
  await query("document.querySelector('#dictlist').textContent.includes('Café — dictionnaire') && document.querySelector('#dictlist').textContent.includes('Autre dictionnaire')");
  const ids=await evaluate(()=>window.__dbg.state.sources.map(s=>s.id));
  assert.equal(ids.length,2);
  assert.ok(ids.some(id=>id.normalize('NFC')==='French/café.dsl'));
  await enter('#q','café');
  await query("document.querySelector('#out .card header b')?.textContent");
  assert.ok(await evaluate(()=>[...document.querySelectorAll('#out .card header b')].some(e=>e.textContent==='Café — dictionnaire')));
  const id=ids.find(id=>id.normalize('NFC')==='French/café.dsl');
  await evaluate(id=>[...document.querySelectorAll('#dictlist .dict')].find(e=>e.dataset.id===id).querySelector('.pen').click(),id);
  await evaluate(()=>{const e=document.querySelector('#dictlist .rename');e.value='My manual name';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
  await query("document.querySelector('#dictlist').textContent.includes('My manual name')");
  await drop();
  assert.ok((await labels()).includes('My manual name'));
  assert.deepEqual(await evaluate(()=>window.__dbg.state.sources.map(s=>s.id)),ids);
  await evaluate(id=>[...document.querySelectorAll('#dictlist .dict')].find(e=>e.dataset.id===id).querySelector('.pen').click(),id);
  await evaluate(()=>{const e=document.querySelector('#dictlist .rename');e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
  await query("document.querySelector('#dictlist').textContent.includes('Café — dictionnaire')");
  await writeFile(manifest,'{malformed');
  await drop();
  await query("document.querySelector('#dictlist').textContent.includes('Technical metadata')");
  assert.deepEqual(await evaluate(()=>window.__dbg.state.sources.map(s=>s.id)),ids);
  console.log('Local display names: exact relative paths, Unicode NFC, article headers, manual override/reset, invalid manifest fallback, unchanged IDs OK');
}
