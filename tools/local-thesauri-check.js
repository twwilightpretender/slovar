import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

export async function checkRealThesauri({send,evaluate,query,enter,click,profile,run}) {
  const root=process.env.SLOVAR_LOCAL_THESAURI;
  // A second fixture keeps the chosen folder's name in the source IDs.
  const fixture=path.join(profile,'ordinary.gls');
  await writeFile(fixture,'### Glossary section:\nparler\nordinary article\n');
  const drag={items:[],files:[root,fixture],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:drag});
  await query('window.__dbg?.state.ready && window.__dbg.state.sources.length >= 5');
  const loaded=await evaluate(()=>window.__dbg.state.sources.map((s,i)=>({id:s.id,format:s.format,status:window.__dbg.state.status[i]})));
  console.log('Local sources',JSON.stringify(loaded));
  assert.ok(loaded.filter(s=>s.id.includes('Thesauri/') && s.status.s==='ready').length>=4);
  const articles=await evaluate(async()=>{
    const r=await window.__dbg.call({t:'article',h:'parler',enabled:window.__dbg.state.sources.map(()=>true),exact:true});
    return r.parts.map(p=>({id:window.__dbg.state.sources[p.dict].id,entries:p.entries.map(e=>{
      const doc=new DOMParser().parseFromString(e.html,'text/html');
      const nodes=Array.from(doc.body.querySelectorAll('*'));
      return {head:e.h,htmlLength:e.html.length,tags:[...new Set(nodes.map(n=>n.tagName))],
        classes:[...new Set(nodes.flatMap(n=>[...n.classList]))].slice(0,25),
        colors:[...new Set(nodes.map(n=>n.getAttribute('color')||n.getAttribute('style')).filter(Boolean))].slice(0,20),
        structure:[...doc.body.children].slice(0,8).map(n=>({tag:n.tagName,cls:n.className,childTags:[...n.children].map(c=>c.tagName)}))};
    })}));
  });
  console.log('Article structure',JSON.stringify(articles));
  if(process.env.SLOVAR_THESAURI_INSPECT==='1')return;
  await enter('#q','parler');
  await query('document.querySelector("#out h1")?.textContent==="parler"');
  assert.equal(await run('document.querySelectorAll("#out .card").length'),1);
  await click('#fr-open');
  await enter('#fr-panel input','savoir');
  await query('!!document.querySelector(".fr-install button")');
  await click('.fr-install button');
  await query('!!document.querySelector("[data-section=synonyms]")');
  await click('[data-section=synonyms]');
  await query('document.querySelectorAll(".fr-thesaurus-source").length===4');
  const structure=await evaluate(()=>{
    const all=[...document.querySelectorAll('.fr-thesaurus-source')];
    for(const source of all)source.open=true;
    return all.map(source=>({
      source:source.querySelector('summary').textContent,
      groups:source.querySelectorAll('.fr-thesaurus-sense').length,
      definitions:source.querySelectorAll('.fr-thesaurus-definition').length,
      synonyms:source.querySelectorAll('.fr-thesaurus-synonym').length,
      antonyms:source.querySelectorAll('.fr-thesaurus-antonym').length,
      themes:source.querySelectorAll('.fr-thesaurus-theme').length,
      original:source.querySelectorAll('.fr-thesaurus-original').length,
    }));
  });
  assert.equal(structure.filter(s=>s.definitions>0&&s.synonyms>0&&s.antonyms>0).length,3);
  assert.equal(structure.filter(s=>s.themes>0&&s.synonyms===0&&s.antonyms===0).length,1);
  assert.ok(structure.every(s=>s.groups&&s.original));
  console.log('Structured local thesauri',JSON.stringify(structure));
  if(process.env.SLOVAR_SCREENSHOTS){
    await evaluate(()=>{
      const all=[...document.querySelectorAll('.fr-thesaurus-source')];
      for(const source of all)source.open=false;
      const first=all.find(s=>s.querySelector('.fr-thesaurus-definition'));
      first.open=true;
      first.scrollIntoView({block:'start'});
    });
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'15-local-thesauri.png'),Buffer.from(data,'base64'));
    await evaluate(()=>{
      const all=[...document.querySelectorAll('.fr-thesaurus-source')];
      for(const source of all)source.open=false;
      const thematic=all.find(s=>s.querySelector('.fr-thesaurus-theme'));
      thematic.open=true;thematic.scrollIntoView({block:'start'});
    });
    const thematic=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'16-thematic-thesaurus.png'),Buffer.from(thematic.data,'base64'));
  }
  console.log('Real local DSL, MDX and StarDict articles: automatic roles, structured senses, thematic separation and originals OK');
}
