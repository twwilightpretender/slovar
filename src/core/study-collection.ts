import {manualLanguage,type Flashcard} from './flashcards';
import {isGrammar} from './study';

type Pair=[ru:string,en:string];
export type Volume={title:Pair;task:Pair;count:number|null;goal:number};
// The collection is a view of actual work. Repeating an ungraded exercise,
// flipping a card or opening a dialog never awards anything. Undo is automatic.
export function studyCollection(cards:Flashcard[],notes:number|null,privateProfile=false):Volume[]{
 let reviewed=0,grammar=0,personal=0,returning=0,both=0;
 const languages=new Set<string>(),days=new Set<string>(),sources=new Set<string>();
 for(const c of cards){
  if(!c.reviews)continue;
  reviewed++;
  if(isGrammar(c.id))grammar++;
  if(!c.id.startsWith('f1a5ca4d-0100-5000-8'))personal++;
  const lang=manualLanguage(c.sourceId);
  if(!lang)sources.add(JSON.stringify([c.sourceId,c.heading,c.entryId]));
  if(lang&&lang!=='other')languages.add(lang);
  if(c.memory?.[0]&&c.memory[1])both++;
  if((c.stats?.days.length??0)>1)returning++;
  for(const [day] of c.stats?.days??[])days.add(day);
 }
 return [
  {title:['Перо','Quill'],task:['Оцени первую карточку','Rate your first card'],count:reviewed,goal:1},
  {title:['Первая страница','First page'],task:['Позанимайся с пятью разными карточками','Study five different cards'],count:reviewed,goal:5},
  {title:['На полях','Marginalia'],task:['Сохрани заметку в читалке','Save a note in the reader'],count:notes,goal:1},
  {title:['Личная тетрадь','Notebook'],task:['Повтори три свои карточки','Study three cards of your own'],count:personal,goal:3},
  {title:['Лексикограф','Lexicographer'],task:['Оцени карточки из пяти словарных статей','Rate five cards from dictionary entries'],count:sources.size,goal:5},
  {title:['Грамматик','Grammarian'],task:['Реши десять разных упражнений на формы слов','Study ten different grammar cards'],count:grammar,goal:10},
  {title:['Два языка','Two languages'],task:['Оцени карточки с пометами двух разных языков','Study cards labelled with two different languages'],count:languages.size,goal:2},
  privateProfile?
   {title:['Переплёт','Bookbinding'],task:['Оцени тридцать разных карточек','Rate thirty different cards'],count:reviewed,goal:30}:
   {title:['Зеркало','Mirror'],task:['Оцени пять слов в обоих направлениях','Rate five words in both directions'],count:both,goal:5},
  {title:['Второе чтение','Second reading'],task:['Вернись к десяти карточкам в другой день','Return to ten cards on a different day'],count:returning,goal:10},
  {title:['Ритм','Rhythm'],task:['Занимайся семь дней в любом темпе','Study on seven days, at your own pace'],count:days.size,goal:7},
  {title:['Первый том','First volume'],task:['Оцени сто разных карточек','Rate a hundred different cards'],count:reviewed,goal:100},
  {title:['Большая библиотека','Grand library'],task:['Оцени пятьсот разных карточек','Rate five hundred different cards'],count:reviewed,goal:500},
 ];
}
export const collected=(v:Volume)=>v.count!==null&&v.count>=v.goal;
