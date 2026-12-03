import type {Reader} from '../readers/types';
import type {ThematicHit} from '../core/protocol';
import {plainFast} from '../core/fold';

// The DSL conversion has numbered topic articles, alias headings "link-N",
// and lexical entries containing explicit links to those articles.
// Do not treat references in the text as inferred synonymy.
const topicPattern=/^(\d+\.\d+)\s+\S/u;
const aliasPattern=/^link-\d+$/u;
const norm=(s:string)=>s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de');
export interface DornseiffCatalog {
  reader:Reader;
  topics:Map<string,number>;
  links:Map<string,number>;
  words:Map<string,number[]>;
}
export function dornseiffCatalog(reader:Reader):DornseiffCatalog|undefined{
  const topics=new Map<string,number>(),bodyTopics=new Map<number,number>();
  for(let i=0;i<reader.headwords.length;i++){
    const m=reader.headwords[i].match(topicPattern);
    if(m){topics.set(m[1],i);bodyTopics.set(reader.bodyId?.(i)??i,i);}
  }
  if(!topics.size)return;
  const links=new Map<string,number>(),words=new Map<string,number[]>();
  for(let i=0;i<reader.headwords.length;i++){
    const h=reader.headwords[i];
    if(aliasPattern.test(h)){
      const topic=bodyTopics.get(reader.bodyId?.(i)??i);
      if(topic!==undefined)links.set(h,topic);
    }else if(!topicPattern.test(h)){
      const key=norm(h),list=words.get(key);
      if(list)list.push(i);else words.set(key,[i]);
    }
  }
  // Other editions/conversions can still use the existing generic index.
  if(!links.size)return;
  return {reader,topics,links,words};
}
async function body(reader:Reader,i:number){
  return reader.text?reader.text(i):plainFast(await reader.read(i));
}
export async function searchDornseiff(c:DornseiffCatalog,q:string,generation:number,sourceId:string,current:()=>boolean):Promise<ThematicHit[]>{
  const hits:ThematicHit[]=[],seen=new Set<number>();
  const add=(entry:number,reference:string)=>{
    if(seen.has(entry))return;seen.add(entry);
    hits.push({generation,sourceId,entry,heading:c.reader.headwords[entry],kind:'dornseiff',
      snippet:{before:'',match:q.trim(),after:reference?' · '+reference:''}});
  };
  const query=q.trim(),direct=c.topics.get(query)??c.topics.get(query.match(topicPattern)?.[1]??'');
  if(direct!==undefined&&(query===c.reader.headwords[direct]||query===query.match(/^\d+\.\d+$/)?.[0])){
    add(direct,'Тематическая статья');return hits;
  }
  const exact=(c.words.get(norm(query))??[]).filter(i=>c.reader.headwords[i].normalize('NFC')===query.normalize('NFC'));
  const entries=exact.length?exact:c.words.get(norm(query))??[];
  for(const entry of entries){
    if(!current())return [];
    const text=await body(c.reader,entry);
    if(!current())return [];
    for(const line of text.split(/\r?\n/u)){
      const m=line.trim().match(/^(?:<<)?(link-\d+)(?:>>)?\s+(\d+\.\d+)\s+(.+)$/u);
      if(!m)continue;
      const topic=c.links.get(m[1]);
      if(topic!==undefined&&c.topics.get(m[2])===topic)add(topic,'Ссылка в указателе Dornseiff');
    }
  }
  return current()?hits:[];
}
export async function openDornseiff(c:DornseiffCatalog,entry:number){
  const heading=c.reader.headwords[entry],number=heading?.match(topicPattern)?.[1];
  if(!number||c.topics.get(number)!==entry)return null;
  const text=(await body(c.reader,entry)).trim();
  return {heading,text,kind:'dornseiff' as const};
}
