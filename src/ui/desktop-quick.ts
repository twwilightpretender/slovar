import type {DesktopLookup} from './desktop-find';
import {uiEnglish} from './locale';
import './desktop-quick.css';

type Entry={source:string;heading:string;text:string};
type QuickState={hotkey:boolean;doubleCopy:boolean;mac:boolean;supported:boolean;error:string};
type QuickFlags=Partial<Pick<QuickState,'hotkey'|'doubleCopy'>&{english:boolean}>;
interface QuickApi {
 state():Promise<QuickState>;
 configure(patch:QuickFlags):Promise<QuickState>;
 open():Promise<void>;
 select?(callback:(id:number,index:number)=>void):void;
 listen(callback:(id:number,word:string)=>void):void;
 reply(id:number,entries:Entry[]|null|false):void;
}
declare global { interface Window { platinumQuick?:QuickApi } }

export function installDesktopQuick(lookup:DesktopLookup,open:(action:()=>Promise<void>)=>void){
 const api=window.platinumQuick;
 if(!api)return;
 let last=0;
 let hits:(()=>Promise<void>)[]=[];
 api.select?.((id,index)=>{if(id===last&&Number.isInteger(index)&&hits[index])open(hits[index]);});
 api.listen(async(id,word)=>{
  last=id;hits=[];
  try{
   const rows=await lookup(word);
   if(last!==id)return;
   hits=rows?.slice(0,16).map(entry=>entry.open)??[];
   api.reply(id,rows?.slice(0,16).map(entry=>({
    source:entry.source.slice(0,150),heading:entry.heading.slice(0,120),text:entry.text.slice(0,2500)
   }))??null);
  }catch{if(last===id)api.reply(id,false);}
 });
 const settings=document.querySelector<HTMLDialogElement>('#settings');
 if(!settings)return;
 const say=(ru:string,en:string)=>uiEnglish()?en:ru;
 const section=document.createElement('section');
 section.id='desktop-quick';section.dataset.settings='dictionaries';
 const heading=document.createElement('h3');
 heading.textContent=say('Мини-словарь','Mini dictionary');
 section.append(heading);
 function row(id:string,label:string,hint:string){
  const wrapper=document.createElement('div'),text=document.createElement('span');
  const help=document.createElement('small'),button=document.createElement('button');
  wrapper.className='srow';text.textContent=label;text.id=id+'-label';
  help.textContent=hint;help.id=id+'-hint';text.append(help);
  button.id=id;button.type='button';button.className='chip';
  button.setAttribute('aria-describedby',help.id);
  wrapper.append(text,button);section.append(wrapper);
  return {wrapper,button,help};
 }
 const manual=row('quick-open',say('Поверх окон','Floating window'),
  say('Введите слово и закрепите окно рядом с книгой.','Type a word and pin the window next to your book.'));
 manual.button.textContent=say('Открыть','Open');
 manual.button.setAttribute('aria-label',say('Открыть мини-словарь','Open mini dictionary'));
 manual.button.onclick=()=>void api.open();
 const shortcut=row('quick-hotkey',say('Перевести выделенное','Look up a selection'),'');
 const copy=row('quick-double-copy',say('Двойное копирование','Double copy'),'');
 const notice=document.createElement('p');notice.setAttribute('role','status');
 section.append(notice);
 settings.querySelector('section[data-settings=dictionaries]')?.after(section);
 let changing=false;
 function render(state:QuickState){
  const hotkey=state.mac?'⌘ + ⌥ + K':'Ctrl + Alt + K';
  shortcut.help.textContent=hotkey+' · '+say('В других программах до закрытия Platinum.','In other apps until you close Platinum.')+
    (state.mac?say(' На Mac нужен «Универсальный доступ».',' On Mac, Accessibility access is required.'):'');
  copy.help.textContent=(state.mac?'⌘ + C':'Ctrl + C')+' × 2 · '+say(
    'Скопируйте слово дважды за секунду. До закрытия Platinum новые копии проверяются локально, без сохранения истории.',
    'Copy a word twice within one second. While enabled, new copies are checked locally without saving a history.');
  copy.wrapper.hidden=!state.supported;
  for(const [button,on] of [[shortcut.button,state.hotkey],[copy.button,state.doubleCopy]] as const){
   button.textContent=on?say('Вкл.','On'):say('Выкл.','Off');
   button.setAttribute('aria-pressed',String(on));
   button.setAttribute('aria-label',button===shortcut.button?say('Перевести выделенное','Look up a selection'):say('Двойное копирование','Double copy'));
   button.disabled=false;
  }
  notice.textContent=state.error==='conflict'?say('Клавиши уже заняты или недоступны.','Shortcut unavailable or already registered.'):
    state.error==='access'?say('Разрешите Platinum Dict доступ в разделе «Конфиденциальность и безопасность» → «Универсальный доступ».','Allow Platinum Dict under Privacy & Security → Accessibility.'):
    state.error==='counter'?say('Двойное копирование недоступно.','Double copy is unavailable.'):'';
 }
 async function refresh(patch?:QuickFlags){
  if(changing||!api)return;
  changing=true;
  shortcut.button.disabled=copy.button.disabled=true;
  try{render(await (patch?api.configure(patch):api.state()));}
  catch{notice.textContent=say('Настройки временно недоступны.','Settings temporarily unavailable.');}
  finally{changing=false;}
 }
 shortcut.button.onclick=()=>void refresh({hotkey:shortcut.button.getAttribute('aria-pressed')!=='true'});
 copy.button.onclick=()=>void refresh({doubleCopy:copy.button.getAttribute('aria-pressed')!=='true'});
 new MutationObserver(()=>{if(settings.open)void refresh();}).observe(settings,{attributes:true,attributeFilter:['open']});
 void refresh().then(()=>api.configure({english:uiEnglish()})).catch(()=>{});
}
