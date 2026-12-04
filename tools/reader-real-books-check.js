import assert from 'node:assert/strict';
export async function checkRealBooks({send,evaluate,query,click}){
  const files=JSON.parse(process.env.SLOVAR_REAL_BOOKS||'[]');
  assert.ok(files.length);
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await click('#reader-open');
  let successes=0;
  for(const filename of files){
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#reader-file'});
    const prior=await evaluate(()=>document.querySelector('#reader-document').value);
    await send('DOM.setFileInputFiles',{nodeId,files:[filename]});
    let result;
    for(let i=0;i<1200;i++){
      result=await evaluate(old=>{const d=document.querySelector('#reader-document'),e=document.querySelector('#reader-error');if(d.disabled)return null;
        if(!e.hidden)return {error:e.textContent};
        if(d.value===old)return null;
        const lib=JSON.parse(localStorage.getItem('reader-library-v1')),doc=lib.documents.find(x=>x.id===lib.active);
        return {format:doc.book.format,parts:lib.documents.filter(x=>x.book?.id===doc.book.id).length,
          title:doc.book.title,author:!!doc.author,firstLength:document.querySelector('#reader-page').textContent.length};},prior);
      if(result)break;await new Promise(r=>setTimeout(r,100));
    }
    console.log('Real book',JSON.stringify(result??{error:'timeout'}));
    if(result&&!result.error){successes++;assert.ok(result.parts>0);}
  }
  assert.equal(successes,files.length);
}
