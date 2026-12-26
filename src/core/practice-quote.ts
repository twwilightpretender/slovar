import {manualLanguage,readingLocation,type Flashcard} from './flashcards';
import {readingLemma} from './reading-lemmas';
import {authoredLesson} from './study';

export interface QuoteGap {prompt:string; answer:string; original:string}

const trim=(text:string)=>text.normalize('NFC').trim().replace(/\s+/gu,' ');
const fold=(text:string)=>trim(text).toLowerCase().replace(/[’‘ʼ]/gu,"'").replace(/[‐‑]/gu,'-');
const letters=/[\p{L}\p{M}\p{N}]+/gu;
// Reuse Unicode boundaries across all cards. Building these large character
// classes inside every distinct expression stalls the first visit to Today.
const left=/(?<![\p{L}\p{M}\p{N}])/uy;
const right=/(?![\p{L}\p{M}\p{N}])/uy;
function mask(text:string,phrase:string){
 if(!phrase)return;
 // Keep the text as printed, including case, apostrophes and non-breaking hyphens.
 const escaped=phrase.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&').replace(/[’‘ʼ']/gu,"[’‘ʼ']").replace(/[‐‑-]/gu,'[‐‑-]');
 const pattern=new RegExp(escaped,'giu');
 let previous=0,prompt='',answer='';
 for(let match;(match=pattern.exec(text));){
  left.lastIndex=match.index;
  right.lastIndex=pattern.lastIndex;
  if(!left.test(text)||!right.test(text)){
   // A rejected partial word can overlap a valid phrase later in the line.
   pattern.lastIndex=match.index+(text.codePointAt(match.index)!>0xffff?2:1);
   continue;
  }
  answer||=match[0];
  prompt+=text.slice(previous,match.index)+'___';
  previous=pattern.lastIndex;
 }
 if(answer)return {answer,prompt:prompt+text.slice(previous)};
}
const single=(text:string)=>/^[\p{L}\p{M}]+$/u.test(text);

// Example-only cards have no separate gloss. Hide both the printed form
// and the headword in reverse practice, without altering the stored excerpt.
export function reversePrompt(card:Flashcard,meaning:string){
 const ref=readingLocation(card.sourceId);
 if(ref?.pair||!ref&&!card.sourceId.startsWith('slovar:manual:'))return meaning;
 let prompt=meaning.normalize('NFC');
 for(const form of new Set([trim(card.front),...(ref?[trim(card.heading)]:[])])){
  if(form&&!form.includes('___')&&/[\p{L}\p{N}]/u.test(form))prompt=mask(prompt,form)?.prompt??prompt;
 }
 return prompt;
}

// A book card keeps the original surface form in heading even when its
// displayed dictionary entry is a lemma. A teacher's lesson has a gloss,
// then an example. Never use a dictionary article or a source label as text.
export function quoteGap(card:Flashcard):QuoteGap|undefined{
 const ref=readingLocation(card.sourceId);
 if((!ref&&!card.sourceId.startsWith('slovar:manual:'))||authoredLesson(card))return;
 const printed=trim(ref?card.heading:card.front);
 if(!printed||printed.includes('___')||printed.length>256||!/[\p{L}\p{N}]/u.test(printed))return;
 const prepared=card.front.includes('___');
 const blocks=card.back.split(/\r?\n[ \t]*\r?\n/u);
 let source:string;
 if(prepared){
  if(!ref||fold(blocks[0])!==fold(printed))return;
  source=card.front.replaceAll('___',()=>printed);
 }else if(ref?.pair)source=ref.pair.firstContext;
 else{
  // bookAnswer stores only the exact excerpt when no gloss was requested.
  if(!ref&&blocks.length<2)return;
  source=blocks[blocks.length-1];
  if(/^\s*\[.*\]\s*$/u.test(source)||source.includes(' · '))return;
 }
 const original=trim(source);
 if(!original||original.includes('___'))return;
 let gap=mask(original,printed);
 const language=ref?.language??manualLanguage(card.sourceId)??'other';
 const family=(word:string)=>readingLemma(fold(word),language);
 if(!gap&&single(printed)&&!ref){
  let form:string|undefined;
  // Fallback for imported lessons without reader links. Use only explicit
  // offline lemma families, and require a unique surface form.
  const key=family(printed);
  for(const [word] of original.matchAll(letters)){
   if(family(word)!==key)continue;
   if(form&&fold(word)!==fold(form))return;
   form=word;
  }
  if(form)gap=mask(original,form);
 }
 if(!gap)return;
 const {answer,prompt}=gap;
 if(!/[\p{L}\p{N}]/u.test(prompt))return;
 if(!prepared&&ref&&fold(card.front)!==fold(answer)&&mask(prompt,trim(card.front)))return;
 if(single(answer)){
  const key=family(answer);
  if([...prompt.matchAll(letters)].some(([word])=>family(word)===key))return;
 }
 return {prompt,answer,original};
}

// Grade the phrase as printed, without treating commas or semicolons as
// separators between alternative translations.
export function checkQuote(input:string,answer:string){
 const typed=fold(input),target=fold(answer);
 if(!typed||!target)return 'different';
 if(typed===target)return 'correct';
 const bare=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'');
 return bare(typed)===bare(target)?'close':'different';
}
