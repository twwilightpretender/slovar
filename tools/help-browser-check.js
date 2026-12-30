import assert from 'node:assert/strict';
export async function checkHelp({send,evaluate,query,click}){
 await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await click('#settingsbtn');
 await query('document.querySelector("#settings").open');
 await click('#settings [data-group=help]');
 await query('!!document.querySelector("#helplink").getClientRects().length');
 const info=await evaluate(()=>{
   const link=document.querySelector('#helplink');
   return {url:link.href,target:link.target,summary:link.parentElement.textContent};
 });
 assert.equal(info.target,'_blank');
 assert.match(info.summary,/тезаурусы/);
 const cached=await evaluate(async url=>{
   const cacheNames=(await caches.keys()).filter(n=>n.startsWith('slovar-scoped-shell:'+encodeURIComponent(new URL('./',location.href).href)+':'));
   for(const name of cacheNames){const hit=await (await caches.open(name)).match(url);if(hit&&(await hit.text()).includes('Цитаты и исследовательские заметки'))return true;}
   return false;
 },info.url);
 assert.ok(cached,'Updated help is in the offline shell');
 await send('Network.enable');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await send('Page.navigate',{url:info.url});
 await query('document.querySelector("nav.toc") && document.querySelectorAll("section.chapter").length===16 && !!document.querySelector("#english")');
 const links=await evaluate(()=>[...document.querySelectorAll('a[href^="#"]')].map(a=>({href:a.hash,exists:!!document.getElementById(a.hash.slice(1))})));
 assert.ok(links.every(a=>a.exists));
 for(const [width,height] of [[320,568],[360,640],[390,844],[430,932],[844,390],[1450,950]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1030});
  await query('innerWidth==='+width);
  const sizes=await evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.equal(sizes.scroll,sizes.width,'Help overflows at '+width);
 }
 await click('a[href="#thesauri"]');
 await query('location.hash==="#thesauri"');
 // The hash changes before native smooth scrolling ends. Verify the actual
 // destination, then keep the FAQ stationary during the pointer click.
 await query('Math.abs(document.querySelector("#thesauri").getBoundingClientRect().top-18)<2');
 assert.ok(await evaluate(()=>!!document.querySelector('#study')&&document.querySelector('#reader').textContent.includes('Фон')));
 await evaluate(()=>document.querySelector('#faq summary').scrollIntoView({block:'center',behavior:'instant'}));
 await click('#faq summary');
 await query('document.querySelector("#faq details").open');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
 assert.equal(await evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches),true);
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 console.log('Help: Settings link, 16 chapters, offline cache, anchors, FAQ, dark theme and six viewports OK');
}
