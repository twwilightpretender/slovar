import assert from 'node:assert/strict';
export async function smartRealCheck({send,evaluate,query,click}){
 const root=process.env.SLOVAR_SMART_ROOT;
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 const data={items:[],files:[root],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query('window.__dbg.state.ready&&window.__dbg.state.sources.length>=90');
 await click('main [data-workspace-action=library]');
 await query('document.querySelector("#library-dialog").open');
 const before=await evaluate(()=>Object.fromEntries(['layout','dnames','library-meta-v1','off','fav','library-collections-v1'].map(k=>[k,localStorage.getItem(k)])));
 await click('.library-smart-open');
 const preview=await evaluate(()=>{const panel=document.querySelector('.library-smart'),rows=[...panel.querySelectorAll('.library-smart-row')];return {rows:rows.length,protected:rows.filter(r=>r.querySelector('input').disabled&&r.textContent.includes('защищено')).length,review:rows.filter(r=>r.textContent.includes('Проверьте')).map(r=>r.textContent),dup:panel.querySelector('details summary').textContent,info:panel.querySelector('[role=status]').textContent};});
 console.log('REAL PREVIEW',JSON.stringify(preview));assert.equal(preview.rows,90);assert.equal(preview.protected,90);
 await evaluate(()=>document.querySelector('.library-smart button.btn').click());
 await query('document.querySelector(".library-smart [role=status]").textContent.includes("Каталог применён")');
 const after=await evaluate(()=>{const c=JSON.parse(localStorage.getItem('smart-librarian-v1')).current;return {groups:c.groups.map(g=>({id:g.id,n:g.members.length})),academic:c.academic,unique:new Set(c.groups.flatMap(g=>g.members)).size,names:Object.keys(c.names).length,prefs:Object.fromEntries(['layout','dnames','library-meta-v1','off','fav','library-collections-v1'].map(k=>[k,localStorage.getItem(k)]))};});
 console.log('REAL APPLY',JSON.stringify({...after,prefs:undefined}));assert.deepEqual(after.prefs,before);assert.equal(after.unique,90);assert.equal(after.names,0);
 await evaluate(()=>[...document.querySelectorAll('.library-smart button')].find(b=>b.textContent==='Отменить последнее применение').click());
 await query('document.querySelector(".library-smart [role=status]").textContent.includes("отменено")');
 console.log('REAL SMART DONE');
}
