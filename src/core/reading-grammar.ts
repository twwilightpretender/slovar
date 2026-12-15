// These are recognition patterns for a small authored set, not a syntax tree.
// Keep offsets in the original UTF-16 text, even for elided and decomposed words.
type Span={start:number;end:number};
type Token=Span & {key:string;capitalized:boolean};
export type Construction={rule:keyof typeof rules;parts:Span[]};

export const rules={
  'ne … que':{
    ru:'Ограничение «только». Ne стоит перед глаголом, а que вводит то, чем ограничено действие.',
    en:'This means “only”. Put ne before the verb and que before the element being singled out.',
    example:'Elle ne lit que des romans.',
  },
  'dans la mesure où':{
    ru:'Вводит условие или указывает, в какой мере верно главное утверждение. Обычно далее идёт изъявительное наклонение.',
    en:'This introduces a condition or limits the extent of a claim. The following clause usually takes the indicative.',
    example:'Je vous aide dans la mesure où je le peux.',
  },
  'pour autant que':{
    ru:'Уточняет условие или предел уверенности говорящего. Часто употребляется с сослагательным наклонением.',
    en:'This gives a condition or limits how certain the speaker is. It often takes the subjunctive.',
    example:'Pour autant que je sache, le musée est ouvert.',
  },
  'weder … noch':{
    ru:'Парный союз «ни … ни» связывает однородные члены. Дополнительное отрицание nicht обычно не нужно.',
    en:'This pairs two alternatives as “neither … nor”. An extra nicht is usually unnecessary.',
    example:'Er trinkt weder Tee noch Kaffee.',
  },
  'es geht um':{
    ru:'Оборот называет предмет разговора. После um используется винительный падеж.',
    en:'This introduces the topic under discussion. The object of um takes the accusative.',
    example:'Es geht um den letzten Abschnitt.',
  },
  'sofern':{
    ru:'Вводит условие «при условии, что». В полной придаточной части спрягаемый глагол стоит в конце.',
    en:'This means “provided that”. In a full subordinate clause, the finite verb goes at the end.',
    example:'Ich komme, sofern ich Zeit habe.',
  },
} as const;

// Only license a restrictive reading with a familiar verb group and a
// plausible focus. This excludes pas, jamais, indirect questions, comparisons
// and verb + complement clauses without searching for a later que.
const vocabulary=(text:string)=>new Set(text.trim().split(/\s+/u));
const clitics=vocabulary("me te se le la les lui leur nous vous y en m' t' s' l'");
const finite=vocabulary(`
  ai as a avons avez ont avait avais avaient suis es est sommes êtes sont était étaient
  lis lit lisons lisez lisent lisait lisais lisaient vois voit voyons voyez voient
  fais fait font peux peut pouvons peuvent veux veut voulons veulent mange mangent
  bois boit parle parlent cherche trouve reste restent prend prends vient va connaît
  connais dure porte coûte compte écrit écoute regarde`);
const modifiers=vocabulary(`
  encore vraiment finalement souvent alors toujours lu vu fait pris mangé trouvé écrit
  dit entendu lire voir faire écrire parler être avoir dire trouver prendre`);
const focus=vocabulary(`
  le la les l' du des de d' un une deux trois quatre cinq six sept huit neuf dix mon ma
  mes son sa ses ton ta tes nos vos leurs ce cette ces ça cela ceux celles moi toi lui eux
  nous vous à en sur dans par pour avec ici là demain aujourd' maintenant rarement peu
  lire rire parler dormir commencer répéter passer`);
const subject=vocabulary("je j' tu il elle on nous vous ils elles ce c' ça cela le la les l' un une mes son sa ses cette ces notre votre leur");
const accusative=vocabulary(`
  den die das ein eine einen diesen diese dieses unser unsere unseren meine meinen
  seine seinen ihre ihren`);
const personal=vocabulary('mich dich ihn sie uns euch');

function restriction(words:Token[],start:number,stop:number){
  const next=words[stop+1]?.key;
  if(!next||(!focus.has(next)&&!/^\d+$/u.test(next)))return false;
  let verb=start;
  while(verb<stop&&clitics.has(words[verb].key))verb++;
  if(verb===stop||!finite.has(words[verb].key)||stop-verb>4)return false;
  return words.slice(verb+1,stop).every(w=>modifiers.has(w.key));
}

function recognize(words:Token[],i:number,language:string):Construction|undefined{
  const at=(d:number)=>words[i+d]?.key??'';
  const span=(a:number,b=a)=>({start:words[i+a].start,end:words[i+b].end});
  const fixed=(rule:Construction['rule'],last:number)=>({rule,parts:[span(0,last)]});
  if(language==='fr'){
    if(at(0)==='dans'&&at(1)==='la'&&at(2)==='mesure'&&at(3)==='où'&&subject.has(at(4))&&at(5))
      return fixed('dans la mesure où',3);
    if(at(0)==='pour'&&at(1)==='autant'&&(at(2)==='que'||at(2)==="qu'")&&subject.has(at(3))&&at(4))
      return fixed('pour autant que',2);
    if(at(0)!=='ne'&&at(0)!=="n'")return;
    for(let d=2;d<=8&&at(d);d++){
      if(at(d)!=='que'&&at(d)!=="qu'")continue;
      if(restriction(words,i+1,i+d))
        return {rule:'ne … que',parts:[span(0),span(d)]};
      return;
    }
  }else if(language==='de'){
    if(at(0)==='weder'){
      for(let d=1;d<=8&&at(d);d++){
        if(at(d)==='weder'||at(d)==='nicht'||at(d)==='oder')return;
        if(at(d)==='noch')return d>1&&at(d+1)?{rule:'weder … noch',parts:[span(0),span(d)]}:undefined;
      }
    }
    if(at(0)==='es'&&at(1)==='geht'&&at(2)==='um'){
      if(!personal.has(at(3))&&!(accusative.has(at(3))&&at(4))&&!words[i+3]?.capitalized)return;
      if(words.slice(i+3,i+10).some(w=>/^(?:ecke|kurve|herum|uhr|los|weiter)$/u.test(w.key)))return;
      return fixed('es geht um',2);
    }
    if(at(0)==='sofern'&&(/^(?:möglich|nötig|erforderlich|verfügbar)$/u.test(at(1))||
      (at(2)&&/^(?:ich|du|er|sie|es|wir|ihr|man|das|dies|der|die|ein|eine|keine|alle|sich)$/u.test(at(1)))))
      return fixed('sofern',0);
  }
}

// A line wrap in a PDF is allowed. Punctuation and paragraph breaks end the
// candidate, so neither half can attach to a token in the next clause.
export function constructions(text:string,language:string,base=0){
  const found:Construction[]=[];
  if(language!=='fr'&&language!=='de')return found;
  let clause:Token[]=[];
  function finish(){
    for(let i=0;i<clause.length;i++){
      const hit=recognize(clause,i,language);
      if(hit)found.push(hit);
    }
    clause=[];
  }
  let end=0;
  for(const token of text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’‘ʼ](?=\p{L}))?/gu)){
    if(clause.length&&/\S|\n\s*\n/u.test(text.slice(end,token.index)))finish();
    end=token.index+token[0].length;
    clause.push({capitalized:/^\p{Lu}/u.test(token[0]),key:token[0].normalize('NFC').toLowerCase().replace(/[’‘ʼ]/u,"'"),start:base+token.index,end:base+end});
  }
  finish();
  return found;
}

export function constructionAt(text:string,language:string,start:number,end=start+1){
  if(start<0||end<=start||end-start>512||end>text.length)return;
  const from=Math.max(0,start-256);
  const hits=constructions(text.slice(from,end+256),language,from)
    .filter(hit=>hit.parts.some(p=>start<p.end&&p.start<end));
  return hits.length===1?hits[0]:undefined;
}

// Keep the first marker of a pair as a cue, and leave all other occurrences
// (including a later relative que) untouched. The full span remains the anchor.
export function grammarCloze(text:string,hit:Construction,english=false){
  const first=hit.parts[0],last=hit.parts[hit.parts.length-1];
  const quote=text.slice(first.start,last.end),missing=text.slice(last.start,last.end);
  const limit=124;
  const left=text.slice(Math.max(0,last.start-limit-1),last.start);
  const right=text.slice(last.end,last.end+limit+1);
  const start=/.*(?:[.!?…][»”"]?(?=\s)|\n\s*\n)/su.exec(left)?.[0].length??0;
  const stop=/(?:[.!?…][»”"]?(?=\s|$)|\n\s*\n)/u.exec(right);
  const before=start?left.slice(start):left.length>limit?'…'+left.replace(/^\S*/u,''):left;
  const after=stop?right.slice(0,stop.index+stop[0].length):right.length>limit?right.replace(/\S*$/u,'')+'…':right;
  const prompt=(before+'___'+after).trim().replace(/\s+/gu,' ');
  const info=rules[hit.rule];
  const answer=missing.replace(/\s+/gu,' ')+'\n\n'+(english?info.en:info.ru)+' '+info.example;
  if(prompt.length>256||answer.length>1200||quote.length>512||!/[\p{L}\p{N}]/u.test(prompt))return;
  return {quote,start:first.start,prompt,answer};
}
