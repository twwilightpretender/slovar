import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
export async function checkVisualPolish({send,evaluate,query,click,enter,profile}){
 await query('document.querySelector(".home-dashboard") && !document.querySelector(".home-section-head button").disabled');
 await assert.doesNotReject(()=>click('.home-section-head button'));
 await query('!document.querySelector("#reader-panel").hidden');
 await evaluate(()=>{const e=document.querySelector('#reader-text');e.value='Premier texte. Bonjour monde.';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await query('localStorage.getItem("reader-text-v1")?.includes("Bonjour")');
 await click('#reader-close');
 await query('document.querySelector(".home-book")?.dataset.homeDoc==="legacy"');
 await click('.home-book');await query('!document.querySelector("#reader-panel").hidden && document.querySelector("#reader-text").value.includes("Bonjour")');
 await click('#reader-close');
 const file=path.join(profile,'fr-fr.gls');
 await writeFile(file,'### Glossary section:\nbonjour\nSalutation.\n\nmonde\nTerre.\n');
 const data={items:[],files:[file],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:600,y:300,data});
 await query('window.__dbg.state.ready && document.querySelector(".home-intro")');
 assert.equal(await evaluate(()=>document.querySelector('.dict-language').textContent),'FR');
 await evaluate(()=>document.querySelector('#dictlist .star').click());
 await query('document.querySelector(".home-dictionary")?.dataset.homeSource==="fr-fr.gls"');
 await click('.home-dictionary');
 await query('document.querySelector("#library-dialog").open && document.querySelectorAll(".library-headwords button").length===2');
 await click('.library-headwords button');await query('document.querySelector("#out h1")?.textContent==="bonjour"');
 await click('#home-button');await query('document.querySelector(".home-dashboard") && !document.querySelector("#out h1")');
 await query('document.querySelector("[data-home-word=bonjour]")');
 await click('[data-home-word=bonjour]');await query('document.querySelector("#out h1")?.textContent==="bonjour"');
 await click('#home-button');
 for(const theme of ['light','dark']){
  const colours=new Set();
  for(const look of ['classic','violet','sunset','sakura','ocean','forest','paper','night','graphite']){
   colours.add(await evaluate(({theme,look})=>{
    const r=document.documentElement;r.dataset.theme=theme;
    document.querySelector('#looks [data-look='+look+']').click();
    return getComputedStyle(r).getPropertyValue('--bg').trim();
   },{theme,look}));
   for(const [width,height] of [[320,568],[390,844],[844,390],[1450,900]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<821});
    await query('innerWidth==='+width);
    const m=await evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth,home:document.querySelector('.home-dashboard').scrollWidth,available:document.querySelector('.home-dashboard').clientWidth,button:document.querySelector('.home-book').getBoundingClientRect().height}));
    assert.ok(m.page<=m.viewport+1,JSON.stringify({theme,look,width,...m}));assert.ok(m.home<=m.available+1,JSON.stringify(m));assert.ok(m.button>32);
   }
  }
  assert.equal(colours.size,9,theme+' Classic palettes');
 }
 await evaluate(()=>{document.documentElement.dataset.theme='light';delete document.documentElement.dataset.style;delete document.documentElement.dataset.palette;});
 if(process.env.SLOVAR_VISUAL_PREVIEW){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:900,deviceScaleFactor:1,mobile:false});
  await query('innerWidth===1450');
  await new Promise(resolve=>setTimeout(resolve,350));
  await writeFile(path.join(process.env.SLOVAR_VISUAL_PREVIEW,'slovar-home-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate(()=>{document.documentElement.dataset.theme='dark';document.documentElement.dataset.style='soft';document.documentElement.dataset.palette='ocean';});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await query('innerWidth===390');
  await new Promise(resolve=>setTimeout(resolve,350));
  await writeFile(path.join(process.env.SLOVAR_VISUAL_PREVIEW,'slovar-home-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 console.log('Visual polish: disconnected reading, saved text resume, favorite source browse, search history, home navigation, language badge and all 18 theme/appearance combinations at four viewport sizes OK');
}
