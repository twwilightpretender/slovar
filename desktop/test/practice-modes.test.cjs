'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const api=(async()=>{
 const {rolldown}=await import('rolldown');
 const bundle=await rolldown({cwd:path.resolve(__dirname,'../..'),input:'focus-test',plugins:[{
   name:'focus',resolveId(id){if(id==='focus-test')return '\0focus-test';},
   load(id){if(id==='\0focus-test')return ['practice-focus','practice-quote','flashcards','reading-pair','study']
    .map(name=>"export * from './src/core/"+name+".ts'").join(';');},
 }]});
 const {output}=await bundle.generate({format:'esm'});await bundle.close();
 return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
})();
function card(i,front='write',back='писать\n\nHe wrote a book.',extra={}){
 return {id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
  sourceId:'slovar:manual:en',sourceName:'Book',deck:'Words',heading:front,
  front,back,createdAt:1,interval:0,reviews:0,due:1,...extra};
}
test('reverse study hides the printed answer in example-only cards',async()=>{
 const {reversePrompt,readingSource}=await api;
 const word=card(1,'key','The Borrowed Key',readingSource('en','Story','legacy',13,'Key'));
 assert.equal(reversePrompt(word,word.back),'The Borrowed ___');
 assert.equal(reversePrompt(word,'Key, key and monkey.'),'___, ___ and monkey.');
 assert.equal(reversePrompt(word,'ключ'),'ключ');
 const form=card(2,'write','She wrote.',readingSource('en','Story','legacy',4,'wrote'));
 assert.equal(reversePrompt(form,form.back),'She ___.');
 assert.equal(reversePrompt(card(3,'Nora'),'“Hi,” said Nora.'),'“Hi,” said ___.');
});
test('quotes use the exact form, mask repetitions and never impose a guess on an ambiguous context',async()=>{
 const {quoteGap,checkQuote,readingSource}=await api;
 assert.deepEqual(quoteGap(card(1)),{prompt:'He ___ a book.',answer:'wrote',original:'He wrote a book.'});
 const source=readingSource('en','Lamps','legacy',12,'lanterns');
 const gap=quoteGap(card(2,'lantern','фонарь\n\n[Private]\n\nLamps · more text\n\nLanterns lit the street of lanterns.',source));
 assert.equal(gap.prompt,'___ lit the street of ___.');
 assert.equal(checkQuote('lanterns',gap.answer),'correct');
 assert.equal(checkQuote('lantern',gap.answer),'different');
 assert.equal(quoteGap(card(3,'cat','кот\n\nThe catch is clear.')),undefined);
 assert.equal(quoteGap(card(4,'write','писать\n\nThey wrote, he writes.')),undefined);
 assert.equal(quoteGap(card(5,'apple','яблоко')),undefined);
 assert.equal(quoteGap(card(6,'apple','apple\n\nApple!')),undefined);
 assert.equal(quoteGap(card(7,'tree','tree\n\nA tree grew here.',{sourceId:'unknown.mdx'})),undefined);
 assert.equal(quoteGap(card(8,'A ___ is blue.','bird',readingSource('en','A','legacy',2,'bird'))).answer,'bird');
});
test('Unicode boundaries handle astral letters and overlapping partial phrases',async()=>{
 const {quoteGap}=await api;
 assert.equal(quoteGap(card(1,'go go','идти\n\nForego go go now.')).prompt,'Forego ___ now.');
 assert.equal(quoteGap(card(2,'go','идти\n\n𐐀go go𐐀 go2 GO now.')).prompt,'𐐀go go𐐀 go2 ___ now.');
 assert.equal(quoteGap(card(3,'𐐀','letter\n\nA𐐀 𐐀 stands.')).prompt,'A𐐀 ___ stands.');
});
test('literal phrases preserve punctuation, elisions, accents, case and paired context',async()=>{
 const {quoteGap,checkQuote,linkPair,readingSource}=await api;
 const src=readingSource('fr','Une idée','legacy',2,'l’idée');
 const sourceId=linkPair(src.sourceId,{other:{title:'Текст',language:'ru',documentId:'legacy',start:0,quote:'идея'},
    firstContext:"Il partage l'idée de Luc.",gloss:'идея'});
 const pair=quoteGap(card(1,'idée','идея',{...src,sourceId}));
 assert.equal(pair.prompt,'Il partage ___ de Luc.');
 assert.equal(checkQuote("L’ide\u0301e",pair.answer),'correct');
 assert.equal(checkQuote("l'idee",pair.answer),'close');
 assert.equal(quoteGap(card(2,'a (small) box','коробка\n\nIt was a (small) box.')).prompt,'It was ___.');
 assert.equal(checkQuote('look','look, listen'),'different');
 assert.equal(checkQuote('look,  listen','look, listen'),'correct');
 assert.equal(quoteGap(card(3,'Buch','книга\n\nIch lese Bücher.',{sourceId:'slovar:manual:de'})).answer,'Bücher');
});
test('rank real misses by direction and due status, bound the batch and skip completed cards',async()=>{
 const {focusPlan,reviewCard}=await api;
 const miss=reviewCard(card(1),'again',1000),hard=reviewCard(card(2),'hard',1000);
 const reverse=reviewCard(card(3),'again',1000,'reverse');
 const late=reviewCard(card(4),'again',999000000);
 const legacy=card(5,undefined,undefined,{reviews:5,stats:{last:'good',forgotten:2}});
 const rows=[card(0),hard,reverse,legacy,late,miss];
 const ids=p=>p.batch.map(c=>c.id);
 assert.deepEqual(ids(focusPlan(rows,'errors','forward',999000000)),[miss.id,hard.id,legacy.id,late.id]);
 assert.deepEqual(ids(focusPlan(rows,'errors','reverse',999000000)),[reverse.id]);
 assert.equal(focusPlan(rows,'quotes','reverse',999000000).count,0);
 const quotes=focusPlan(rows,'quotes','forward',999000000);
 assert.equal(quotes.count,6);assert.equal(quotes.batch.length,5);
 assert.equal(focusPlan(rows,'quotes','forward',999000000,new Set(ids(quotes))).count,1);
});
test('focus checkpoints contain no text and expire after changes, bad input or a new day',async()=>{
 const {readFocus,startFocus,saveFocus,reviewCard,advance}=await api;
 const now=Date.now();
 const deck=[card(1),card(2)],cards=new Map(deck.map(c=>[c.id,c]));
 const initial=startFocus(deck,'quotes','forward',now,'Words');
 const raw=saveFocus(initial,cards);
 assert.ok(!raw.includes('Words')&&!raw.includes('wrote'));
 const load=(text,time=now)=>readFocus(text,cards,'quotes','forward',time);
 assert.equal(load(raw).deck,'Words');
 assert.equal(load('bad'),undefined);assert.equal(load(raw,now+86400000*2),undefined);
 assert.equal(load(raw.replace('"index":0','"index":8')),undefined);
 cards.set(deck[0].id,reviewCard(deck[0],'again',now));
 assert.equal(load(raw),undefined);
 const retry={...initial,round:advance(initial.round,deck[0].id,true)};
 const next=saveFocus(retry,cards);
 assert.equal(load(next).round.answered,1);
 cards.delete(deck[1].id);
 assert.equal(load(next),undefined);
});
