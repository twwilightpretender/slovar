import assert from 'node:assert/strict';

// Only the disposable browser profile of fr-browser-check is touched.
export async function checkStudyFlow({send,evaluate,query,url}){
 const click=selector=>evaluate(s=>{
  const node=document.querySelector(s);
  if(!node||!node.getClientRects().length||node.disabled)throw Error('Missing button '+s);
  node.click();
 },selector);
 const count=()=>evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1')||'[]').length);
 const pieces=()=>evaluate(()=>[...document.querySelectorAll('#pd-collection .pd-desk [data-piece]')]
  .filter(e=>e.getClientRects().length).map(e=>e.dataset.piece).sort());
 const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<820});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
 await viewport(390,844);
 await send('Page.navigate',{url:url+'?platinum=1'});
 async function begin(){
  await query("!!document.querySelector('#pd-launcher[open] .pd-choice')");
  await click('#pd-launcher button[aria-label=Телефон]');
  await click('#pd-launcher [data-pd-action=cards]');
 }
 await begin();
 await click('[data-starter="01"]');
 const swipe=async direction=>{
  const {x,y,width}=await evaluate(()=>{
   const rect=document.querySelector('.pd-flash-face').getBoundingClientRect();
   return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,width:rect.width};
  });
  for(let i=0;i<5;i++)await send('Input.dispatchTouchEvent',{
   type:i?'touchMove':'touchStart',touchPoints:[{x:x+direction*i*width*.09,y}],
  });
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await click('.pd-flash-face');
 await swipe(-1);
 await query("!!document.querySelector('.pd-undo')");
 assert.equal(await evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1'))[0].stats.last),'again');
 await click('.pd-undo');assert.equal(await count(),0);
 await swipe(1);
 await query("!!document.querySelector('.pd-undo')");
 assert.equal(await evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1'))[0].stats.last),'good');
 const grade=async()=>{
  await click('.pd-flash-face');
  await click('[data-rating=good]');
 };
 await grade();assert.equal(await count(),2);
 await send('Page.reload');await begin();
 assert.match(await evaluate(()=>document.querySelector('.pd-resume').textContent),/2 \/ 5/);
 await click('.pd-resume');
 await viewport(844,390);
 await click('.pd-flash-face');
 await query("innerWidth===844 && !!document.querySelector('[data-rating=good]')");
 assert.ok(await evaluate(()=>document.querySelector('[data-rating=good]').getBoundingClientRect().bottom<=innerHeight),'landscape controls');
 await click('[data-rating=good]');await grade();await grade();
 await viewport(320,640);
 await click('.pd-finished .pd-progress-button');
 await query("document.querySelectorAll('.pd-volume.earned').length===2");
 assert.deepEqual(await pieces(),['quill','tea']);
 assert.ok(await evaluate(()=>{const d=document.querySelector('#pd-collection');return d.scrollWidth<=d.clientWidth+1;}));
 await click('#pd-collection header button');
 await click('.pd-card-top button:first-child');
 await click('[data-side=reverse]');
 await click('.pd-start');
 assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),'вопрос');
 await click('.pd-article-practice');await click('.pd-typing');
 await evaluate(()=>{
  const input=document.querySelector('.pd-response input');
  input.value='une';input.dispatchEvent(new Event('input'));
 });
 await click('.pd-response button');
 assert.equal(await evaluate(()=>document.querySelector('.pd-check').dataset.result),'correct');
 await click('[data-rating=good]');
 for(let i=0;i<4;i++)await grade();
 await click('.pd-finished .pd-progress-button');
 await query("document.querySelectorAll('.pd-volume.earned').length===3");
 assert.deepEqual(await pieces(),['hourglass','quill','tea']);
 await click('.pd-shelf-scenes button:nth-child(2)');
 assert.equal(await evaluate(()=>document.querySelector('#pd-collection').dataset.scene),'1');
 const traces=await evaluate(()=>JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1')));
 assert.equal(traces.length,5);
 assert.ok(traces.every(row=>row[3].every(state=>state&&state[2]===1)));
 console.log('Touch swipes, undo, 2/5 resume, landscape controls, independent reverse recall, article typing and earned shelf themes OK');
}
