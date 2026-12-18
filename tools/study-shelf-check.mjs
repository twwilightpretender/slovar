// Component contract without a browser. Real app modules with a small element shim,
// synthetic localStorage, no network or disk writes. Does not check CSS or layout.
import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';

class Element {
 children=[];dataset={};attrs={};value='';style={};
 constructor(tag){this.tag=tag;}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 setAttribute(key,value){this.attrs[key]=value;}
 get childElementCount(){return this.children.length;}
 get options(){return this.children.filter(c=>c.tag==='option');}
 *all(){yield this;for(const child of this.children)yield* child.all();}
 find(fn){const match=[...this.all()].find(fn);assert.ok(match,String(fn));return match;}
 scrollIntoView(){}
}
globalThis.document={createElement:tag=>new Element(tag),documentElement:{dataset:{platinum:'1'},lang:'ru'}};
globalThis.Option=class extends Element {constructor(text,value){super('option');this.textContent=text;this.value=value;}};
const local=new Map();
globalThis.localStorage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v)};
globalThis.fetch=()=>{throw Error('offline');};
const bundle=await rolldown({input:'fixture',plugins:[{
 name:'study-fixture',
 resolveId(id){if(id==='fixture'||id==='./platinum-covers')return id;},
 load(id){
  if(id==='fixture')return ["ui/study-shelf","private/profile-storage","core/flashcards","core/study"].map(p=>"export * from './src/"+p+".ts';").join('\n');
  if(id==='./platinum-covers')return "export const shelfCovers=['local'];export const studyCover=code=>'lesson:'+code;";
 },
 transform(code,id){if(id.endsWith('profile-storage.ts'))return code.replaceAll('import.meta.env.MODE','globalThis.fixtureMode');}
}]});
const {output}=await bundle.generate({format:'esm'});await bundle.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const now=Date.now(),state=m.shelfState();
assert.equal(state.limit,Infinity);
local.set('pd-new-limit','5');
assert.equal(m.shelfState().limit,Infinity);
local.delete('pd-new-limit');
let picked;
const render=()=>{
 const saved=m.readFlashcards();
 return m.shelf(new Map(saved.map(c=>[c.id,c])),m.milestones(saved),l=>{picked=l;},true,now,state);
};
let panel=render();
const lessons=()=>[...panel.all()].filter(e=>e.dataset.lesson);
const select=(key,value)=>{
 const s=panel.find(e=>e.className==='pd-catalog-'+key);s.value=value;s.onchange();
};
const search=value=>{const el=panel.find(e=>e.type==='search');el.value=value;el.oninput();};
const limitSelect=()=>panel.find(e=>e.className==='pd-catalog-limit');
assert.deepEqual(limitSelect().options.map(o=>o.value),['10','20','40','unlimited']);
assert.equal(limitSelect().value,'unlimited');
assert.equal(limitSelect().options.at(-1).textContent,'Без лимита');
assert.equal(lessons().length,10);
select('language','fr');select('kind','article');
assert.equal(lessons().length,2);
select('language','la');
assert.equal(state.kind,'');
assert.ok(panel.find(e=>e.value==='article').disabled);
assert.ok(lessons().length);
select('language','en');select('kind','words');select('level','3');search('Философия и познание');
assert.deepEqual(lessons().map(e=>e.dataset.lesson),['364']);
const english=panel.find(e=>e.className==='pd-preview');
english.open=true;english.ontoggle();
assert.equal([...english.all()].filter(e=>e.tag==='dt').length,60);
lessons()[0].onclick();
assert.equal(picked.language,'en');
select('language','grc');select('kind','words');select('level','3');search('сущность');
assert.deepEqual(lessons().map(e=>e.dataset.lesson),['523']);
const preview=panel.find(e=>e.className==='pd-preview');
preview.open=true;preview.ontoggle();
assert.equal([...preview.all()].filter(e=>e.tag==='dt').length,20);assert.equal(local.size,0);
// Both ἐξουσία and οὐσία contain the unaccented substring.
search('ουσια');assert.deepEqual(lessons().map(e=>e.dataset.lesson),['515','523']);
select('level','');search('');
assert.equal(lessons().length,6);
panel.find(e=>e.textContent==='›').onclick();
assert.equal(state.page,1);
select('language','la');select('limit','10');search('отец');lessons()[0].onclick();
assert.equal(picked.code,'401');assert.equal(m.shelfState().limit,10);
const cards=m.lessonCards(picked,now).slice(0,10).map(c=>m.reviewCard(c,'good',now));
for(const c of cards)m.writeFlashcard(c);
assert.deepEqual(m.readFlashcards(),cards);assert.ok(!local.has(m.CARD_KEY));
panel=render();assert.ok(lessons()[0].disabled);
m.deleteFlashcard(cards[0].id);panel=render();assert.ok(!lessons()[0].disabled);
const legacy=m.reviewCard(m.lessonCards(m.lessons[0],now)[0],'good',now);
m.writeFlashcard(legacy);assert.equal(m.readFlashcards().length,10);
const {memory,...stored}=legacy;
assert.deepEqual(JSON.parse(local.get(m.CARD_KEY)),[stored]);
assert.deepEqual(m.readFlashcards().find(c=>c.id===legacy.id)?.memory,memory);
document.documentElement.lang='en';panel=render();
assert.ok(lessons()[0].disabled);
assert.ok(panel.find(e=>e.textContent==='Starter sets & achievements'));
assert.equal(limitSelect().options.at(-1).textContent,'Unlimited');
for(const n of [20,40]){
 select('limit',String(n));
 assert.equal(m.shelfState().limit,n);
 assert.ok(!lessons()[0].disabled);
}
const more=m.lessonCards(m.lessons.find(l=>l.code==='364'),now);
for(const c of more.slice(0,31))m.writeFlashcard(m.reviewCard(c,'good',now));
panel=render();
assert.ok(lessons()[0].disabled);
select('limit','unlimited');
assert.ok(!lessons()[0].disabled);
assert.equal(local.get('pd-new-limit'),'unlimited');
assert.equal(m.shelfState().limit,Infinity);
assert.ok(panel.find(e=>e.attrs.role==='status').textContent.includes('New today · 41 · unlimited'));
console.log('Offline shelf: language, stage, keyword, diacritics, preview, paging, daily cap, progress and legacy coexistence OK');
