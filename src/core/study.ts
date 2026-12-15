import type {Direction,Flashcard,ManualLanguage,ProgressRow} from './flashcards';
import {schedule} from './flashcards';
import {commonOne} from './lexicon/commonOne';
import {commonTwo} from './lexicon/commonTwo';
import {commonThree} from './lexicon/commonThree';
import {modern} from './lexicon/modern';
import {ancient} from './lexicon/ancient';
import {drills} from './lexicon/drills';
import {syntax} from './lexicon/syntax';
import {frenchExtension} from './lexicon/french-extension';
import {germanExtension} from './lexicon/german-extension';
import {englishExtension} from './lexicon/english-extension';

export type StudyLanguage=Exclude<ManualLanguage,'ru'|'other'>;
export interface Lesson {
 code:string; language:StudyLanguage; grammar:boolean; title:string; level:number; items:[string,string][];
 kind?:typeof syntax[number]['kind'];
}
// Code + position identify saved items. Append new questions, never reorder or reuse a slot.
function lesson(code:string,language:StudyLanguage,grammar:boolean,title:string,lines:string):Lesson{
 const items=lines.trim().split('\n').map(line=>line.split('|') as [string,string]);
 return {code,language,grammar,title,items,level:1};
}
export const lessons:Lesson[]=[
 lesson('01','fr',false,'Français · 01',`
une question|вопрос
chercher|искать
déjà|уже
la réponse|ответ
comprendre|понимать
un livre|книга
lire|читать
souvent|часто
le temps|время
écrire|писать
demain|завтра
apprendre|учить, узнавать
ensemble|вместе
une idée|идея
expliquer|объяснять
pourtant|однако
choisir|выбирать
un exemple|пример
parfois|иногда
oublier|забывать`),
 lesson('02','de',false,'Deutsch · 01',`
die Frage|вопрос
suchen|искать
schon|уже
die Antwort|ответ
verstehen|понимать
das Buch|книга
lesen|читать
oft|часто
die Zeit|время
schreiben|писать
morgen|завтра
lernen|учиться, учить
zusammen|вместе
die Idee|идея
erklären|объяснять
trotzdem|тем не менее
wählen|выбирать
das Beispiel|пример
manchmal|иногда
vergessen|забывать`),
 lesson('03','en',false,'English · 01',`
a question|вопрос
to look for|искать
already|уже
an answer|ответ
to understand|понимать
a book|книга
to read|читать
often|часто
time|время
to write|писать
tomorrow|завтра
to learn|учиться, узнавать
together|вместе
an idea|идея
to explain|объяснять
however|однако
to choose|выбирать
an example|пример
sometimes|иногда
to forget|забывать`),
 lesson('04','la',false,'Latina · 01',`
liber, librī m.|книга
legō, legere|читать, собирать
verbum, -ī n.|слово
scrībō, scrībere|писать
tempus, temporis n.|время
homō, hominis m.|человек
sum, esse|быть
vīta, -ae f.|жизнь
quaerō, quaerere|искать, спрашивать
rēs, reī f.|вещь, дело
animus, -ī m.|дух, ум
videō, vidēre|видеть
lūx, lūcis f.|свет
dīcō, dīcere|говорить
nōmen, nōminis n.|имя
via, -ae f.|дорога, путь
audiō, audīre|слышать
ars, artis f.|искусство, умение
amō, amāre|любить
pāx, pācis f.|мир, покой`),
 lesson('05','grc',false,'Ἑλληνική · 01',`
ὁ λόγος|слово, речь, рассуждение
λέγω|говорю
ὁ ἄνθρωπος|человек
εἰμί|я есть, существую
ἡ ψυχή|душа
ὁ χρόνος|время
γράφω|пишу
τὸ βιβλίον|книга
λαμβάνω|беру, получаю
ἡ ἀλήθεια|истина
ἡ πόλις|город, государство
βλέπω|смотрю, вижу
ἡ φύσις|природа
λύω|развязываю, освобождаю
ἡ ὁδός|путь, дорога
ὁ νοῦς|ум, разум
ἀκούω|слышу
ἡ τέχνη|искусство, ремесло
τὸ ὄνομα|имя
ἡ σοφία|мудрость`),
 lesson('11','fr',true,'Fr · Présent',`
je ___ (être)|je suis
tu ___ (avoir)|tu as
nous ___ (aller)|nous allons
elle ___ (faire)|elle fait
vous ___ (dire)|vous dites
ils ___ (lire)|ils lisent
je ___ (prendre)|je prends
nous ___ (écrire)|nous écrivons
elles ___ (venir)|elles viennent
tu ___ (pouvoir)|tu peux`),
 lesson('12','de',true,'De · Präsens',`
ich ___ (sein)|ich bin
du ___ (haben)|du hast
er ___ (lesen)|er liest
wir ___ (gehen)|wir gehen
ihr ___ (sein)|ihr seid
du ___ (sprechen)|du sprichst
ich ___ (wissen)|ich weiß
er ___ (nehmen)|er nimmt
ihr ___ (sehen)|ihr seht
du ___ (fahren)|du fährst`),
 lesson('13','en',true,'En · Past simple',`
go → past simple|went
write → past simple|wrote
take → past simple|took
see → past simple|saw
think → past simple|thought
speak → past simple|spoke
find → past simple|found
choose → past simple|chose
know → past simple|knew
begin → past simple|began`),
 lesson('14','la',true,'La · Casūs',`
puella · gen. sg.|puellae
homō · gen. sg.|hominis
puella · acc. pl.|puellās
rēx · dat. sg.|rēgī
puella · abl. sg.|puellā
homō · nom. pl.|hominēs
rēx · gen. pl.|rēgum
puella · dat. pl.|puellīs
rēx · acc. sg.|rēgem
homō · abl. pl.|hominibus`),
 lesson('15','grc',true,'Grc · Πτώσεις',`
λόγος · gen. sg.|λόγου
ἄνθρωπος · dat. pl.|ἀνθρώποις
λόγος · acc. sg.|λόγον
ἄνθρωπος · gen. sg.|ἀνθρώπου
λόγος · dat. sg.|λόγῳ
ἄνθρωπος · nom. pl.|ἄνθρωποι
λόγος · voc. sg.|λόγε
ἄνθρωπος · acc. pl.|ἀνθρώπους
λόγος · gen. pl.|λόγων
ἄνθρωπος · dat. sg.|ἀνθρώπῳ`),
];

// The first digit of new codes identifies the language. Keep order stable.
export const tracks=['fr','de','en','la','grc'] as const;
const blocks=(table:string)=>table.trim().slice(1).split('\n#').map(block=>block.split('\n'));
for(const [i,language] of tracks.entries()){
 const classical=i>=3;
 const append=(key:string,name:string,level:number,grammar:boolean,items:Lesson['items'])=>{
  lessons.push({language,code:String(i+1)+key,level,grammar,items,title:language.toUpperCase()+' · '+name});
 };
 for(const table of [commonOne,commonTwo,commonThree,classical?ancient:modern]){
  for(const [title,...rows] of blocks(table)){
   const key=title.slice(0,2),n=Number(key);
   const first=n<=7||n===13||n===19||n===25||(!classical&&[20,21,22,26].includes(n));
   const second=n<=12||[14,16,20,21].includes(n)||(!classical&&n>=23);
   const level=first?1:second?2:3;
   const column=table===ancient?i-2:i+1;
   const items=rows.map((row):[string,string]=>{
    const cells=row.split('|');
    if(cells.length!==(table===ancient?3:table===modern?4:6))throw Error('Invalid vocabulary table '+key);
    return [cells[column],cells[0]];
   });
   append(key,title.slice(3),level,false,items);
  }
 }
 for(const [title,...rows] of blocks(drills)){
  if(!title.startsWith(language))continue;
  const key=title.slice(language.length,language.length+2),label=title.slice(language.length+3);
  append(key,label,Number(key)-30,true,rows.map(row=>{
   const [word,answer,...rest]=row.split(' ');
   if(rest.length)throw Error('Invalid drill '+row);
   return [word+' → '+label,answer];
  }));
 }
}
// Only parse headings at startup. Individual vocabulary lists are built
// on first use and cached for further searches and practice sessions.
function appendVocabulary(language:'fr'|'de'|'en',table:string){
 const prefix=String(tracks.indexOf(language)+1);
 for(const section of table.trim().slice(1).split('\n#')){
  const end=section.indexOf('\n'),key=section.slice(0,2);
  let items:Lesson['items']|undefined;
  lessons.push({language,level:Number(key)<44?1:Number(key)<60?2:3,grammar:false,
   code:prefix+key,title:language.toUpperCase()+' · '+section.slice(3,end),
   get items(){
    return items??=section.slice(end+1).split('\n').map(line=>line.split('|') as [string,string]);
   }});
 }
}
appendVocabulary('fr',frenchExtension);
appendVocabulary('de',germanExtension);
// The answer and the teaching note travel together when sharing a set.
for(const topic of syntax){
 const {language,level,kind}=topic;
 lessons.push({language,level,kind,grammar:true,code:(language==='fr'?'1':'2')+topic.key,
  title:language.toUpperCase()+' · '+topic.title,
  items:topic.rows.map(([prompt,answer,note])=>[prompt,answer+'\n\n'+note])});
}
appendVocabulary('en',englishExtension);
export const lessonId=(lesson:Lesson,index:number)=>
 'f1a5ca4d-0100-5000-8'+lesson.code.padStart(3,'0')+'-'+String(index+1).padStart(12,'0');
const byCode=new Map(lessons.map(l=>[l.code.padStart(3,'0'),l]));
function slot(id:string){
 const match=/^f1a5ca4d-0100-5000-8(\d{3})-(\d{12})$/.exec(id);
 if(!match)return;
 const lesson=byCode.get(match[1]),index=Number(match[2])-1;
 if(lesson&&lesson.items[index])return {lesson,index};
}
// Older sets let people replace the text while keeping the same ID. Only
// show authored explanations if they still describe the stored exercise.
export function authoredLesson(card:Flashcard){
 const found=slot(card.id);
 if(!found)return;
 const {lesson,index}=found,[front,back]=lesson.items[index];
 if(front===card.front&&back===card.back&&card.sourceId==='slovar:manual:'+lesson.language)return lesson;
}
export const isGrammar=(card:Flashcard|string)=>!!(typeof card==='string'?slot(card)?.lesson:authoredLesson(card))?.grammar;
// Inverting a gap would require reciting an arbitrary sentence from a single
// word. The plain-text marker also survives exports to a student's profile.
export const canReverse=(card:Flashcard)=>!card.front.includes('___')&&!isGrammar(card);
export function newToday(cards:Iterable<Flashcard>,now:number){
 const start=new Date(now).setHours(0,0,0,0);
 const end=new Date(now).setHours(24,0,0,0);
 let count=0;
 for(const c of cards)if(c.reviews&&c.createdAt>=start&&c.createdAt<end&&slot(c.id))count++;
 return count;
}

function lessonCard(lesson:Lesson,i:number,now:number):Flashcard{
 const [front,back]=lesson.items[i];
 return {
  id:lessonId(lesson,i),deck:lesson.title,sourceName:lesson.title,sourceId:'slovar:manual:'+lesson.language,
  heading:front,front,back,createdAt:now,due:now,interval:0,reviews:0,
 };
}
export function lessonCards(lesson:Lesson,now:number):Flashcard[]{
 return lesson.items.map((_,i)=>lessonCard(lesson,i,now));
}

export function restoreProgress([id,createdAt,due,interval,reviews,stats]:ProgressRow):Flashcard{
 const found=slot(id);
 if(!found||found.lesson.code.length!==3)throw Error('Unknown study card');
 return {...lessonCard(found.lesson,found.index,createdAt),due,interval,reviews,stats};
}

// A newly introduced word costs one daily slot across both directions.
// A first attempt on the other side is still new, never a due review.
export function dueBatch(cards:Flashcard[],now:number,limit=15,allowNew=5,direction:Direction='forward'){
 const eligible=cards.filter(c=>direction==='forward'||canReverse(c))
  .map(c=>({c,...schedule(c,direction)})).filter(item=>item.due<=now)
  .sort((a,b)=>a.due-b.due||a.c.createdAt-b.c.createdAt);
 const due=eligible.filter(item=>item.reviews).map(item=>item.c);
 const otherSide=eligible.filter(item=>!item.reviews&&item.c.reviews).map(item=>item.c);
 const fresh=eligible.filter(item=>!item.c.reviews).slice(0,Math.max(0,allowNew)).map(item=>item.c);
 return [...due,...[...otherSide,...fresh].slice(0,5)].slice(0,Math.max(0,limit));
}

export interface Session {
 queue:string[]; total:number; answered:number; missed:string[]; replay:boolean; hard?:number;
}
export function sessionFor(cards:Flashcard[]):Session{
 return {queue:cards.map(c=>c.id),total:cards.length,answered:0,missed:[],replay:false};
}
// One ungraded retrieval pass after the lesson. It never advances the interval.
export function advance(s:Session,id:string,miss:boolean,hard=false):Session{
 if(!s.queue.includes(id))throw Error('Card outside session');
 const queue=s.queue.filter(k=>k!==id);
 if(s.replay)return {...s,queue};
 const missed=miss?[...s.missed,id]:s.missed;
 const replay=!queue.length&&missed.length>0&&s.total>1;
 return {...s,...(hard&&!miss?{hard:(s.hard??0)+1}:{}),answered:s.answered+1,missed,replay,queue:replay?[...missed]:queue};
}

export function milestones(cards:Flashcard[]){
 const reviewed=cards.filter(c=>c.reviews);
 const days=new Set(reviewed.flatMap(c=>c.stats?.days.map(d=>d[0])??[]));
 return [
  {ru:'Первая страница',en:'First page',count:reviewed.length,goal:5,unit:['карточек','cards']},
  {ru:'Грамматик',en:'Grammarian',count:reviewed.filter(isGrammar).length,goal:10,unit:['упражнений','exercises']},
  {ru:'Ритм',en:'Rhythm',count:days.size,goal:7,unit:['дней занятий','study days']},
  {ru:'Первый том',en:'First volume',count:reviewed.length,goal:100,unit:['карточек','cards']},
 ];
}
