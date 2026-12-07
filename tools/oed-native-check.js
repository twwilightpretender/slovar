import assert from 'node:assert/strict';
import path from 'node:path';import {writeFile} from 'node:fs/promises';
export async function checkOed({send,evaluate,query,profile}){
 const other=path.join(profile,'ordinary.gls');await writeFile(other,'### Glossary section:\nrun\nSynthetic ordinary article\n');
 const data={items:[],files:[process.env.SLOVAR_OED_FOLDER,other],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query("window.__dbg.state.ready&&window.__dbg.state.status.filter(s=>s.s==='ready').length===2");
 const show=async word=>{await evaluate(w=>window.__dbg.show(w),word);await query("!!document.querySelector('.body.oed-native')?.shadowRoot?.querySelector('.hwLabel')");};
 const measure=()=>evaluate(()=>{
 const host=document.querySelector('.body.oed-native'),root=host.shadowRoot,art=root.querySelector('.art'),head=art.querySelector('.hwLabel'),q=art.querySelector('.quotation'),date=q?.querySelector('b');
 const lum=c=>{const x=c.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*x[0]+.7152*x[1]+.0722*x[2];};
 let bg=host;while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
 const paper=getComputedStyle(bg||document.body).backgroundColor,contrast=c=>{const a=lum(c),b=lum(paper);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
 return {theme:host.dataset.oedTheme,filter:getComputedStyle(host).filter,border:getComputedStyle(art).borderTopWidth,background:getComputedStyle(art).backgroundColor,headContrast:contrast(getComputedStyle(head).color),quoteContrast:q?contrast(getComputedStyle(q).color):null,dateContrast:date?contrast(getComputedStyle(date).color):null,quoteDisplay:q?getComputedStyle(q).display:null,quotes:art.querySelectorAll('.quotation').length,overflow:art.scrollWidth>art.clientWidth+2,ordinary:document.querySelector('.body:not(.oed-native)')?.shadowRoot?.textContent.includes('Synthetic ordinary article'),externalStyles:[...root.querySelectorAll('style')].some(s=>s.textContent.includes('fonts.gstatic.com')||s.textContent.includes('lig99.png'))};
 });
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await show('run');
 for(const theme of ['light','dark']){
 await evaluate(t=>{if(document.documentElement.dataset.theme!==t)document.querySelector('#theme').click();},theme);
 await query("document.querySelector('.body.oed-native').dataset.oedTheme==="+JSON.stringify(theme));
 const m=await measure();console.log('OED run',theme,JSON.stringify(m));
 if(process.env.SLOVAR_OED_SCREENSHOT){await evaluate(()=>document.querySelector('.body.oed-native').closest('.card').scrollIntoView({block:'start'}));const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(process.env.SLOVAR_OED_SCREENSHOT,'oed-'+theme+'.png'),Buffer.from(shot.data,'base64'));}
 assert.equal(m.filter,'none');assert.equal(m.border,'0px');assert.equal(m.background,'rgba(0, 0, 0, 0)');assert.ok(m.headContrast>=4.5);assert.ok(m.quoteContrast>=4.5);assert.ok(m.dateContrast>=4.5);assert.equal(m.quoteDisplay,'block');assert.ok(m.quotes>0);assert.equal(m.ordinary,true);assert.equal(m.externalStyles,false);
 }
 for(const word of ['run','actuality','being','philosophy','set','a','abandon']){
 await show(word);
 const equal=await evaluate(async w=>{const host=document.querySelector('.body.oed-native'),i=Number(host.dataset.dict),enabled=window.__dbg.state.sources.map((_,j)=>i===j),r=await window.__dbg.call({t:'article',h:w,enabled,exact:true});
 const norm=s=>s.replace(/\s+/gu,' ').trim(),raw=r.parts[0].entries.map(x=>new DOMParser().parseFromString(x.html,'text/html').body.textContent).join(''),render=host.shadowRoot.querySelector('.art').textContent;
 return {text:norm(raw)===norm(render),quotes:r.parts[0].entries.reduce((n,x)=>n+new DOMParser().parseFromString(x.html,'text/html').querySelectorAll('.quotation').length,0),renderQuotes:host.shadowRoot.querySelectorAll('.quotation').length};
 },word);
 assert.equal(equal.text,true,word+' text');assert.equal(equal.quotes,equal.renderQuotes);console.log('OED preserved',word,equal.quotes);
 }
 await show('run');for(const width of [320,390,768,1450]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
 await query('innerWidth==='+width);assert.equal((await measure()).overflow,false,'overflow '+width);
 }
 await evaluate(()=>{for(const id of ['unifont','unicolor']){const el=document.getElementById(id);el.checked=true;el.dispatchEvent(new Event('change'));}});
 await show('run');assert.ok((await measure()).quoteContrast>=4.5);
 console.log('OED: native light/dark, seven real entries, exact text and citation counts, other dictionary, responsive widths and unified settings OK');
}
