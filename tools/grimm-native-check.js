import assert from 'node:assert/strict';
import path from 'node:path';import {writeFile} from 'node:fs/promises';
export async function checkGrimm({send,evaluate,query,profile}){
 const other=path.join(profile,'ordinary.gls');await writeFile(other,'### Glossary section:\nGeist\n<i>Ordinary article</i>\n');
 const data={items:[],files:[process.env.SLOVAR_GRIMM_FOLDER,other],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query("window.__dbg.state.ready&&window.__dbg.state.status.filter(s=>s.s==='ready').length===2");
 const show=async word=>{await evaluate(w=>window.__dbg.show(w),word);await query("!!document.querySelector('.body.grimm-native')?.shadowRoot?.querySelector('.grimm-article')&&document.querySelector('.result h1')?.textContent==="+JSON.stringify(word));};
 const measure=()=>evaluate(()=>{
 const host=document.querySelector('.body.grimm-native'),root=host.shadowRoot,art=root.querySelector('.art');
 const lum=c=>{const x=c.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*x[0]+.7152*x[1]+.0722*x[2];};
 let bg=host;while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
 const paper=getComputedStyle(bg||document.body).backgroundColor,contrast=c=>{const a=lum(c),b=lum(paper);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
 const styles={};for(const k of ['marker','source','evidence','grammar','verse','poetic']){const el=art.querySelector('.grimm-'+k);if(el)styles[k]={contrast:contrast(getComputedStyle(el).color),count:art.querySelectorAll('.grimm-'+k).length};}
 const ordinary=document.querySelector('.body:not(.grimm-native)')?.shadowRoot?.querySelector('i');
 return {theme:host.dataset.grimmTheme,filter:getComputedStyle(host).filter,style:getComputedStyle(art.querySelector('i')).fontStyle,styles,overflow:art.scrollWidth>art.clientWidth+2,ordinary:ordinary?getComputedStyle(ordinary).fontStyle:null};
 });
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await show('Geist');
 for(const theme of ['light','dark']){
 await evaluate(t=>{if(document.documentElement.dataset.theme!==t)document.querySelector('#theme').click();},theme);
 await query("document.querySelector('.body.grimm-native').dataset.grimmTheme==="+JSON.stringify(theme));
 const m=await measure();console.log('GRIMM Geist',theme,JSON.stringify(m));
 assert.equal(m.filter,'none');assert.equal(m.style,'normal');assert.equal(m.ordinary,'italic');assert.ok(m.styles.marker.count>0);assert.ok(m.styles.source.count>0);assert.ok(m.styles.evidence.count>0);
 for(const x of Object.values(m.styles))assert.ok(x.contrast>=4.5);
 }
 for(const word of ['Wirklichkeit','Geist','Sein','laufen','Zeit','Freiheit','Wahrheit']){
 await show(word);
 const equal=await evaluate(async w=>{const host=document.querySelector('.body.grimm-native'),i=Number(host.dataset.dict),enabled=window.__dbg.state.sources.map((_,j)=>i===j),r=await window.__dbg.call({t:'article',h:w,enabled,exact:true});
 const norm=s=>s.replace(/\s+/gu,' ').trim(),raw=r.parts[0].entries.map(x=>new DOMParser().parseFromString(x.html,'text/html').body.textContent).join(''),render=host.shadowRoot.querySelector('.art').textContent;
 return {text:norm(raw)===norm(render),entries:r.parts[0].entries.length,markers:host.shadowRoot.querySelectorAll('.grimm-marker').length,verse:host.shadowRoot.querySelectorAll('.grimm-verse').length};
 },word);
 assert.equal(equal.text,true,word+' text');if(word==='Zeit')assert.ok(equal.markers>10);console.log('GRIMM preserved',word,JSON.stringify(equal));
 }
 await show('Wirklichkeit');
 if(process.env.SLOVAR_GRIMM_SCREENSHOT){
  for(const theme of ['light','dark']){
   await evaluate(t=>{if(document.documentElement.dataset.theme!==t)document.querySelector('#theme').click();},theme);
   await query("document.querySelector('.body.grimm-native').dataset.grimmTheme==="+JSON.stringify(theme));
   await evaluate(()=>window.scrollTo(0,0));await new Promise(r=>setTimeout(r,200));
   const shot=await send('Page.captureScreenshot',{format:'png'});
   await writeFile(path.join(process.env.SLOVAR_GRIMM_SCREENSHOT,'grimm-'+theme+'.png'),Buffer.from(shot.data,'base64'));
  }
 }
 for(const width of [320,390,768,1450]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
 await query('innerWidth==='+width);assert.equal((await measure()).overflow,false,'overflow '+width);
 }
 await evaluate(()=>{for(const id of ['unifont','unicolor']){const el=document.getElementById(id);el.checked=true;el.dispatchEvent(new Event('change'));}});
 await show('Geist');assert.equal((await measure()).style,'normal');
 console.log('Grimm: native light/dark, seven real entries, exact text preservation, other dictionary, responsive widths and unified settings OK');
}
