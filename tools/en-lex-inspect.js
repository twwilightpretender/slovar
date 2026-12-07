import path from 'node:path';
import {writeFile} from 'node:fs/promises';
export async function inspectEnglish({send,evaluate,query,profile}){
 const fixture=path.join(profile,'ordinary-en-en.gls');
 await writeFile(fixture,'### Glossary section:\nknowledge\nTest article\n');
 const files=[process.env.SLOVAR_EN_USAGE_ROOT,process.env.SLOVAR_EN_THESAURI_ROOT,fixture].filter(Boolean);
 const data={items:[],files,dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query('window.__dbg?.state.ready');
 console.log('SOURCES',await evaluate(()=>window.__dbg.state.sources.map((s,i)=>({id:s.id,status:window.__dbg.state.status[i].s}))));
 for(const h of ['knowledge','understanding','understand','take','depend','decision','make','know','good']){
 const rows=await evaluate(async h=>{
 const {sources}=window.__dbg.state;
 const r=await window.__dbg.call({t:'article',h,enabled:sources.map(()=>true),exact:true});
 return r.parts.map(p=>({id:sources[p.dict].id,entries:p.entries.map(e=>{
 const t=document.createElement('template');t.innerHTML=e.html;
 const count={};for(const n of t.content.querySelectorAll('*')){const k=n.tagName+(n.className?'.'+n.className:'');count[k]=(count[k]||0)+1;}
 return {head:e.h,bytes:e.html.length,classes:Object.entries(count).sort((a,b)=>b[1]-a[1]).slice(0,30),structure:[...t.content.children].slice(0,8).map(n=>({tag:n.tagName,cls:n.className,children:[...n.children].slice(0,10).map(c=>({tag:c.tagName,cls:c.className,child:[...c.children].slice(0,8).map(x=>[x.tagName,x.className])}))})),links:[...t.content.querySelectorAll('a[href]')].slice(0,4).map(n=>[n.getAttribute('href')?.split(':')[0],n.className])};
 })}));
 },h);
 console.log('SAMPLE',h,JSON.stringify(rows));
 }
}
