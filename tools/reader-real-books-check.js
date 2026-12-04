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
    if(result&&!result.error){successes++;assert.ok(result.parts>0);
      if(result.format==='pdf'){
        await click('#reader-pdf-text');
        const target=await evaluate(()=>{const l=JSON.parse(localStorage.getItem('reader-library-v1')),d=l.documents.find(x=>x.id===l.active),parts=l.documents.filter(x=>x.book?.id===d.book.id);return parts[Math.min(30,parts.length-1)].id;});
        await evaluate(id=>{const el=document.querySelector('#reader-document');el.value=id;el.dispatchEvent(new Event('change'));},target);
        await query('!document.querySelector("#reader-document").disabled && document.querySelector("#reader-document").value==='+JSON.stringify(target));
        await click('#reader-pdf-mode');
        try{await query('document.querySelector("#reader-pdf-original [data-pdf-item]") && document.querySelector("#reader-pdf-original .reader-pdf-status").hidden');}
        catch(e){console.error(await evaluate(()=>({status:document.querySelector('#reader-pdf-original .reader-pdf-status')?.textContent,error:document.querySelector('#reader-error')?.textContent})));throw e;}
        await new Promise(r=>setTimeout(r,350));
        const metric=await evaluate(()=>{
          const canvas=document.querySelector('#reader-pdf-original canvas'),a=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          let dark=0;for(let i=0;i<a.length;i+=4)if(a[i]<128&&a[i+3])dark++;
          const spans=[...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')],el=spans.find(s=>s.firstChild?.nodeType===3&&s.textContent.length>15&&s.getBoundingClientRect().height>0);
          if(!el)return {dark,spans:spans.length,anchor:false};
          const t=el.firstChild,r=document.createRange();r.setStart(t,0);r.setEnd(t,Math.min(15,t.textContent.length));getSelection().removeAllRanges();getSelection().addRange(r);
          return {dark,spans:spans.length};
        });
        await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
        assert.ok(metric.dark>100);assert.ok(metric.spans>0);
        console.log('Original page visual and precise selection',JSON.stringify(metric));
        await evaluate(()=>getSelection().removeAllRanges());
        await click('#reader-pdf-text');
        await query('!document.querySelector("#reader-page").hidden');
      }
    }
  }
  assert.equal(successes,files.length);
}
