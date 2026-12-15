import assert from 'node:assert/strict';
import {nativeMarks} from '../src/ui/reader-pdf-mark.ts';
import {encodeArchive,decodeArchive,validateManifest} from '../src/ui/reader-archive-format.ts';

const highlight={subtype:'Highlight',id:'1R',annotationFlags:4,
  quadPoints:new Float32Array([1,50,80,50,1,42,80,42]),rect:[1,42,80,50],
  color:new Uint8ClampedArray([255,232,0]),contentsObj:{str:'Комментарий'},overlaidText:'le temps'};
const point={subtype:'Text',id:'4R1',annotationFlags:512,rect:[12,10,26,24],contentsObj:{str:'Point'}};
const marks=nativeMarks([highlight,point,{...point,inReplyTo:'1R'},{...highlight,quadPoints:null},
  {...highlight,id:'5R',subtype:'Underline',overlaidText:'près'}],
  'le\ntemps, près de près',['le\ntemps, près de près'],0);
assert.equal(marks.length,3);
assert.equal(marks[0].quote,'le\ntemps');
assert.equal(marks[0].pdf.color,'#ffe800');
assert.deepEqual(marks[1].pdf.coords,[19,17]);assert.equal(marks[1].pdf.locked,true);
assert.equal(marks[2].pdf.unmatched,true);
assert.equal(marks[2].quote,'près');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const book={id:id(2),title:'Title',chapter:'First',path:'page=1',page:1,part:1,totalParts:1,number:1,total:1,format:'pdf'};
const created='2026-01-02T00:00:00.000Z';
const archive={format:'slovar-research',version:1,created,
  library:{active:id(1),documents:[{id:id(1),book,title:'Example'}]},
  sections:[{id:id(1),bookId:id(2),text:marks[0].text}],pdfs:[],storage:[],
  notes:marks.map(({start,pdf,quote,comment},i)=>({id:id(i+3),documentId:id(1),bookId:id(2),
    title:'Title',language:'fr',page:1,start,end:start+quote.length,before:'',after:'',created,updated:created,pdf,quote,comment}))};
assert.deepEqual((await decodeArchive(await encodeArchive(archive,[]))).manifest,archive);
for(const mutate of [
  n=>n.pdf.coords.pop(), n=>n.pdf.coords[0]=Infinity, n=>n.pdf.color='url(file)', n=>n.pdf.kind=['Highlight'],
  n=>n.pdf.ref='0XYZ', n=>n.pdf.extra=true, n=>n.page=5, n=>n.pdf.kind='Text', n=>n.end=0,
]){
  const copy=structuredClone(archive);mutate(copy.notes[0]);assert.throws(()=>validateManifest(copy));
}
console.log('PASS native PDF marks, locked notes, duplicate text, archive validation and round trip');
