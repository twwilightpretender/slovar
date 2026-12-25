'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=import('../../src/core/content-duplicates.ts');
const file=body=>new File([body],'one');
function entry(id,main,aux={},mdd=[]){return {id,main,aux,mdd,format:'test'};}
test('repeated cards require the same language, prompt and answer, preserving accents and senses',async()=>{
  const {repeatedCards}=await api;
  const english={lang:'en',front:'café',back:'shop'};
  const cards=[english,{...english,front:'  cafe\u0301'},{...english,back:'coffee'},{...english,front:'cafe'},{...english,lang:'fr'}];
  assert.deepEqual(repeatedCards(cards,c=>c.lang),[cards.slice(0,2)]);
});
test('dictionary comparison includes sidecar files and MDD volumes',async()=>{
  const {repeatedDictionaries}=await api;
  const pair=(id,body,media)=>entry(id,file('head'),{body:file(body)},[file(media)]);
  const set=[pair('A','one','png'),pair('B','two','png'),pair('C','one','gif'),pair('D','one','png')];
  const result=await repeatedDictionaries(set,false,()=>{});
  assert.deepEqual(result.results,[{paths:['A','D'],sampled:false}]);
});
test('background samples can match while a full pass distinguishes different files',async()=>{
  const {repeatedDictionaries}=await api;
  const data=new Uint8Array(3*1024*1024);
  const a=entry('a',file(data));
  data[900000]=1;
  const b=entry('b',file(data));
  assert.deepEqual((await repeatedDictionaries([a,b],false,()=>{})).results,[{paths:['a','b'],sampled:true}]);
  assert.deepEqual((await repeatedDictionaries([a,b],true,()=>{})).results,[]);
  await assert.rejects(repeatedDictionaries([a,b],true,()=>{throw Error('Cancelled');}));
});
