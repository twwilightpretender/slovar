import {dictionaryCover,lessonCover} from '../core/dictionary-cover';
import {authoredLesson} from '../core/study';
import type {Flashcard} from '../core/flashcards';
// Generic original artwork for the local-file edition; no hosted catalogue.
const urls=import.meta.glob<string>('../assets/platinum-covers/*.png',{eager:true,query:'?url&no-inline',import:'default'});
const books=Object.entries(urls).sort(([a],[b])=>a.localeCompare(b)).map(([,url])=>url);
export const coverReserve=books[0];
export const shelfCovers=books.slice(0,9);
const coverCacheLimit=1024;
const coverCache=new Map<string,string>();
const bindings=new Map<string,string>();
export function studyCover(code:string){
 let url=bindings.get(code);
 if(!url){url=lessonCover(code);bindings.set(code,url);}
 return url;
}
let localCovers = new Map<string,string>();
// Relative source IDs are only authoritative for this load of the library.
let scope = Symbol();
const cardSources = new Map<string,string>();
const sourceCacheLimit=import.meta.env?.MODE==='desktop'?4000:1000;
export function setCoverPack(covers: Map<string,string>) {
 localCovers = covers;
 scope = Symbol();
 cardSources.clear();
}
export const coverScope = () => scope;
export function rememberCardCover(card: Flashcard, sourceScope: symbol) {
 if (sourceScope !== scope || !localCovers.has(card.sourceId)) return;
 if (cardSources.size === sourceCacheLimit) cardSources.delete(cardSources.keys().next().value!);
 cardSources.set(card.id,card.sourceId);
}
export const forgetCardCover = (id: string) => cardSources.delete(id);
export function savedCardCover(card: Flashcard) {
 const lesson=authoredLesson(card);
 if(lesson)return studyCover(lesson.code);
 return cardSources.get(card.id) === card.sourceId ? coverById(card.sourceId) : generatedCover(card.sourceId);
}
export function coverById(id:string, sourceScope = scope):string{
 return (sourceScope === scope ? localCovers.get(id) : undefined) ?? generatedCover(id);
}
function generatedCover(id:string):string{
 if(!id)return coverReserve;
 const cached=coverCache.get(id);
 if(cached){
  coverCache.delete(id);
  coverCache.set(id,cached);
  return cached;
 }
 const url=dictionaryCover(id);
 if(coverCache.size===coverCacheLimit)coverCache.delete(coverCache.keys().next().value!);
 coverCache.set(id,url);
 return url;
}
// Keep the room furnished before the catalogue arrives (or with no dictionaries).
// Sample across the current library so adjacent volumes aren't all from one series.
const bindingsForEmptySlots=['Lexis','Latin','Слово','Atlas','Écho','Logos','Даль','Myth','Dict'];
export function launcherCovers(sources:readonly {id:string}[]=[]){
 const count=Math.min(sources.length,bindingsForEmptySlots.length);
 return bindingsForEmptySlots.map((title,i)=>{
  const source=i<count?sources[Math.floor(i*sources.length/count)]:undefined;
  return {id:i,url:source?coverById(source.id):generatedCover(title)};
 });
}
