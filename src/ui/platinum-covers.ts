import {dictionaryCover,lessonCover} from '../core/dictionary-cover';
import {authoredLesson} from '../core/study';
import {CARD_LIMIT,type Flashcard} from '../core/flashcards';
// Generic original artwork for the local-file edition; no hosted catalogue.
const urls=import.meta.glob<string>('../assets/platinum-covers/*.png',{eager:true,query:'?url&no-inline',import:'default'});
const books=Object.entries(urls).sort(([a],[b])=>a.localeCompare(b)).map(([,url])=>url);
export const coverReserve=books[0];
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
export function setCoverPack(covers: Map<string,string>) {
 localCovers = covers;
 scope = Symbol();
 cardSources.clear();
}
export const coverScope = () => scope;
export function rememberCardCover(card: Flashcard, sourceScope: symbol) {
 if (sourceScope !== scope || !localCovers.has(card.sourceId)) return;
 if (cardSources.size === CARD_LIMIT) cardSources.delete(cardSources.keys().next().value!);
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
export const launcherCovers=()=>books.slice(0,9).map((url,id)=>({id,url}));
