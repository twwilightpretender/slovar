import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';

export async function checkCle({send,evaluate,query,profile}){
  const folder=process.env.SLOVAR_CLE_FOLDER;
  assert.ok(folder,'Set SLOVAR_CLE_FOLDER to the local CLE dictionary directory');
  const other=path.join(profile,'ordinary.gls');
  await writeFile(other,'### Glossary section:\nparler\nSynthetic ordinary article\n');
  const data={items:[],files:[folder,other],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
  await query("window.__dbg.state.ready && window.__dbg.state.status.filter(s=>s.s==='ready').length===2");
  const show=async word=>{
    await evaluate(w=>window.__dbg.show(w),word);
    await query("document.querySelector('.body.cle-native')?.shadowRoot?.querySelector('.robert')");
  };
  const measure=()=>evaluate(()=>{
    const host=document.querySelector('.body.cle-native'),root=host.shadowRoot;
    const luminance=c=>{const rgb=c.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
    const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    const examples=[...root.querySelectorAll('.rb-example-text')].map(el=>{
      const c=getComputedStyle(el).color,b=getComputedStyle(el.closest('.rb-example')).backgroundColor;
      return {color:c,bg:b,ratio:contrast(c,b)};
    });
    const definitions=[...root.querySelectorAll('.rb-definition-block .rb-definition')].map(el=>contrast(getComputedStyle(el).color,getComputedStyle(el.closest('.rb-definition-block')).backgroundColor));
    const box=root.querySelector('.robert');
    return {theme:host.dataset.cleTheme,filter:getComputedStyle(host).filter,examples:examples.length,example:examples[0],minExample:Math.min(...examples.map(x=>x.ratio)),minDefinition:Math.min(...definitions),overflow:box.scrollWidth>box.clientWidth+2,ordinary:document.querySelector('.body:not(.cle-native)')?.shadowRoot?.textContent.includes('Synthetic ordinary article')};
  });
  async function setTheme(theme){
    await evaluate(theme=>{if(document.documentElement.dataset.theme!==theme)document.querySelector('#theme').click();},theme);
    await query("document.querySelector('.body.cle-native').dataset.cleTheme==="+JSON.stringify(theme));
  }
  for(const os of ['light','dark']){
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:os}]});
    await show('parler');
    for(const theme of ['light','dark']){
      await setTheme(theme);
      const m=await measure();
      console.log('CLE',os,theme,JSON.stringify(m));
      assert.ok(m.examples>0);assert.ok(m.minExample>=4.5);assert.ok(m.minDefinition>=4.5);assert.equal(m.filter,'none');assert.equal(m.ordinary,true);
      assert.equal(m.overflow,false);
    }
  }
  for(const word of ['faire','prendre','être']){
    await show(word);
    const m=await measure();
    assert.ok(m.examples>0);assert.ok(m.minExample>=4.5);assert.equal(m.filter,'none');
    console.log('CLE additional article',word,m.examples,m.minExample.toFixed(2));
  }
  await show('parler');
  for(const width of [320,390,768,1450]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
    await new Promise(r=>setTimeout(r,150));
    assert.equal((await measure()).overflow,false,'article overflow at '+width);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await evaluate(()=>{for(const id of ['unifont','unicolor']){const el=document.getElementById(id);el.checked=true;el.dispatchEvent(new Event('change'));}});
  await show('parler');
  assert.ok((await measure()).minExample>=4.5);
  console.log('CLE real dictionary: independent app/system themes, contrast, other source, four viewport widths and unified settings OK');
}
