// The extra reference lives inside the existing, bounded reader source ID.
// Older clients can still decode the whole deck and keep both FSRS traces.
// The per-lesson sharing format never exports this private metadata.
import type {ManualLanguage,ReadingDraft,Flashcard} from './flashcards';

export interface Passage {
  title:string;
  language:string;
  documentId:string;
  start:number;
  quote:string;
  before?:string;
  after?:string;
}
export interface ReadingPair {
  other:Passage;
  firstContext:string;
  gloss:string;
}
export interface Fragment {
  documents:string[];
  selection?:{start:number;end:number};
}

const docPattern=/^(?:legacy|[0-9a-f-]{36})$/;
const inline=(s:string)=>s.trim().replace(/\s+/gu,' ');
export function contextOf(p:Pick<ReadingDraft,'before'|'after'|'quote'>){
  return inline((p.before??'')+p.quote+(p.after??''));
}
export function normalizePassage(p:Passage):Passage{
  return {...p,title:inline(p.title).slice(0,256),quote:p.quote.slice(0,256),
   before:p.before?.slice(-96),after:p.after?.slice(0,96)};
}

export function linkPair(primary:string,pair:ReadingPair){
  const b=normalizePassage(pair.other);
  return primary+'|'+JSON.stringify([b.language,b.documentId,b.start,b.quote,b.title,
    b.before??'',b.after??'',pair.firstContext,pair.gloss]);
}
const safe=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
export function parseLocation(sourceId:string,languages:readonly ManualLanguage[]){
  if(!sourceId.startsWith('slovar:reader:')||sourceId.length>2048)return;
  const boundary=sourceId.indexOf('|');
  const match=/^slovar:reader:([a-z]+):([0-9a-z-]+)$/.exec(boundary<0?sourceId:sourceId.slice(0,boundary));
  if(!match||!docPattern.test(match[2]))return;
  const language=languages.find(lang=>lang===match[1]);
  if(!language)return;
  const ref:{language:ManualLanguage;documentId:string;pair?:ReadingPair}={language,documentId:match[2]};
  if(boundary<0)return ref;
  try{
    const p:unknown=JSON.parse(sourceId.slice(boundary+1));
    if(!Array.isArray(p)||p.length!==9)return;
    const [otherLang,documentId,start,quote,title,before,after,firstContext,gloss]=p;
    if(!languages.includes(otherLang)||typeof documentId!=='string'||!docPattern.test(documentId)||
      !Number.isSafeInteger(start)||start<0||!safe(quote,256)||!quote.trim()||!safe(title,256)||!title.trim()||
      !safe(before,96)||!safe(after,96)||!safe(firstContext,448)||!safe(gloss,256))return;
    ref.pair={other:{language:otherLang,documentId,start,quote,title,before,after},firstContext,gloss};
    return ref;
  }catch{return;}
}

// Only exact source links count. Text search would mix unrelated quotations
// and dictionary cards with this fragment. Either side can match, once.
export function fragmentCards(cards:Flashcard[],scope:Fragment,languages:readonly ManualLanguage[]){
  const docs=new Set(scope.documents),r=scope.selection;
  const match=(doc:string,start:number|undefined,len:number)=>docs.has(doc)&&start!==undefined&&
    (!r||(start>=r.start&&start+len<=r.end));
  return cards.filter(c=>{
    const loc=parseLocation(c.sourceId,languages);
    if(!loc)return false;
    const b=loc.pair?.other;
    return match(loc.documentId,c.entryId,c.heading.length)||!!b&&match(b.documentId,b.start,b.quote.length);
  });
}
