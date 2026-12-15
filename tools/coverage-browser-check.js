import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {zip} from './reader-epub-check.js';
const xhtml=body=>'<html xmlns="http://www.w3.org/1999/xhtml"><body>'+body+'</body></html>';
const fixture=()=>zip([
 ['mimetype','application/epub+zip',true],
 ['META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'],
 ['OPS/book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Coverage fixture</dc:title><dc:creator>Test author</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>'],
 ['OPS/toc.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><a href="a.xhtml">First</a><a href="b.xhtml">Second</a></nav></body></html>'],
 ['OPS/a.xhtml',xhtml('<p>Alpha alpha café walking slouch.</p><script>NO_LEAK</script>')],
 ['OPS/b.xhtml',xhtml('<p>Beta alpha walk unknown.</p>')]
]);
export async function checkCoverage({send,evaluate,query,profile,url,click}){
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("!!window.__dbg&&document.querySelector('#pd-launcher')?.open");
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate(()=>{document.querySelector('#pd-launcher button[aria-label=Компьютер]').click();document.querySelector('#pd-launcher [data-pd-action=search]').click();});
 const a=path.join(profile,'English-A.gls'),b=path.join(profile,'English-B.gls'),epub=path.join(profile,'coverage.epub');
 await writeFile(a,'### Glossary section:\nalpha\nFirst letter\n\ncafe\nCoffee place\n\nwalk\nMove on foot\n\nbeta\nSecond letter\n\nwell‑being\nWelfare\n\nre‐entry\nReentering\n\n'+Array.from({length:10},(_,i)=>'homonym\nDefinition '+(i+1)+'\n\n').join(''));
 await writeFile(b,'### Glossary section:\nalpha\nFirst letter\n\nslouch\nStooped posture\n');
 await writeFile(epub,fixture());
 await query("!document.querySelector('#pd-launcher').open && !!document.querySelector('#drop')");
 await evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:720,y:350,data:{items:[],files:[a,b],dragOperationsMask:1}});
 try{await query('window.__dbg.state.ready&&window.__dbg.state.sources.length===2');}
 catch(error){
  console.log('Coverage fixture',await evaluate(()=>({ready:window.__dbg.state.ready,sources:window.__dbg.state.sources.map(s=>s.id),status:document.querySelector('#status')?.textContent})));
  throw error;
 }
 const packed=gzipSync(JSON.stringify({version:1,tags:['BASE','ING'],sources:['A','U','C'],records:[['walk','V',[['walk',0,0],['walking',1,0]]]]}));
 const hash=createHash('sha256').update(packed).digest('hex');
 await evaluate(async ({hash,bytes})=>{const cache=await caches.open('slovar-en-pack-v1'),base=new URL('en/',document.baseURI);await cache.put(new URL('.active',base),new Response(hash));await cache.put(new URL('.data/'+hash+'/paradigms.gz',base),new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))));},{hash,bytes:packed.toString('base64')});
 const indexCheck=await evaluate(async()=>{const state=window.__dbg.state;const ids=state.sources.map(s=>s.id);const r=await window.__dbg.call({t:'coverage',generation:state.thematicGeneration,sourceIds:ids,words:[{word:'alpha'},{word:'café'},{word:'walking',lemmas:['walk']},{word:'unknown'},{word:'well-being'},{word:'re-entry'}],detail:true});return {ids,matches:[...r.matches],headings:r.headings};});
 const ai=indexCheck.ids.findIndex(x=>x.endsWith('English-A.gls'));assert.equal(indexCheck.matches[ai],3);assert.equal(indexCheck.matches[2+ai],2);assert.equal(indexCheck.matches[4+ai],1);assert.equal(indexCheck.matches[6+ai],0);assert.equal(indexCheck.matches[8+ai],3);assert.equal(indexCheck.matches[10+ai],3);
 assert.equal(indexCheck.headings[8+ai],'well‑being');
 await click('.pd-nav [data-pd-action=coverage]');
 await query("document.querySelector('#coverage-workspace').open");
 const upload=async(selector,filename)=>{const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector});await send('DOM.setFileInputFiles',{nodeId,files:[filename]});};
 await upload('#coverage-file',epub);
 await query("document.querySelector('#coverage-book-title').textContent.includes('Coverage fixture')&&!document.querySelector('#coverage-run').disabled");
 assert.equal(await evaluate(()=>document.querySelector('#coverage-section').options.length),3);
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await click('#coverage-run');
 await query("document.querySelectorAll('.coverage-metrics strong').length===8");
 const values=await evaluate(()=>Array.from(document.querySelectorAll('.coverage-metrics strong')).map(x=>x.textContent));
 assert.deepEqual(values,['9','7','66,7%','57,1%','77,8%','71,4%','88,9%','85,7%']);
 assert.equal(await evaluate(()=>document.querySelectorAll('#coverage-matrix tbody tr').length),7);
 await evaluate(()=>{const original=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download.endsWith('.csv'))window.coverageCsv=fetch(this.href).then(r=>r.text());else original.call(this);};document.querySelector('#coverage-export').click();HTMLAnchorElement.prototype.click=original;});
 const csv=await evaluate(()=>window.coverageCsv);assert.equal(csv.trim().split(/\r?\n/).length,8);assert.ok(csv.includes('"walking",1,')&&csv.includes('0=absent;1=lemma;2=normalized;3=literal'));

 assert.ok(await evaluate(()=>!document.querySelector('#coverage-workspace').textContent.includes('NO_LEAK')));
 await evaluate(()=>{const sel=document.querySelector('#coverage-kind');sel.value='none';sel.dispatchEvent(new Event('change'));});
 assert.deepEqual(await evaluate(()=>Array.from(document.querySelectorAll('#coverage-matrix .coverage-word')).map(b=>b.textContent)),['unknown']);
 await evaluate(()=>{const sel=document.querySelector('#coverage-kind');sel.value='candidate';sel.dispatchEvent(new Event('change'));});
 assert.deepEqual(await evaluate(()=>Array.from(document.querySelectorAll('#coverage-matrix .coverage-word')).map(b=>b.textContent)),['walking']);
 await evaluate(()=>{const sel=document.querySelector('#coverage-kind');sel.value='normalized';sel.dispatchEvent(new Event('change'));});
 assert.deepEqual(await evaluate(()=>Array.from(document.querySelectorAll('#coverage-matrix .coverage-word')).map(b=>b.textContent)),['café']);

 await evaluate(()=>{const sel=document.querySelector('#coverage-kind');sel.value='all';sel.dispatchEvent(new Event('change'));Array.from(document.querySelectorAll('#coverage-matrix .coverage-word')).find(b=>b.textContent==='walking').click();});
 await query("document.querySelector('#coverage-detail .coverage-detail-row')?.textContent.includes('walk')");
 assert.ok(await evaluate(()=>!document.querySelector('#coverage-detail details').open));
 await evaluate(()=>Array.from(document.querySelectorAll('#coverage-detail button')).find(b=>b.textContent==='Карточка').click());
 await query("document.querySelector('#pd-card-editor').open");
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-editor input').value),'walking');
 assert.equal(await evaluate(()=>document.querySelector('#pd-deck-input').value),'Coverage fixture');
 await evaluate(()=>{const editor=document.querySelector('#pd-card-editor');editor.querySelector('textarea').value='Move on foot';Array.from(editor.querySelectorAll('button')).find(b=>b.textContent==='Сохранить').click();});
 await query("!document.querySelector('#pd-card-editor').open");
 const cards=await evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1')));assert.equal(cards[0].heading,'walk');assert.equal(cards[0].front,'walking');
 // Responsive matrix must scroll inside its own container, not the whole dialog.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await query('innerWidth===390');
 assert.ok(await evaluate(()=>{const d=document.querySelector('#coverage-workspace');return d.scrollWidth<=d.clientWidth+3;}));
 if(process.env.SLOVAR_COVERAGE_SHOT){const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.SLOVAR_COVERAGE_SHOT,Buffer.from(data,'base64'));}
 await click('#coverage-close');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 // Import the same EPUB into Bibliotheca, choose current chapter, then whole book.
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=reader]').click());await query("document.querySelector('.workspace').dataset.reader==='reading'");await upload('#reader-file',epub);
 await query("document.querySelector('#reader-document optgroup')?.label==='Coverage fixture'&&!document.querySelector('#reader-document').disabled");
 await click('#reader-coverage');await query("document.querySelector('#coverage-workspace').open&&document.querySelector('#coverage-section').value==='1'&&!document.querySelector('#coverage-run').disabled");
 await click('#coverage-run');await query("document.querySelectorAll('.coverage-metrics strong').length===8");
 assert.equal(await evaluate(()=>document.querySelector('.coverage-metrics strong').textContent),'5');
 await evaluate(()=>{const sel=document.querySelector('#coverage-section');sel.value='';sel.dispatchEvent(new Event('change'));});await click('#coverage-run');await query("document.querySelectorAll('.coverage-metrics strong').length===8");
 assert.equal(await evaluate(()=>document.querySelector('.coverage-metrics strong').textContent),'9');
 await click('#coverage-close');
 await evaluate(()=>document.querySelector('#reader-close').click());
 await click('.pd-nav [data-pd-action=coverage]');await query("document.querySelector('#coverage-workspace').open&&!!document.querySelector('#coverage-matrix')");
 // Hold a real engine request so cancellation is tested while analysis is pending,
 // even on fast machines. Then deliver the late reply and verify it is ignored.
 await evaluate(()=>{const original=Worker.prototype.postMessage;window.coverageHeld=null;window.coverageLate=false;Worker.prototype.postMessage=function(msg,...rest){if(msg.t==='coverage'&&!window.coverageHeld){const worker=this;window.coverageHeld=()=>{Worker.prototype.postMessage=original;worker.addEventListener('message',function done(e){if(e.data.id===msg.id){worker.removeEventListener('message',done);window.coverageLate=true;}});original.call(worker,msg,...rest);};}else original.call(this,msg,...rest);};const sel=document.querySelector('#coverage-section');sel.value='2';sel.dispatchEvent(new Event('change'));});
 await evaluate(()=>{const run=document.querySelector('#coverage-run');if(run.disabled)throw Error('Coverage run disabled');run.click();});
 try{await query('!!window.coverageHeld');}catch(e){console.error(await evaluate(()=>({status:document.querySelector('#coverage-status').textContent,scope:document.querySelector('#coverage-section').value,disabled:document.querySelector('#coverage-run').disabled,metrics:document.querySelectorAll('.coverage-metrics').length})));throw e;}
 await evaluate(()=>document.querySelector('#coverage-workspace').dispatchEvent(new Event('close')));
 assert.ok(await evaluate(()=>!document.querySelector('#coverage-cancel').hidden),'a stale close event must not cancel a reopened dialog');
 await evaluate(()=>document.querySelector('#coverage-cancel').click());
 await evaluate(()=>window.coverageHeld());await query('window.coverageLate');
 assert.equal(await evaluate(()=>document.querySelectorAll('.coverage-metrics').length),0);
 assert.ok(await evaluate(()=>document.querySelector('#coverage-status').textContent.includes('отменена')));
 // Actual package marker swap between two batches: analysis must fail atomically.
 const many=path.join(profile,'many.txt');await writeFile(many,Array.from({length:300},(_,i)=>'word'+i).join(' '));
 const packed2=gzipSync(JSON.stringify({version:1,tags:['BASE','ING'],sources:['A','U','C'],records:[['run','V',[['run',0,0],['running',1,0]]]]}));
 const hash2=createHash('sha256').update(packed2).digest('hex');
 await evaluate(async ({hash2,bytes})=>{const cache=await caches.open('slovar-en-pack-v1'),base=new URL('en/',document.baseURI);await cache.put(new URL('.data/'+hash2+'/paradigms.gz',base),new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))));window.coverageBatches=0;const original=Worker.prototype.postMessage;Worker.prototype.postMessage=function(msg,...rest){if(msg.kind==='coverageLemmas'&&++window.coverageBatches===2){void cache.put(new URL('.active',base),new Response(hash2)).then(()=>original.call(this,msg,...rest));}else original.call(this,msg,...rest);};},{hash2,bytes:packed2.toString('base64')});
 await upload('#coverage-file',many);await query("document.querySelector('#coverage-book-title').textContent.includes('many.txt')");
 await evaluate(()=>{const sel=document.querySelector('#coverage-language');sel.value='en';sel.dispatchEvent(new Event('change'));});
 await click('#coverage-run');await query("document.querySelector('#coverage-status').textContent.includes('Языковой пакет изменился')");
 assert.equal(await evaluate(()=>window.coverageBatches),2);
 assert.equal(await evaluate(()=>document.querySelectorAll('.coverage-metrics').length),0);
 await click('#coverage-run');await query("document.querySelectorAll('.coverage-metrics strong').length===8");
 assert.equal(await evaluate(()=>document.querySelector('.coverage-metrics strong').textContent),'300');
 await click('#coverage-close');
 // Unsegmented TXT with no language metadata must not report false coverage.
 await click('.pd-nav [data-pd-action=coverage]');
 const chinese=path.join(profile,'chinese.txt');await writeFile(chinese,'我正在读一本书。');
 await upload('#coverage-file',chinese);await query("document.querySelector('#coverage-book-title').textContent.includes('chinese.txt')&&!document.querySelector('#coverage-run').disabled");
 await click('#coverage-run');await query("document.querySelector('#coverage-status').textContent.includes('сегментации')");
 assert.equal(await evaluate(()=>document.querySelectorAll('.coverage-metrics').length),0);
 await click('#coverage-close');
 // Ordinary article UI explicitly exposes and opens the ninth and tenth homonyms.
 await evaluate(()=>window.__dbg.show('homonym'));
 await query("!!document.querySelector('#out .body')?.shadowRoot?.querySelector('.article-more')");
 assert.equal(await evaluate(()=>document.querySelector('#out .body').shadowRoot.querySelectorAll('.entry').length),8);
 await evaluate(()=>document.querySelector('#out .body').shadowRoot.querySelector('.article-more').click());
 await query("document.querySelector('#out .body')?.shadowRoot?.querySelectorAll('.entry').length===10");
 assert.ok(await evaluate(()=>document.querySelector('#out .body').shadowRoot.textContent.includes('Definition 10')));
 // An EPUB section split into two stored parts must jump to the second part.
 const long=path.join(profile,'long.epub');await writeFile(long,zip([
 ['mimetype','application/epub+zip',true],
 ['META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'],
 ['OPS/book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Long coverage fixture</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>'],
 ['OPS/a.xhtml',xhtml('<p>'+'alpha '.repeat(11000)+'slouch.</p>')]
 ]));
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=reader]').click());await upload('#reader-file',long);
 await query("document.querySelector('#reader-document optgroup[label=\"Long coverage fixture\"]')?.children.length===2&&!document.querySelector('#reader-document').disabled");
 await click('#reader-coverage');await query("document.querySelector('#coverage-book-title').textContent.includes('Long coverage fixture')&&!document.querySelector('#coverage-run').disabled");
 await click('#coverage-run');await query("document.querySelectorAll('.coverage-metrics strong').length===8");
 await evaluate(()=>Array.from(document.querySelectorAll('#coverage-matrix .coverage-word')).find(b=>b.textContent==='slouch').click());
 await query("!!document.querySelector('#coverage-detail details button')");
 await evaluate(()=>{const d=document.querySelector('#coverage-detail details');d.open=true;d.querySelector('button').click();});
 await query("!document.querySelector('#coverage-workspace').open&&document.querySelector('#reader-document').value===document.querySelector('#reader-document optgroup[label=\"Long coverage fixture\"]').children[1].value");
 await query("document.activeElement?.textContent==='slouch'");
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 console.log('Coverage: actual EPUB, literal/normalized/candidate matrix, exact stats, hidden script, filters, cards, offline package, mobile, Bibliotheca chapter/whole book and cancellation PASS');
}
