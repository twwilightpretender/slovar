import {prepare,appendStyles} from '../src/ui/render.ts';
import {Resources} from '../src/ui/resources.ts';
import {setting,strings,stringMap,numberMap} from '../src/ui/settings.ts';
import {loadLayout} from '../src/ui/layout.ts';
import {EngineClient} from '../src/ui/engine-client.ts';
import {putNote,deleteNote,readNotes,NoteConflict} from '../src/ui/reader-research-store.ts';
import {attachResearch} from '../src/ui/reader-research.ts';
import {cleThemeCss} from '../src/ui/robert-cle.ts';
export {putNote,deleteNote,readNotes};

const check=(condition,message)=>{if(!condition)throw Error(message);};
const until=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('Fixture condition timed out');};
const note=id=>({id,documentId:'synthetic-stabilization',title:'Synthetic',language:'de',start:0,end:5,quote:'quote',before:'',after:'',comment:'original',created:'2026-01-01',updated:'2026-01-01'});

export async function runStabilization(){
  const results=[];
  const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  const literal='p{color:red}</style><img id="css-breakout" src=x onerror="window.bad=1"><style>';
  appendStyles(root,[literal]);
  check(root.children.length===1&&root.firstChild.textContent===literal,'CSS must stay literal style text');
  const pr=prepare(`<template><template><img onerror="bad()"></template><style>@import 'bad';</style></template>
    <svg><foreignObject><iframe srcdoc="bad"></iframe></foreignObject><a xlink:href="javascript:bad()">bad</a></svg>
    <math><mtext><img src=x onerror="bad()"></mtext></math><object data=x></object><input autofocus>
    <a href="java&#10;script:bad()" ping="https://invalid.test">bad</a><a href="https://example.test">link</a>
    <table><tr><td class="keep" style="color:red">layout</td></tr></table><a href="entry://word">word</a>
    <img data-res="picture.png"><span data-snd="voice.wav">sound</span><a data-w="other">other</a>
    <div style="background:u\\72l(https://invalid.test)">bad CSS</div>`);
  const body=document.createElement('div');body.innerHTML=pr.body;
  check(!body.querySelector('template,svg,math,iframe,object,input,[onerror],[ping],[srcdoc]'),'Dangerous structures removed');
  check(!body.querySelector('a[href^="java"]')&&body.querySelector('a[href^="https"]')?.rel==='noopener noreferrer','Link schemes and attributes');
  check(body.querySelector('td.keep')?.textContent==='layout'&&body.querySelector('[data-w="word"]')&&body.querySelector('[data-w="other"]')&&body.querySelector('img[data-res]')&&body.querySelector('[data-snd]'),'Dictionary layout/resources retained');
  check(pr.styles.length===0,'Nested template styles dropped');
  window.__stabilizationStage=results.length+1;
  results.push('DOM style text; HTML structures/attributes; dictionary layout/link/image/audio markers');

  const enc=new TextEncoder(), requested=[], revoked=[];
  let version='one',release;
  const originalRevoke=URL.revokeObjectURL;
  URL.revokeObjectURL=url=>{revoked.push(url);originalRevoke.call(URL,url);};
  const resource=new Resources(async(_,name)=>{
    requested.push(name);
    if(name==='pending')return new Promise(resolve=>{release=()=>resolve({mime:'text/plain',data:enc.encode('obsolete').buffer});});
    if(name==='late.css')return new Promise(resolve=>{release=()=>resolve({mime:'text/css',data:enc.encode('@font-face{font-family:Late;src:url(old.woff)}').buffer});});
    const text=name==='import.css'?'p{background:url(picture.png)}':version;
    return {mime:'text/plain',data:enc.encode(text).buffer};
  });
  try{
    const first=await resource.url(0,'picture.png');
    check(await (await fetch(first)).text()==='one','First resource');
    const processed=await resource.inline(0,`@IMPORT url(https://invalid.test/a.css); @import 'import.css';
      @font-face{font-family:Test;src:url(font.woff)}
      p{color:red;background:url(https://invalid.test/x)}
      b{background:u\\72l("https://invalid.test/a'b")}
      i{background:image-set("https://invalid.test/image" 1x)}
      em{background:url(//invalid.test/x)} a{background:url(data:image/svg+xml,bad)}`);
    check(!processed.includes('invalid.test')&&!processed.includes('data:image')&&processed.includes('blob:')&&processed.includes('color: red'),'CSS external URL blocking/local imports');
    check(requested.every(x=>!x.includes(':')&&!x.startsWith('//')),'Only dictionary resources requested');
    check(document.head.textContent.includes('font-family: Test'),'Font hoisted');
    const pending=resource.url(0,'pending');
    resource.reset();release();
    check(await pending===null&&revoked.includes(first)&&!document.head.textContent.includes('font-family: Test'),'Reset releases blobs/fonts and pending data');
    version='two';const second=await resource.url(0,'picture.png');
    check(second!==first&&await (await fetch(second)).text()==='two','Same dict/name after source switch');
    const late=resource.stylesheet(0,'late.css');resource.reset();release();
    check(await late===''&&!document.head.textContent.includes('Late'),'Late CSS cannot hoist fonts');
    const themed=cleThemeCss('@media(prefers-color-scheme:dark){.robert{color:white}} .robert{font-size:16px}');
    check(themed.includes('data-cle-theme="dark"')&&themed.includes('font-size'),'CLE native theme retained');
  }finally{resource.reset();URL.revokeObjectURL=originalRevoke;}
  window.__stabilizationStage=results.length+1;
  results.push('CSS URLs/imports; local resources; generation reset; obsolete blobs/fonts; late CSS; CLE themes');

  const untouched='synthetic-reader-data';localStorage.setItem('reader-stabilization-sentinel',untouched);
  for(const key of ['off','recent','notdup','fav'])for(const value of ['{','null','{}','1','[1]']){
    localStorage.setItem(key,value);check(setting(key,strings,[]).length===0,'Typed array fallback '+key);
  }
  for(const [key,valid] of [['dnames',stringMap],['dhidden',stringMap],['usage',numberMap]])for(const value of ['{','null','[]','1','{"x":false}']){
    localStorage.setItem(key,value);check(Object.keys(setting(key,valid,{})).length===0,'Typed map fallback '+key);
  }
  localStorage.setItem('layout','{"groups":[null],"order":1}');check(loadLayout().groups.length===0,'Corrupt layout');
  check(localStorage.getItem('reader-stabilization-sentinel')===untouched,'Unrelated reader data preserved');
  window.__stabilizationStage=results.length+1;
  results.push('Corrupt settings JSON/types and layout; unrelated storage retained');

  const n=note(crypto.randomUUID());await putNote(n);
  let current=(await readNotes(n.documentId)).find(x=>x.id===n.id);
  const writes=await Promise.allSettled(['A','B'].map(comment=>putNote({...current,comment},current.revision)));
  check(writes.filter(x=>x.status==='fulfilled').length===1&&writes.some(x=>x.status==='rejected'&&x.reason instanceof NoteConflict),'Atomic concurrent edit conflict');
  try{await deleteNote(current);throw Error('Stale delete succeeded');}catch(e){check(e instanceof NoteConflict,'Stale delete conflict');}
  current=(await readNotes(n.documentId)).find(x=>x.id===n.id);await deleteNote(current);
  try{await putNote({...current,comment:'resurrect'},current.revision);throw Error('Resurrection succeeded');}catch(e){check(e instanceof NoteConflict,'Edit after delete conflict');}
  check(!(await readNotes(n.documentId)).some(x=>x.id===n.id),'Deleted note stays deleted');

  // Two independent views of the same record exercise stale UI snapshots.
  const ui=note(crypto.randomUUID());await putNote(ui);
  const mount=document.createElement('div');document.body.append(mount);
  const doc={id:ui.documentId,title:'Synthetic'};
  function view(){
    const container=document.createElement('div'),page=document.createElement('div'),tools=document.createElement('div');
    page.textContent='quote';container.append(tools,page);mount.append(container);
    const api=attachResearch(page,tools,()=>doc,()=>page.textContent,()=>{},()=>{},()=>[doc],async()=>true);
    api.refresh();return {container,api};
  }
  const a=view(),b=view();
  await until(()=>a.container.querySelector('.reader-notes article')&&b.container.querySelector('.reader-notes article'));
  const promptOriginal=window.prompt,confirmOriginal=window.confirm;
  try{
    window.prompt=()=> 'first editor';window.confirm=()=>true;
    await a.container.querySelector('.reader-notes article button:nth-child(2)').onclick();
    window.prompt=()=> 'unsaved second editor';
    await b.container.querySelector('.reader-notes article button:nth-child(2)').onclick();
    check(b.container.querySelector('.reader-note-recovery textarea')?.value==='unsaved second editor','Conflict draft retained');
    check(b.container.querySelector('.reader-notes article p').textContent==='first editor','Conflicting UI refreshed');
    const fresh=(await readNotes(ui.documentId)).find(x=>x.id===ui.id);await deleteNote(fresh);
    window.prompt=()=> 'draft after deletion';
    await b.container.querySelector('.reader-notes article button:nth-child(2)').onclick();
    check(b.container.querySelector('.reader-note-recovery textarea')?.value==='draft after deletion'&&!b.container.querySelector('.reader-notes article'),'Deleted-note draft retained on refresh');
  }finally{window.prompt=promptOriginal;window.confirm=confirmOriginal;mount.remove();}
  window.__stabilizationStage=results.length+1;
  results.push('Atomic note edits/stale delete/deleted-note edits; two-view conflict refresh and recoverable drafts');

  for(const event of ['onerror','onmessageerror']){
    let fake,errors=0,received=0;
    const client=new EngineClient(()=>fake={postMessage(){},terminate(){}},()=>received++,()=>errors++);
    const p1=client.call({t:'stats',id:1}),p2=client.call({t:'stats',id:2});
    fake[event]({message:'synthetic fatal',preventDefault(){}});
    const settled=await Promise.allSettled([p1,p2,client.call({t:'stats',id:3})]);
    check(settled.every(x=>x.status==='rejected')&&errors===1,'Fatal settles all calls and future calls');
    const old=fake;client.restart();const retry=client.call({t:'stats',id:4});
    old.onmessage({data:{t:'dict',idx:0,status:{s:'queued'}}});
    fake.onmessage({data:{t:'stats',id:4,heapMB:0,entries:0,dicts:0}});
    check((await retry).t==='stats'&&received===0,'Explicit recovery ignores obsolete worker messages');
    const switching=client.call({t:'stats',id:5});client.restart();
    check((await Promise.allSettled([switching]))[0].status==='rejected','Source switch rejects pending calls');
  }
  window.__stabilizationStage=results.length+1;
  results.push('Worker fatal/message errors reject pending calls; explicit recovery; obsolete worker messages');
  return results;
}
