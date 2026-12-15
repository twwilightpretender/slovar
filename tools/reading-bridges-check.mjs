import assert from 'node:assert/strict';
import {linkPair,contextOf,fragmentCards} from '../src/core/reading-pair.ts';
import {pdfBoundary,pageText} from '../src/core/pdf-offsets.ts';
import {readingLocation,readingSource,manualLanguage,manualLanguages,validCard,reviewCard,schedule} from '../src/core/flashcards.ts';
import {validPlatinumPreference as pref} from '../src/core/platinum-preferences.ts';
const left='0ff09999-0001-4aeb-9348-172617b718e3';
const right='4ef09999-0001-4aeb-9348-172617b718e3';
const source=readingSource('de','Original',left,12,'Sprachspiel');
const other={title:'English',language:'en',documentId:right,start:29,quote:'language-game',before:'A ',after:' in use.'};
const pair={other,firstContext:'Das Sprachspiel.',gloss:'языковая игра'};
const id=linkPair(source.sourceId,pair);
const card={...source,id:'00f09999-0001-4aeb-9348-172617b718e3',sourceId:id,front:'ein Sprachspiel',back:'language-game',due:1000,createdAt:1000,interval:0,reviews:0,deck:'Reading'};
assert.ok(validCard(card));assert.equal(manualLanguage(id),'de');
assert.deepEqual(readingLocation(id).pair,pair);
assert.deepEqual(readingLocation(source.sourceId),{documentId:left,language:'de'});
assert.equal(contextOf(pair.other),'A language-game in use.');
for(const bad of ['[]','false','[1]','not-json','{"documentId":"other"}',JSON.stringify(['en',right,-1,'bad','title','','','',''])]){
 assert.equal(readingLocation(source.sourceId+'|'+bad),undefined);
}
const rows=[card,{...card,sourceId:'dictionary'}];
const selected=scope=>fragmentCards(rows,scope,manualLanguages);
assert.deepEqual(selected({documents:[right],selection:{start:29,end:42}}),[card]);
assert.deepEqual(selected({documents:[left,right]}),[card]);
assert.deepEqual(selected({documents:[left],selection:{start:13,end:43}}),[]);
assert.deepEqual(selected({documents:['legacy']}),[]);
const f=reviewCard(card,'easy',1000),r=reviewCard(f,'again',1010,'reverse');
assert.equal(schedule(r).due,schedule(f).due);
assert.notEqual(schedule(r).due,schedule(r,'reverse').due);
assert.ok(validCard(r));assert.equal(r.sourceId,id);
for(const [k,v] of [['article-density','compact'],['article-font','serif'],['article-spacing','loose'],['article-contrast','high'],['pd-window','day'],['article-originals-v1','["fr/édition.dsl"]']]){
 assert.ok(pref(k,v));assert.ok(!pref(k,'??'));
}
for(const ids of [[false],['A','A'],[''],['a\nb'],['a'.repeat(1025)],Array.from({length:1001},(_,i)=>'id'+i)])assert.ok(!pref('article-originals-v1',JSON.stringify(ids)));
// Compare both sides of the optimized range lookup to the former linear scan.
function linear(rows,pos,side,available,from=0){
 for(let i=from;i<rows.length;i++){
   if(!available(i))continue;
   for(let j=0;j<rows[i].offsets.length-(side==='start'?1:0);j++){
     if(rows[i].offsets[j]===pos)return {run:i,offset:j};
   }
 }
}
const offsets=values=>({offsets:Uint32Array.from(values)});
const items=[[0,0,1],[1],[1,2,2],[4,5,6],[6,7],[7,7,7,8],[9,9]].map(offsets);
for(let start=0;start<items.length;start++)for(let pos=0;pos<=10;pos++)for(const side of ['start','end']){
 const available=i=>i!==1&&i!==4;
 assert.deepEqual(pdfBoundary(items,pos,side,available,start),linear(items,pos,side,available,start));
}
const many=Array.from({length:5000},(_,i)=>offsets(Array.from({length:13},(_,j)=>12*i+j)));
const bench=fn=>{
 let total=0,time=performance.now();
 for(let i=0;i<500;i++)total+=fn(many,(i*751)%60000,'start',()=>true).run;
 return {total,ms:Math.round((performance.now()-time)*100)/100};
};
const before=bench(linear),after=bench(pdfBoundary);assert.equal(before.total,after.total);
console.log('PASS paired locations, bidirectional schedules, fragment scopes, preferences and PDF offsets. 500 lookups across 5000 text runs (ms)',{linear:before.ms,binary:after.ms});
const lines=[
  {str:'  ἔχω  ',hasEOL:true},{str:'',hasEOL:true},
  {str:'un\0e\u00a0',hasEOL:false},{str:'chose\r\n 🐈\t',hasEOL:true},
];
const displayed=pageText(lines),imported=pageText(lines,false);
assert.equal(displayed.text,'ἔχω\n\nune\u00a0chose\n 🐈');
assert.equal(imported.text,displayed.text);
assert.deepEqual(imported.items,[]);
assert.deepEqual(Array.from(displayed.items[0].offsets),[0,0,0,1,2,3,3,3]);
assert.deepEqual(Array.from(displayed.items[2].offsets),[5,6,7,7,8,9]);
assert.equal(displayed.items.at(-1).offsets.at(-1),displayed.text.length);
assert.deepEqual(pageText([]),{text:'',items:[]});
