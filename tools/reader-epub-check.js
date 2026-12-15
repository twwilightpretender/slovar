import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {deflateRawSync} from 'node:zlib';
import path from 'node:path';

function crc32(data){let crc=-1;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0;}
export function zip(entries){
  let offset=0;const local=[],central=[];
  for(const [name,text,stored] of entries){
    const filename=Buffer.from(name),raw=Buffer.from(text),packed=stored?raw:deflateRawSync(raw),crc=crc32(raw),method=stored?0:8;
    const h=Buffer.alloc(30),c=Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(method,8);
    h.writeUInt32LE(crc,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(filename.length,26);
    c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(method,10);
    c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);
    local.push(h,filename,packed);central.push(c,filename);offset+=h.length+filename.length+packed.length;
  }
  const cd=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cd,end]);
}
const chapter=(title,body)=>'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>'+title+'</title></head><body>'+body+'</body></html>';
export const fixture=()=>zip([
  ['mimetype','application/epub+zip',true],
  ['META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'],
  ['OPS/book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Essai fictif</dc:title><dc:creator>Auteur témoin</dc:creator><dc:language>fr</dc:language></metadata><manifest><item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="two" href="Text/Deux.xhtml" media-type="application/xhtml+xml"/><item id="one" href="Text/Un.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>'],
  ['OPS/toc.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="Text/Un.xhtml#start">Préface</a></li><li><a href="Text/Deux.xhtml">Chapitre II</a></li></ol></nav></body></html>'],
  ['OPS/Text/Un.xhtml',chapter('Un','<h1 id="start">Texte initial</h1><p>Une pensée <em>libre</em>.</p><script>NEVER_RENDER</script><img src="https://invalid.example/never.png" alt="Illustration"/><p>Une autre phrase.</p>')],
  ['OPS/Text/Deux.xhtml',chapter('Deux','<h1>Suite</h1><p>'+('Un mot de plus. '.repeat(380000))+'</p>')]
]);

export async function checkEpub({send,evaluate,query,click,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await click('#reader-open');
  await query('!document.querySelector("#reader-panel").hidden && !!document.querySelector("#reader-file").onchange');
  await evaluate(()=>{const e=document.querySelector('#reader-text');e.value='Ancien texte conservé.';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await query('localStorage.getItem("reader-text-v1")==="Ancien texte conservé."');
  const epub=path.join(profile,'essai.epub'),epubBytes=fixture();await writeFile(epub,epubBytes);
  async function importFile(filename){
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#reader-file'});
    await send('DOM.setFileInputFiles',{nodeId,files:[filename]});
  }
  await importFile(epub);
  await query('document.querySelector("#reader-document optgroup")?.label==="Essai fictif" && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-page").textContent.includes("Une pensée libre.")');
  const info=await evaluate(()=>{
    const lib=JSON.parse(localStorage.getItem('reader-library-v1')),parts=lib.documents.filter(d=>d.book);
    return {active:lib.active,parts:parts.length,first:parts[0],storedInLocalStorage:parts.some(d=>localStorage.getItem('reader-text-v1:'+d.id)!==null),
      text:document.querySelector('#reader-page').textContent,edit:document.querySelector('#reader-edit').disabled};
  });
  assert.equal(info.first.author,'Auteur témoin');assert.equal(info.first.book.chapter,'Préface');
  assert.equal(info.first.book.path,'OPS/Text/Un.xhtml');assert.ok(info.parts>90);
  assert.equal(info.storedInLocalStorage,false);assert.equal(info.edit,true);
  assert.ok(!info.text.includes('NEVER_RENDER'));assert.ok(info.text.includes('Illustration'));
  assert.equal(await evaluate(()=>localStorage.getItem('reader-text-v1')),'Ancien texte conservé.');
  await click('#reader-expand');
  await query('document.querySelector("#reader-panel").clientWidth>=innerWidth-2');
  await click('#reader-expand');
  await query('document.querySelector("#reader-panel").clientWidth<innerWidth*.7');
  await click('#reader-appearance');
  await click('[data-paper=dark]');
  await evaluate(()=>{
    const font=document.querySelector('#reader-font'),line=document.querySelector('#reader-line');
    font.value='sans';font.dispatchEvent(new Event('change'));
    line.value='1.85';line.dispatchEvent(new Event('input'));
  });
  await click('#reader-settings-toggle');
  const appearance=()=>evaluate(()=>{
    const style=getComputedStyle(document.querySelector('#reader-page'));
    return [style.backgroundColor,style.fontFamily,Math.round(100*parseFloat(style.lineHeight)/parseFloat(style.fontSize))/100];
  });
  const expected=['rgb(34, 40, 49)','system-ui, sans-serif',1.85];
  assert.deepEqual(await appearance(),expected);
  await send('Page.enable');
  await evaluate(()=>{
    const w=[...document.querySelectorAll('#reader-page .reader-word')].find(x=>x.textContent==='pensée');
    const range=document.createRange();range.selectNodeContents(w);const s=getSelection();s.removeAllRanges();s.addRange(range);
  });
  await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
  await evaluate(()=>setTimeout(()=>document.querySelector('.reader-research button:nth-child(2)').click(),0));
  for(let i=0;i<20;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Note EPUB'});break;}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,50));}}
  await query('document.querySelector("#reader-notes").textContent.includes("Note EPUB")');
  await click('.reader-book-nav > button:last-child');
  await query('document.querySelector("#reader-page").textContent.startsWith("Suite") && !document.querySelector("#reader-document").disabled');
  assert.deepEqual(await appearance(),expected);
  const nextId=await evaluate(()=>document.querySelector('#reader-document').value);
  await click('#reader-close');
  await query('Array.from(document.querySelectorAll(".home-book")).some(b=>b.dataset.homeDoc==='+JSON.stringify(nextId)+')');
  // Open the legacy text and then return to the last section of the EPUB.
  await evaluate(()=>Array.from(document.querySelectorAll('.home-book')).find(b=>b.dataset.homeDoc==='legacy').click());
  await query('document.querySelector("#reader-document").value==="legacy"');
  assert.notDeepEqual(await appearance(),expected);
  await click('#reader-close');
  await evaluate(id=>Array.from(document.querySelectorAll('.home-book')).find(b=>b.dataset.homeDoc===id).click(),nextId);
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(nextId)+' && document.querySelector("#reader-page").textContent.startsWith("Suite") && !document.querySelector("#reader-document").disabled');
  const len=await evaluate(()=>document.querySelector('#reader-page').textContent.length);
  assert.ok(len<=60000&&len>50000);
  await click('.reader-book-nav > button:first-child');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(info.active)+' && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-notes").textContent.includes("Note EPUB")');
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Page.reload');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(info.active)+' && document.querySelector("#reader-page").textContent.includes("Une pensée libre.")');
  assert.deepEqual(await appearance(),expected);
  await send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
  await query('innerWidth===320 && document.querySelector("#reader-panel").hasAttribute("data-reader-mobile")');
  assert.ok(await evaluate(()=>document.querySelector('#reader-panel').scrollWidth<=document.querySelector('#reader-panel').clientWidth+1&&document.querySelector('#reader-page').clientHeight>250));
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  const bad=path.join(profile,'bad.epub');await writeFile(bad,Buffer.from('bad zip'));
  await importFile(bad);
  await query('!document.querySelector("#reader-error").hidden && !document.querySelector("#reader-document").disabled');
  assert.equal(await evaluate(()=>document.querySelector('#reader-document').value),info.active);
  const cancelled=path.join(profile,'cancelled.epub');await writeFile(cancelled,epubBytes);
  await evaluate(()=>{
    const slice=Blob.prototype.slice;
    window.fixtureEpubReads=0;
    Blob.prototype.slice=function(...args){
      const part=slice.apply(this,args);
      if(this.name==='cancelled.epub'&&++window.fixtureEpubReads===1){
        const buffer=part.arrayBuffer.bind(part);
        part.arrayBuffer=async()=>{
          await new Promise(resolve=>{window.releaseFixtureEpub=resolve;});
          return buffer();
        };
      }
      return part;
    };
    window.restoreFixtureEpub=()=>{Blob.prototype.slice=slice;};
  });
  try{
    await importFile(cancelled);
    await query('typeof window.releaseFixtureEpub==="function" && document.querySelector("#reader-document").disabled');
    await click('#reader-close');
    await evaluate(()=>window.releaseFixtureEpub());
    await click('#reader-open');
    await query('!document.querySelector("#reader-document").disabled');
    assert.equal(await evaluate(()=>window.fixtureEpubReads),1,'closing the reader stops EPUB archive work');
    assert.equal(await evaluate(()=>document.querySelector('#reader-document').value),info.active);
  }finally{await evaluate(()=>{window.releaseFixtureEpub?.();window.restoreFixtureEpub();});}
  console.log('EPUB: spine/TOC/author, bounded chapters, >6 MB in IndexedDB, legacy TXT, annotations, offline reload, phone layout, invalid import and cancellation OK');
}
