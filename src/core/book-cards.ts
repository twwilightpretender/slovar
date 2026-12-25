import {manualLanguages,manualSource,newCardId,readingSource,type Flashcard,type ReadingDraft} from './flashcards';
import {coverageSpelling} from './coverage';

const clean=(value:string)=>value.replace(/[\x00-\x1f\x7f\s]+/gu,' ').trim();
const clip=(value:string,size:number)=>value.length<=size?value:
 value.slice(0,size-1).replace(/[\ud800-\udbff]$/,'').trimEnd()+'…';

export function suggestDeck(title:string,existing:Set<string>){
 const base=clip(clean(title),80);
 let name=base;
 for(let i=2;existing.has(name);i++){
  const suffix=' · '+i;
  name=clip(base,80-suffix.length)+suffix;
 }
 return name;
}

// Some bilingual editions split homographs into separate articles.
// Rank only explicit grammatical matches and otherwise keep source order.
// The surrounding words are used locally and never sent to lookup.
function preferredArticle(articles:string[],draft:ReadingDraft) {
 const previous=(draft.before??'').trim().toLowerCase().match(/\p{L}+$/u)?.[0]??'';
 if(draft.language==='fr'){
  const gender=['le','un','ce','du','au'].includes(previous)?'male':
   ['la','une','cette'].includes(previous)?'female':'';
  if(gender){
   const match=articles.find(body=>body.split('\n').some(line=>clean(line)==='noun, '+gender));
   if(match)return match;
  }
 }
 if(draft.language==='en'&&previous==='to'){
  const verb=articles.find(body=>/^verb$/im.test(body));
  if(verb)return verb;
 }
 return articles[0];
}

// Article text retains the original block boundaries. Skip standalone
// pronunciation and grammar labels, then take one reviewable sense.
function shortSense(front:string,body:string,to?:string){
 const spelling=coverageSpelling(front);
 const lines=body.split('\n').map(clean).filter(line=>line&&coverageSpelling(line)!==spelling);
 const content=lines.filter(line=>
  !/^(?:\/[^/]+\/(?:,\s*)?)+$/u.test(line)&&
  !/^\(.{1,100}\) (?:s\. [mf]\.|adj\.|adv\.|v\. [an]\.)$/u.test(line)&&
  !/^(?:noun|verb|adjective|adverb|proper noun|pronoun|preposition|conjunction|interjection|article|determiner|numeral)(?:, (?:male|female|neutral|plural|singular))*$/i.test(line)&&
  !/^(?:\[.{1,80}\]|\d{1,2}[.°)]?|[IVX]+\.|[a-z]\.)(?:\s*)$/u.test(line));
 // Bilingual articles often interleave a gloss, domain labels and examples.
 // Prefer an actual Russian line when that is the declared target language.
 const first=(to==='ru'?content.find(line=>/\p{Script=Cyrillic}/u.test(line)):undefined)??content[0]??lines[0];
 if(!first)return '';
 const sense=first.replace(/^\d{1,2}° (?=\S)/u,'').replace(/^(?:noun|verb|adjective|adverb) \d{1,2} (?=\S)/i,'')
  .replace(/^\([^()]{1,60}\) s\. [mf]\. 1° (?=\S)/u,'');
 if(sense.length<=170)return sense;
 const start=sense.slice(0,170);
 const sentence=/^(.{12,}?[.!?…])(?=\s|$)/u.exec(start);
 if(sentence)return sentence[1];
 const at=start.lastIndexOf(' ');
 return at>=110?start.slice(0,at)+'…':clip(sense,170);
}

// Store a short quotation from each selected source, never the source HTML.
// Share the space so one long article cannot displace the other answers.
export function bookAnswer(front:string,draft:ReadingDraft,example:boolean,sources:{id:string;name:string;to?:string}[],articles:Map<string,string[]>){
 const sentence=example?clean((draft.before??'')+draft.quote+(draft.after??'')):'';
 const snippets:{name:string;text:string}[]=[];
 for(const source of sources){
  const entries=articles.get(source.id);
  if(!entries?.length)continue;
  const body=preferredArticle(entries,draft);
  const text=shortSense(front,body,source.to);
  if(text)snippets.push({name:clip(clean(source.name),72),text});
 }
 // answerParts treats the first paragraph as the answer for typed recall
 // and reverse practice. Keep the primary gloss free of labels and quotes.
 const parts:string[]=[];
 const space=Math.floor((1200-sentence.length)/Math.max(1,snippets.length))-2;
 for(const {name,text} of snippets){
  if(!parts.length)parts.push(clip(text,space-name.length-4),'['+name+']');
  else parts.push(clip(name+' · '+text,space));
 }
 if(sentence)parts.push(sentence);
 return {back:parts.join('\n\n'),missing:sources.length-snippets.length};
}

export function bookCard(front:string,back:string,draft:ReadingDraft,deck:string,remote:boolean,now:number):Flashcard{
 const language=manualLanguages.find(lang=>lang===draft.language)??'other';
 // In the private edition the personal set is synchronized. Keep document
 // identifiers, original book title and source offsets on the device.
 const title=remote?deck:clip(clean(draft.title),256)||deck;
 const ref=!remote&&draft.documentId?
  readingSource(language,title,draft.documentId,draft.start,draft.quote):
  manualSource(language,title,front);
 return {...ref,id:newCardId(),front,back,deck,createdAt:now,due:now,interval:0,reviews:0};
}
