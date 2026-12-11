import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
import {zip} from './reader-epub-check.js';

const bundle=await rolldown({input:'src/ui/reader-epub.ts'});
const {output}=await bundle.generate({format:'esm'});await bundle.close();
const {importEpub}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const abort=new DOMException('Synthetic cancellation','AbortError');
const files=zip([
  ['mimetype','application/epub+zip',true],
  ['META-INF/container.xml','<container/>'],
  ['book.opf','<package/>'],
  ['first.xhtml','<first/>'],
  ['second.xhtml','<second/>'],
]);

let slices=0;
const file=new File([files],'fixture.epub');
const slice=file.slice.bind(file);
file.slice=(...args)=>{slices++;return slice(...args);};
await assert.rejects(importEpub(file,()=>{throw abort;}),error=>error===abort);
assert.equal(slices,0,'cancelled imports must stop before reading the ZIP directory');

await assert.rejects(importEpub(file,()=>{if(slices)throw abort;}),error=>error===abort);
assert.equal(slices,1,'cancellation during the tail read skips the central directory');

// Model just the synthetic XML trees used here. The browser test uses real XML.
function node(localName,attributes={},childNodes=[],textContent=''){
  return {
    localName,nodeType:1,childNodes,textContent,
    getAttribute:name=>attributes[name]??null,
    hasAttribute:name=>Object.hasOwn(attributes,name),
    getElementsByTagNameNS:(ns,name)=>childNodes.flatMap(child=>[
      ...(child.localName===name?[child]:[]),...(child.getElementsByTagNameNS?.(ns,name)??[]),
    ]),
  };
}
const item=id=>node('item',{id,href:id+'.xhtml','media-type':'application/xhtml+xml'});
const ref=id=>node('itemref',{idref:id});
const chapter=text=>node('document',{},[node('body',{},[{nodeType:3,nodeValue:text}])]);
const trees={
  '<container/>':node('document',{},[node('rootfile',{'full-path':'book.opf'})]),
  '<package/>':node('document',{},[
    node('metadata',{},[node('title',{},[],'Synthetic EPUB')]),
    node('manifest',{},[item('first'),item('second')]),
    node('spine',{},[ref('first'),ref('second')]),
  ]),
  '<first/>':chapter('First chapter'),
  '<second/>':chapter('Second chapter'),
};
globalThis.document={documentElement:{dataset:{}},createElement:()=>({})};
let firstRead,parsed=[];
globalThis.DOMParser=class{
  parseFromString(text){
    parsed.push(text);
    if(text==='<first/>')firstRead=slices;
    return trees[text];
  }
};
const book=await importEpub(file);
assert.deepEqual(book.parts.map(part=>part.text),['First chapter','Second chapter']);
firstRead=undefined;slices=0;parsed=[];
await assert.rejects(importEpub(file,()=>{if(firstRead!==undefined)throw abort;}),error=>error===abort);
assert.deepEqual(parsed,['<container/>','<package/>','<first/>']);
assert.equal(slices,firstRead,'cancellation between chapters skips the next member read');
console.log('PASS EPUB cancellation before ZIP work, during directory read and between chapters');
