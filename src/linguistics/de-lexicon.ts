// Source spellings are retained. Trailing register labels only are ignored for lookup.
export type Collocation=[direction:'head'|'dep',relation:string,word:string,pos:string,prep:string,count:number];
export interface GermanLexicon {source:string;groups:string[][];collocations:Record<string,Collocation[]>;passive:Record<string,Record<string,number>>;sentences:number}
export type CompoundPart={lemma:string;surface:string;link:string};
export type CompoundCandidate=CompoundPart[];
export const lexicalKey=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('de');
export const memberKey=(s:string)=>lexicalKey(s.replace(/(?:\s+\([^()]+\))+$/u,''));
export function synonymIndex(groups:string[][]){
 const index=new Map<string,number[]>();
 groups.forEach((g,i)=>{for(const key of new Set(g.flatMap(w=>[lexicalKey(w),memberKey(w)]).filter(Boolean))){
   const old=index.get(key);if(old)old.push(i);else index.set(key,[i]);
 }});
 return index;
}
// Bounded noun decomposition using attested singular noun lemmas, plus common
// linking elements. This is a hypothesis, not a morphological/semantic proof.
export function splitCompound(word:string,nouns:Map<string,string>):CompoundCandidate[]{
 if(!/^\p{Lu}[\p{L}\p{M}]{7,59}$/u.test(word.normalize('NFC')))return [];
 const q=word.normalize('NFC'),lower=lexicalKey(q),length=lower.length;
 const links=['','s','es','n','en','er','e'];
 const results:CompoundCandidate[]=[];
 let steps=0;
 function visit(start:number,parts:CompoundPart[]){
   if(++steps>2500||results.length>=48||parts.length>=3)return;
   for(let end=length;end>=start+3;end--){
     const lemma=nouns.get(lower.slice(start,end));
     if(!lemma)continue;
     const surface=q.slice(start,end);
     if(end===length){
       if(parts.length)results.push([...parts,{lemma,surface,link:''}]);
       continue;
     }
     if(parts.length>=2)continue;
     for(const link of links){
       const at=end+link.length;
       if(length-at<3||lower.slice(end,at)!==link)continue;
       visit(at,[...parts,{lemma,surface,link:q.slice(end,at)}]);
     }
   }
 }
 visit(0,[]);
 return results.sort((a,b)=>a.length-b.length||a.reduce((n,p)=>n+p.link.length,0)-b.reduce((n,p)=>n+p.link.length,0)||b[0].surface.length-a[0].surface.length).slice(0,6);
}
