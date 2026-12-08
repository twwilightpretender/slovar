import assert from 'node:assert/strict';
export async function checkReyLegends({send,evaluate,query}){
 const data={items:[],files:[process.env.REY,process.env.LATIN],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query("window.__dbg.state.ready&&window.__dbg.state.status.filter(s=>s.s==='ready').length===2");
 const show=async h=>{await evaluate(h=>window.__dbg.show(h),h);await query("document.querySelector('.result h1')?.textContent==="+JSON.stringify(h)+"&&!!document.querySelector('.card .body')?.shadowRoot?.querySelector('.art')");};
 await show('réel');
 await evaluate(()=>[...document.querySelectorAll('.card .body')].find(x=>x.shadowRoot.querySelector('[data-lex-key="rey-home"]')).shadowRoot.querySelector('[data-lex-key="rey-home"]').click());
 await query("document.querySelector('.lex-dialog h2')?.textContent==='Histoire des mots'");
 assert.ok(await evaluate(()=>[...document.querySelectorAll('.lex-dialog button')].some(b=>b.textContent==='Chronologie')));
 await evaluate(()=>[...document.querySelectorAll('.lex-dialog button')].find(b=>b.textContent==='Chronologie').click());
 await query("document.querySelector('.lex-dialog h2')?.textContent==='Chronologie'");
 const status=await evaluate(()=>document.querySelector('.lex-dialog [role=status]').textContent);
 console.log('REY chronology',status);assert.ok(status.includes('4248'));
 await evaluate(()=>{const q=document.querySelector('.lex-dialog input');q.value='Serments de Strasbourg';q.dispatchEvent(new Event('input'));});
 assert.ok(await evaluate(()=>document.querySelector('.lex-text-results').textContent.includes('842')));
 await evaluate(()=>document.querySelector('.lex-dialog button').click());
 await evaluate(()=>[...document.querySelectorAll('.card .body')].find(x=>x.shadowRoot.querySelector('[data-lex-key="family:réel"]')).shadowRoot.querySelector('[data-lex-key="family:réel"]').click());
 await query("document.querySelector('.lex-dialog h2')?.textContent==='Famille · réel'");
 assert.ok(await evaluate(()=>[...document.querySelectorAll('.lex-results button')].some(b=>b.textContent==='réalité')));
 await evaluate(()=>document.querySelector('.lex-dialog button').click());
 await show('sum');
 await evaluate(()=>[...document.querySelectorAll('.card .body')].find(x=>x.shadowRoot.querySelector('[data-lex-key="legend:"]')).shadowRoot.querySelector('[data-lex-key="legend:"]').click());
 await query("document.querySelector('.lex-dialog h2')?.textContent==='Сокращения'");
 await evaluate(()=>{const q=document.querySelector('.lex-dialog input');q.value='abl.';q.dispatchEvent(new Event('input'));});
 assert.ok(await evaluate(()=>document.querySelector('.lex-text-results').textContent.includes('ablativus')));
 console.log('REY family and DSL legend OK');
}