import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';

// A deterministic three-page PDF, including a deliberately empty page.
// No copyrighted test content, no network sources.
export function pdfFixture(blank=false){
  const stream=text=>{const body=text?'1 g 0 0 612 792 re f 0 g q 72 0 0 72 50 560 cm /Photo Do Q BT /F1 14 Tf 50 700 Td ('+text+') Tj ET':'';return '<< /Length '+Buffer.byteLength(body)+' >>\nstream\n'+body+'\nendstream';};
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /r >> 1 << /S /D /St 17 >>] >> >>',
    '<< /Type /Pages /Count 3 /Kids [3 0 R 4 0 R 5 0 R] >>',
    ...[6,7,8].map(n=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Photo 11 0 R >> /Font << /F1 9 0 R >> >> /Contents '+n+' 0 R >>'),
    stream(blank?'':'A synthetic philosophical sentence.'),stream(''),stream(blank?'':'Another sentence on page three.'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Title (Synthetic book) /Author (Test author) >>',
    '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length 3 >>\nstream\nAzB\nendstream'
  ];
  let pdf='%PDF-1.4\n',offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(pdf);
  pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 10 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(pdf);
}
export async function checkPdf({send,evaluate,query,click,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  // Hold just the first shared reader lock. A click during restoration must
  // open the reader after startup, before we can actually choose a PDF.
  await send('Page.enable');
  const {identifier}=await send('Page.addScriptToEvaluateOnNewDocument',{source:`{
    const request=navigator.locks.request.bind(navigator.locks);
    navigator.locks.request=async(...args)=>{
      if(args[0].includes('slovar-reader-session')&&args[1]?.mode==='shared'){
        navigator.locks.request=request;
        await new Promise(resolve=>window.releaseReaderStart=resolve);
      }
      return request(...args);
    };
  }`});
  // A hard reload can bypass the service worker for subsequent lazy imports.
  await send('Page.reload');
  await query('!!window.releaseReaderStart && !!navigator.serviceWorker.controller');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier});
  await click('#reader-open');
  await evaluate(()=>window.releaseReaderStart());
  await query('!document.querySelector("#reader-panel").hidden && !!document.querySelector("#reader-file").onchange');
  const original=path.join(profile,'synthetic.pdf');await writeFile(original,pdfFixture());
  const empty=path.join(profile,'blank.pdf');await writeFile(empty,pdfFixture(true));
  async function importFile(filename){
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#reader-file'});
    await send('DOM.setFileInputFiles',{nodeId,files:[filename]});
  }
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await importFile(original);
  try{await query('document.querySelector("#reader-pdf-text").getClientRects().length && !document.querySelector("#reader-document").disabled');}catch(e){console.error(await evaluate(()=>({error:document.querySelector('#reader-error').textContent,status:document.querySelector('#reader-save').textContent,catalog:localStorage.getItem('reader-library-v1'),journals:Object.keys(localStorage).filter(k=>k.startsWith('reader-book-operation-v1:')),locks:!!navigator.locks})));throw e;}
  await query('document.querySelector("#reader-pdf-original [data-pdf-item]")');
  const pixel=(x=1,y=1)=>evaluate((x,y)=>{
    const canvas=document.querySelector('#reader-pdf-original canvas');
    return [...canvas.getContext('2d').getImageData(x*canvas.width/612,y*canvas.height/792,1,1).data];
  },x,y);
  const originalImage=await pixel(80,190);
  assert.deepEqual(originalImage,[65,122,66,255]);
  await evaluate(()=>{
    const word=document.querySelector('[data-pdf-item]').firstChild;
    getSelection().setBaseAndExtent(word,2,word,11);
  });
  await click('#reader-appearance');
  await click('[data-paper=warm]');
  assert.deepEqual(await pixel(),[245,234,210,255]);
  await click('[data-paper=dark]');
  assert.deepEqual(await pixel(),[34,40,49,255]);
  assert.deepEqual(await pixel(80,190),originalImage);
  assert.equal(await evaluate(()=>getSelection().toString()),'synthetic');
  assert.ok(await evaluate(()=>{
    const c=document.querySelector('#reader-pdf-original canvas');
    const data=c.getContext('2d').getImageData(0,0,c.width,Math.floor(c.height*.16)).data;
    return data.some((v,i)=>i%4===0&&v>170);
  }),'Ink remains visible on dark paper');
  await click('#reader-paper-scans');
  assert.notDeepEqual(await pixel(80,190),originalImage);
  await click('#reader-paper-scans');
  await click('[data-paper=original]');
  assert.deepEqual(await pixel(),[255,255,255,255]);
  await evaluate(()=>{
    const input=document.querySelector('#reader-paper-color');
    input.value='#d0ebdf';input.dispatchEvent(new Event('change'));
  });
  assert.deepEqual(await pixel(),[208,235,223,255]);
  await click('#reader-settings-toggle');
  await click('#reader-pdf-text');
  try{await query('document.querySelector("#reader-document optgroup")?.label==="Synthetic book" && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-page").textContent.includes("A synthetic philosophical sentence.")');}
  catch(e){console.error(await evaluate(()=>({error:document.querySelector('#reader-error').textContent,status:document.querySelector('#reader-save').textContent})));throw e;}
  const lib=await evaluate(()=>JSON.parse(localStorage.getItem('reader-library-v1')));
  const docs=lib.documents.filter(d=>d.book);
  assert.deepEqual(docs.map(d=>[d.book.page,d.book.pageLabel,d.book.format]),[[1,'i','pdf'],[2,'17','pdf'],[3,'18','pdf']]);
  assert.equal(docs[0].author,'Test author');
  assert.match(docs[0].source,/Страница 1/);
  await click('.reader-book-nav > button:last-child');
  await query('document.querySelector("#reader-page").hasAttribute("data-empty-pdf") && !document.querySelector("#reader-document").disabled');
  assert.equal(await evaluate(()=>document.querySelector('#reader-page').textContent),'');
  await click('.reader-book-nav > button:last-child');
  await query('document.querySelector("#reader-page").textContent.includes("Another sentence on page three.") && !document.querySelector("#reader-document").disabled');
  await send('Page.enable');
  await evaluate(()=>{const w=[...document.querySelectorAll('#reader-page .reader-word')].find(x=>x.textContent==='sentence');const r=document.createRange();r.selectNodeContents(w);getSelection().removeAllRanges();getSelection().addRange(r);});
  await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
  await evaluate(()=>setTimeout(()=>document.querySelector('.reader-research button:nth-child(2)').click(),0));
  for(let i=0;i<20;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Page citation'});break;}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,50));}}
  await query('document.querySelector("#reader-notes").textContent.includes("Page citation")');
  const note=await evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open('slovar-reader-research-v1',1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;const r=db.transaction('notes').objectStore('notes').getAll();r.onsuccess=()=>{db.close();resolve(r.result[0]);};};}));
  assert.match(note.source,/Страница 3/);assert.match(note.source,/метка PDF: 18/);
  assert.equal(note.page,3);assert.equal(note.pageLabel,'18');
  // Search across PDF pages, select the exact source passage and retain book-wide notes.
  await click('#reader-book-tools');
  await click('#reader-book-dialog .reader-book-tabs button:nth-child(2)');
  await evaluate(()=>{const input=document.querySelector('#reader-book-dialog input');input.value='SYNTHETIC philosophical';input.form.requestSubmit();});
  await query('document.querySelector("#reader-book-dialog [role=status]").textContent==="Найдено совпадений: 1"');
  await click('#reader-book-dialog .reader-book-result');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[0].id)+' && !document.querySelector("#reader-document").disabled');
  assert.equal(await evaluate(()=>getSelection().toString()),'synthetic philosophical');
  await query('document.querySelector("#reader-notes").textContent.includes("Page citation")');
  // Save a bookmark and use the cross-section note jump.
  await click('#reader-book-tools');
  await click('#reader-book-dialog .reader-book-tabs button:nth-child(3)');
  await evaluate(()=>setTimeout(()=>document.querySelector('#reader-book-dialog-body button')?.click()||document.querySelector('.reader-book-dialog-body > button').click(),0));
  for(let i=0;i<20;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Opening page'});break;}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,50));}}
  await query('document.querySelector("#reader-book-dialog").textContent.includes("Opening page")');
  // A stale delete control must not drop an unreadable bookmark written
  // since the dialog opened. Preserve the exact bytes for recovery.
  const key='reader-bookmarks-v1:'+docs[0].book.id;
  const valid=await evaluate(k=>localStorage.getItem(k),key);
  const damaged=JSON.stringify([...JSON.parse(valid),{version:2}]);
  await evaluate((k,v)=>{localStorage.setItem(k,v);document.querySelector('.reader-book-mark>button:last-child').click();},key,damaged);
  assert.equal(await evaluate(k=>localStorage.getItem(k),key),damaged);
  await click('#reader-book-dialog .reader-book-tabs button:nth-child(3)');
  assert.ok(await evaluate(()=>!document.querySelector('.reader-book-dialog-body button')&&!!document.querySelector('.reader-book-dialog-body [role=status]')));
  await evaluate((k,v)=>localStorage.setItem(k,v),key,valid);
  await click('#reader-book-dialog header button');
  await query('!document.querySelector("#reader-notes").hidden');
  await click('#reader-notes article .chip');
  await query('document.querySelector("#reader-page").textContent.includes("Another sentence on page three.") && !document.querySelector("#reader-document").disabled');
  await click('#reader-book-tools');
  await click('#reader-book-dialog .reader-book-tabs button:nth-child(3)');
  await click('#reader-book-dialog .reader-book-result');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[0].id)+' && !document.querySelector("#reader-document").disabled');
  // Continue the book from TXT mode using the stored last section.
  await evaluate(()=>{const d=document.querySelector('#reader-document');d.value='legacy';d.dispatchEvent(new Event('change'));});
  await query('document.querySelector("#reader-document").value==="legacy"');
  await click('#reader-all-books');
  try{await click('#reader-book-dialog .reader-book-result');}catch(e){console.error(await evaluate(()=>({open:document.querySelector('#reader-book-dialog').open,html:document.querySelector('#reader-book-dialog').textContent,reader:document.querySelector('.workspace').dataset.reader,active:document.querySelector('#reader-document').value,btn:document.querySelector('#reader-all-books').outerHTML})));throw e;}
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[0].id)+' && !document.querySelector("#reader-document").disabled');
  await click('#reader-book-tools');
  await click('#reader-book-dialog .reader-book-result:last-child');
  await query('document.querySelector("#reader-page").textContent.includes("Another sentence on page three.") && !document.querySelector("#reader-document").disabled');
  await send('Page.reload');
  await query('document.querySelector("#reader-page").textContent.includes("Another sentence on page three.")');
  // Simulate a book imported before PDF originals were stored.
  await evaluate(bookId=>new Promise((resolve,reject)=>{const r=indexedDB.open('slovar-reader-books-v1',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('sections','readwrite');tx.objectStore('sections').delete('pdf:'+bookId);tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>reject(tx.error);};}),docs[2].book.id);
  await click('#reader-pdf-mode');
  await query('document.querySelector("#reader-pdf-attach")');
  await click('#reader-pdf-attach');
  const root2=(await send('DOM.getDocument')).root;
  const attached=(await send('DOM.querySelector',{nodeId:root2.nodeId,selector:'.reader-pdf-zoom input[type=file]'})).nodeId;
  await send('DOM.setFileInputFiles',{nodeId:attached,files:[original]});
  for(let i=0;i<60;i++){try{await send('Page.handleJavaScriptDialog',{accept:true});break;}catch(e){if(i===59)throw e;await new Promise(r=>setTimeout(r,80));}}
  await query('!document.querySelector("#reader-document").disabled && document.querySelector("#reader-document").value==='+JSON.stringify(docs[2].id));
  try{await query('document.querySelector("#reader-pdf-original [data-pdf-item]") && document.querySelector("#reader-pdf-original .reader-pdf-status").hidden');}
  catch(e){console.error(await evaluate(()=>({status:document.querySelector('#reader-pdf-original').textContent,error:document.querySelector('#reader-error').textContent,html:document.querySelector('#reader-pdf-original').innerHTML.slice(0,2000)})));throw e;}
  assert.ok(await evaluate(()=>{const c=document.querySelector('#reader-pdf-original canvas'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let dark=0;for(let i=0;i<a.length;i+=4)if(a[i]<128&&a[i+3])dark++;return dark>20;}),'Rendered original contains dark glyphs');
  await new Promise(r=>setTimeout(r,700));
  const point=await evaluate(()=>{
    const spans=[...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')],el=spans.find(s=>s.textContent.includes('sentence'));
    const t=el.firstChild,start=t.textContent.indexOf('sentence'),r=document.createRange();r.setStart(t,start+2);r.setEnd(t,start+3);const b=r.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};
  });
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  try{await query('!document.querySelector("#reader-lookup").hidden && document.querySelector("#reader-lookup").textContent.includes("sentence")');}catch(e){console.error(await evaluate(({x,y})=>{const el=document.elementFromPoint(x,y),c=document.caretPositionFromPoint?.(x,y);return {x,y,target:el?.outerHTML,caret:c&&[c.offsetNode.textContent,c.offset],q:document.querySelector('#q')?.value,lookup:document.querySelector('#reader-lookup')?.textContent,selection:getSelection()?.toString(),pdf:document.querySelector('#reader-pdf-original').textContent};},point));throw e;}
  await evaluate(()=>{const el=[...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')].find(s=>s.textContent.includes('Another sentence'));const t=el.firstChild,r=document.createRange();r.setStart(t,0);r.setEnd(t,'Another sentence'.length);getSelection().removeAllRanges();getSelection().addRange(r);});
  await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
  await evaluate(()=>setTimeout(()=>document.querySelector('.reader-research button:nth-child(2)').click(),0));
  for(let i=0;i<20;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Original citation'});break;}catch(e){if(i===19)throw e;await new Promise(r=>setTimeout(r,50));}}
  await query('document.querySelector("#reader-notes").textContent.includes("Original citation")');
  const originalNote=await evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open('slovar-reader-research-v1',1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;const r=db.transaction('notes').objectStore('notes').getAll();r.onsuccess=()=>{db.close();resolve(r.result.find(x=>x.comment==='Original citation'));};};}));
  assert.deepEqual([originalNote.quote,originalNote.page,originalNote.start],['Another sentence',3,0]);
  await click('#reader-pdf-plus');
  await click('#reader-settings-toggle');
  await query('document.querySelector("#reader-pdf-fit").textContent==="125%" && document.querySelector("#reader-pdf-original [data-pdf-item]")');
  await click('#reader-pdf-text');
  await query('!document.querySelector("#reader-page").hidden && document.querySelector("#reader-pdf-original").hidden');
  await click('#reader-pdf-mode');
  await query('document.querySelector("#reader-pdf-original [data-pdf-item]")');
  // Regression: a second render must never reveal the extracted text above the canvas.
  await evaluate(()=>{window.__pdfOverlap=false;const p=document.querySelector('#reader-page'),h=document.querySelector('#reader-pdf-original');new MutationObserver(()=>{if(!p.hidden&&!h.hidden)window.__pdfOverlap=true;}).observe(p,{attributes:true,attributeFilter:['hidden']});});
  await click('.reader-book-nav > button:first-child');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[1].id)+' && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-pdf-original .reader-pdf-status")?.textContent.includes("нет текстового слоя")');
  assert.equal(await evaluate(()=>document.querySelector('#reader-page').hidden),true);
  await click('.reader-book-nav > button:first-child');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[0].id)+' && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-pdf-original .reader-pdf-status")?.hidden');
  assert.equal(await evaluate(()=>document.querySelector('#reader-page').hidden),true);
  await click('.reader-book-nav > button:last-child');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[1].id)+' && !document.querySelector("#reader-document").disabled');
  await click('.reader-book-nav > button:last-child');
  await query('document.querySelector("#reader-document").value==='+JSON.stringify(docs[2].id)+' && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-pdf-original [data-pdf-item]")');
  assert.equal(await evaluate(()=>!window.__pdfOverlap&&document.querySelector('#reader-page').hidden&&!document.querySelector('#reader-pdf-original').hidden),true);
  assert.equal(await evaluate(()=>document.querySelector('#reader-settings').getClientRects().length),0);
  assert.equal(await evaluate(()=>document.querySelector('.reader-research').textContent.includes('Markdown')),false);
  await send('Page.reload');
  await query('!document.querySelector("#reader-pdf-original").hidden && document.querySelector("#reader-pdf-original [data-pdf-item]")');
  assert.deepEqual(await pixel(),[208,235,223,255],'custom paper survives page changes and reload');
  assert.deepEqual(await pixel(80,190),originalImage);
  await send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
  await query('innerWidth===320 && document.querySelector("#reader-panel").hasAttribute("data-reader-mobile")');
  assert.ok(await evaluate(()=>document.querySelector('#reader-panel').scrollWidth<=document.querySelector('#reader-panel').clientWidth+1&&document.querySelector('#reader-pdf-original').clientHeight>220));
  await new Promise(r=>setTimeout(r,500));
  await click('#reader-pdf-fit');
  await click('#reader-settings-toggle');
  await query('document.querySelector("#reader-pdf-fit").textContent==="100%" && document.querySelector("#reader-pdf-original [data-pdf-item]")');
  await new Promise(r=>setTimeout(r,400));
  const touch=await evaluate(()=>{
    const el=[...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')].find(x=>x.textContent.includes('sentence'));
    const t=el.firstChild,r=document.createRange(),start=t.textContent.indexOf('sentence');r.setStart(t,start+2);r.setEnd(t,start+3);
    const b=r.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};
  });
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await query('document.querySelector(".workspace").dataset.reader==="dictionary" && document.querySelector("#reader-lookup").textContent.includes("sentence")');
  await click('#reader-open');
  await query('document.querySelector(".workspace").dataset.reader==="reading" && !document.querySelector("#reader-pdf-original").hidden');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await importFile(empty);
  await query('document.querySelector("#reader-pdf-original canvas") && document.querySelector("#reader-pdf-original .reader-pdf-status").textContent.includes("нет текстового слоя") && !document.querySelector("#reader-document").disabled');
  assert.notEqual(await evaluate(()=>document.querySelector('#reader-document').value),docs[2].id);
  assert.deepEqual(await pixel(),[255,255,255,255],'new PDF uses original paper');
  assert.equal(await evaluate(()=>document.querySelector('.reader-research button:nth-child(2)').disabled),true);
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  console.log('PDF: offline import, page labels, citations, book-wide search, bookmarks, resume, cross-page notes, offline reload and original canvas, real word click, page citation, zoom, mobile, offline reload and image-only mode OK');
}
