'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');

async function shelf(t){
  const module=await import('../../src/ui/word-shelf.ts');
  // Node has no DOM. Capture the SVG payload the renderer hands to Chromium.
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,'document',prior);
    else delete globalThis.document;
  });
  globalThis.document={createElementNS(namespace,tag){
    assert.equal(namespace,'http://www.w3.org/2000/svg');
    assert.equal(tag,'svg');
    return {dataset:{},setAttribute(name,value){this[name]=value;}};
  }};
  return module;
}
const volumes=svg=>svg.innerHTML.match(/<g data-book="\d+"[^>]*>.*?<\/g>/g)??[];

test('each step adds a single stable binding to the same grid in every room',async t=>{
  const {wordShelf,maxBooks}=await shelf(t);
  assert.equal(maxBooks,24);
  const styles=new Set();
  for(let scene=0;scene<4;scene++){
    const full=wordShelf(maxBooks,scene);
    styles.add(full.innerHTML);
    assert.equal(full.viewBox,'0 0 168 18');
    assert.equal(full.dataset.scene,String(scene));
    assert.equal(full['aria-hidden'],'true');
    const all=volumes(full);
    assert.equal(all.length,maxBooks);
    for(let n=0;n<=maxBooks;n++){
      const svg=wordShelf(n,scene);
      assert.equal(svg.dataset.books,String(n));
      assert.deepEqual(volumes(svg),all.slice(0,n));
      assert.doesNotMatch(svg.innerHTML,/NaN|undefined|<script|href=|\sid=/);
    }
  }
  assert.equal(styles.size,4);
});

test('out-of-range progress and unknown room styles cannot create extra SVG content',async t=>{
  const {wordShelf,maxBooks}=await shelf(t);
  const empty=wordShelf(0,0);
  assert.match(empty.innerHTML,/<path/);
  for(const invalid of [-1,NaN,Infinity,'<script>'])
    assert.deepEqual(wordShelf(invalid,invalid).innerHTML,empty.innerHTML);
  assert.equal(volumes(wordShelf(5.99,0)).length,5);
  assert.equal(volumes(wordShelf(1000000,1)).length,maxBooks);
});
