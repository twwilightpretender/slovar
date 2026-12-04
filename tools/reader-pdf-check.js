import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';

// A deterministic three-page PDF, including a deliberately empty page.
// No copyrighted test content, no network sources.
function pdfFixture(blank=false){
  const stream=text=>{const body=text?'BT /F1 14 Tf 50 700 Td ('+text+') Tj ET':'';return '<< /Length '+Buffer.byteLength(body)+' >>\nstream\n'+body+'\nendstream';};
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /r >> 1 << /S /D /St 17 >>] >> >>',
    '<< /Type /Pages /Count 3 /Kids [3 0 R 4 0 R 5 0 R] >>',
    ...[6,7,8].map(n=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 9 0 R >> >> /Contents '+n+' 0 R >>'),
    stream(blank?'':'A synthetic philosophical sentence.'),stream(''),stream(blank?'':'Another sentence on page three.'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Title (Synthetic book) /Author (Test author) >>'
  ];
  let pdf='%PDF-1.4\n',offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(pdf);
  pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 10 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(pdf);
}
export async function checkPdf({send,evaluate,query,click,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await click('#reader-open');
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
  try{await query('document.querySelector("#reader-document optgroup")?.label==="Synthetic book" && !document.querySelector("#reader-document").disabled && document.querySelector("#reader-page").textContent.includes("A synthetic philosophical sentence.")');}
  catch(e){console.error(await evaluate(()=>({error:document.querySelector('#reader-error').textContent,status:document.querySelector('#reader-save').textContent})));throw e;}
  const lib=await evaluate(()=>JSON.parse(localStorage.getItem('reader-library-v1')));
  const docs=lib.documents.filter(d=>d.book);
  assert.deepEqual(docs.map(d=>[d.book.page,d.book.pageLabel,d.book.format]),[[1,'i','pdf'],[2,'17','pdf'],[3,'18','pdf']]);
  assert.equal(docs[0].author,'Test author');
  assert.match(docs[0].source,/Страница 1/);
  await click('.reader-book-nav button:last-child');
  await query('document.querySelector("#reader-page").hasAttribute("data-empty-pdf") && !document.querySelector("#reader-document").disabled');
  assert.equal(await evaluate(()=>document.querySelector('#reader-page').textContent),'');
  await click('.reader-book-nav button:last-child');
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
  await importFile(empty);
  await query('!document.querySelector("#reader-error").hidden && document.querySelector("#reader-error").textContent.includes("текстового слоя") && !document.querySelector("#reader-document").disabled');
  assert.equal(await evaluate(()=>document.querySelector('#reader-document').value),docs[2].id);
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  console.log('PDF: offline import, page labels, citations, book-wide search, bookmarks, resume, cross-page notes, offline reload and image-only rejection OK');
}
