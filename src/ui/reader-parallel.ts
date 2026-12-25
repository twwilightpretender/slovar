import {bookLanguage, type ReaderLanguage} from '../linguistics/languages';
import {label} from './reader-appearance';
import {type ReaderDocument, textKey} from './reader-files';
import {readerStorage} from './reader-storage';
import './reader-parallel.css';

type Pair = {target:string;linked:boolean;shift:number;position:number};
type Reader = {
  panel:HTMLElement;page:HTMLElement;pdfHost:HTMLElement;quick:HTMLElement;words:RegExp;
  current:()=>ReaderDocument;
  documents:()=>ReaderDocument[];
  read:(doc:ReaderDocument)=>Promise<{state:Record<string,unknown>;text:string}>;
  importTranslation:(file:File)=>Promise<ReaderDocument|undefined>;
  layout:(change:()=>void,manual:boolean)=>void;
  lookup:(text:string,lang:ReaderLanguage)=>void;
  report:(message:string)=>void;
};

const group=(d:ReaderDocument)=>d.book?.id??d.id;
const title=(d:ReaderDocument)=>d.book?.title??d.title;
const storageKey=(id:string)=>'reader-parallel-v1:'+id;
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(x,max));
const button=(id:string,name:string,hint=name)=>{
  const el=document.createElement('button');
  el.id='reader-parallel'+id;el.type='button';el.className='chip';
  el.textContent=name;el.title=hint;el.setAttribute('aria-label',hint);
  return el;
};

function restore(id:string):Pair|undefined{
  try {
    const p=JSON.parse(readerStorage.getItem(storageKey(id))??'null');
    if(p&&typeof p.target==='string'&&p.target!==id&&typeof p.linked==='boolean'&&
        Number.isFinite(p.shift)&&Number.isFinite(p.position))return p;
  }catch{/* An invalid preference cannot prevent opening the original. */}
}

// A second text layer without another tree of per-word elements. Hit testing
// runs only on a click and searches the clicked word's immediate surroundings.
function wordAt(el:HTMLElement,event:MouseEvent,words:RegExp){
  const pos=document.caretPositionFromPoint(event.clientX,event.clientY);
  if(!pos||pos.offsetNode!==el.firstChild||!(pos.offsetNode instanceof Text))return;
  const start=Math.max(0,pos.offset-257);
  const local=pos.offsetNode.data.slice(start,pos.offset+257);
  for(const match of local.matchAll(words)){
    const a=match.index+start,b=a+match[0].length;
    if(a>pos.offset)break;
    if(b<pos.offset||match[0].length>256)continue;
    const r=document.createRange();
    r.setStart(pos.offsetNode,a);r.setEnd(pos.offsetNode,b);
    for(const box of r.getClientRects())if(event.clientX>=box.left&&event.clientX<=box.right&&
      event.clientY>=box.top&&event.clientY<=box.bottom)return match[0];
  }
}

export function attachParallel(reader:Reader){
  const {panel,page,pdfHost,quick,current,documents}=reader;
  const open=button('',label('Перевод','Translation'),label('Читать рядом с переводом','Read beside a translation'));
  open.hidden=true;open.setAttribute('aria-haspopup','dialog');
  panel.querySelector('#reader-desktop-tabs')!.append(open);
  const spread=document.createElement('div'),tools=document.createElement('div'),side=document.createElement('div');
  spread.id='reader-parallel-spread';tools.id='reader-parallel-tools';
  side.id='reader-parallel-page';side.tabIndex=0;
  side.setAttribute('role','region');side.setAttribute('aria-label',label('Текст перевода','Translation text'));
  tools.hidden=side.hidden=true;
  const section=document.createElement('select');
  section.id='reader-parallel-section';
  section.setAttribute('aria-label',label('Раздел перевода','Translation section'));
  const name=document.createElement('span'),before=button('-prev','‹',label('Назад в переводе','Previous translation section')),
    after=button('-next','›',label('Дальше в переводе','Next translation section'));
  const follow=button('-link',label('Вместе','Linked'),label('Прокручивать перевод вслед за оригиналом','Scroll translation with the original'));
  const reset=button('-reset','↺',label('Совместить по доле прочитанного','Reset to relative reading position'));
  const close=button('-close','×',label('Скрыть перевод','Hide translation'));
  tools.append(name,before,section,after,follow,reset,close);
  quick.before(spread);spread.append(quick,page,pdfHost,tools,side);

  const dialog=document.createElement('dialog'),head=document.createElement('header'),heading=document.createElement('h3');
  dialog.className='reader-book-dialog';dialog.id='reader-parallel-dialog';
  heading.id='reader-parallel-heading';heading.textContent=label('Параллельное чтение','Parallel reading');
  dialog.setAttribute('aria-labelledby',heading.id);
  const dismiss=button('-cancel',label('Закрыть','Close'));dismiss.onclick=()=>dialog.close();
  head.append(heading,dismiss);
  const intro=document.createElement('p'),instructions=document.createElement('p');
  const picker=document.createElement('input');picker.type='file';picker.hidden=true;picker.accept='.txt,.epub,.pdf';
  const add=button('-add',label('Открыть файл перевода…','Open translation file…'));
  const choices=document.createElement('div');choices.id='reader-parallel-choices';
  instructions.textContent=label('Выберите перевод из библиотеки или откройте TXT, EPUB или PDF с текстом. Для скана сначала сохраните результат распознавания в отдельную вкладку.',
    'Select a translation from your library or open a TXT, EPUB or PDF with text. For scans, open recognized text in a separate tab first.');
  const tip=document.createElement('small');
  tip.textContent=label('В режиме «Вместе» перевод следует за оригиналом по доле прочитанного. Прокрутите перевод вручную, чтобы совместить нужные места. Для независимого чтения отключите «Вместе».',
    'In linked mode the translation follows your reading progress. Scroll the translation manually to adjust alignment. Turn off Linked to scroll independently.');
  dialog.append(head,intro,instructions,add,picker,choices,tip);panel.append(dialog);

  let owner='',pair:Pair|undefined,sections:ReaderDocument[]=[],index=-1;
  let generation=0,expected=0,saveTimer=0,frame=0,clickTimer=0;
  let pending='',desired=0,lang:ReaderLanguage='none',dirty=false;

  function save(){
    clearTimeout(saveTimer);
    if(!dirty||!owner)return;
    try{
      if(pair)readerStorage.setItem(storageKey(owner),JSON.stringify(pair));
      else readerStorage.removeItem(storageKey(owner));
      dirty=false;
    }catch{reader.report(label('Не удалось сохранить настройки перевода.','Could not save translation settings.'));}
  }
  function remember(){
    dirty=true;clearTimeout(saveTimer);saveTimer=window.setTimeout(save,160);
  }
  window.addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});

  // Coordinates use section units, not screen pixels. A manual adjustment
  // shifts the translation relative to the original until the reader resets it.
  function progress(){
    const book=current().book,source=pdfHost.hidden?page:pdfHost;
    const fraction=source.scrollTop/Math.max(1,source.scrollHeight-source.clientHeight);
    return ((book?.number??1)-1+Math.min(fraction,.999999))/(book?.total??1)*sections.length;
  }
  function showPosition(){
    if(index<0||!side.clientHeight)return;
    side.scrollTop=clamp(desired-index,0,1)*Math.max(0,side.scrollHeight-side.clientHeight);
    expected=side.scrollTop;
  }
  async function display(position:number){
    if(!pair||!sections.length)return;
    desired=clamp(position,0,sections.length);
    const i=Math.min(sections.length-1,Math.floor(desired)),doc=sections[i];
    if(pending===doc.id)return;
    const request=++generation;
    pending='';
    if(i===index){
      // A quick return can cancel an in-flight IndexedDB read before it paints.
      if(side.hasAttribute('aria-busy')){
        side.removeAttribute('aria-busy');section.value=String(i);
      }
      showPosition();return;
    }
    pending=doc.id;
    clearTimeout(clickTimer);side.setAttribute('aria-busy','true');
    try{
      const {state,text}=await reader.read(doc);
      if(generation!==request)return;
      lang=bookLanguage(typeof state.classical==='string'?state.classical:
        state.english?'en':state.german?'de':state.french?'fr':undefined);
      // Russian is useful to speech engines even without a morphology profile.
      const sample=text.slice(0,1024),cyrillic=(sample.match(/\p{Script=Cyrillic}/gu)?.length??0)>(sample.match(/\p{Script=Latin}/gu)?.length??0);
      if(cyrillic)lang='none';
      side.lang=lang==='none'?(doc.book?.language||(cyrillic?'ru':'')):lang;
      side.textContent=text;
      if(!text.trim())side.dataset.empty=label('В этом разделе нет текста. Для скана откройте распознанный текст.','No text here. For a scan, open its recognized text.');
      else delete side.dataset.empty;
    }catch{
      if(generation!==request)return;
      side.textContent='';side.dataset.empty=label('Не удалось открыть раздел перевода.','Cannot open translation section.');
    }
    if(generation!==request)return;
    pending='';index=i;
    section.value=String(i);section.title=section.selectedOptions[0]?.text??'';
    before.disabled=i===0;after.disabled=i===sections.length-1;
    side.removeAttribute('aria-busy');showPosition();
  }
  function sync(){
    if(!pair||frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(pair&&side.clientHeight)void display(pair.linked?progress()+pair.shift:pair.position);
    });
  }
  function adjust(position:number){
    if(!pair)return;
    desired=pair.position=position;pair.shift=position-progress();remember();
  }
  function move(i:number){
    if(i>=0&&i<sections.length){adjust(i);void display(i);}
  }
  before.onclick=()=>move(index-1);after.onclick=()=>move(index+1);
  section.onchange=()=>move(Number(section.value));
  for(const source of [page,pdfHost]){
    source.addEventListener('scroll',()=>{if(pair?.linked)sync();});
    new ResizeObserver(sync).observe(source);
  }
  new ResizeObserver(sync).observe(side);
  side.onscroll=()=>{
    if(!pair||pending||index<0||!side.clientHeight||Math.abs(side.scrollTop-expected)<.5)return;
    const fraction=side.scrollTop/Math.max(1,side.scrollHeight-side.clientHeight);
    expected=side.scrollTop;adjust(index+Math.min(fraction,.999999));
  };
  function linked(){
    follow.setAttribute('aria-pressed',String(!!pair?.linked));
    follow.textContent=pair?.linked?label('Вместе','Linked'):label('Отдельно','Unlinked');
    reset.hidden=!pair?.linked;
  }
  follow.onclick=()=>{
    if(!pair)return;
    adjust(desired);pair.linked=!pair.linked;linked();
  };
  reset.onclick=()=>{if(pair){pair.shift=0;remember();sync();}};

  function mount(source:string,next:Pair|undefined,manual=false){
    save();
    generation++;index=-1;pending='';expected=0;desired=0;
    clearTimeout(clickTimer);
    owner=source;pair=next;dirty=false;
    sections=next?documents().filter(d=>group(d)===next.target).sort((a,b)=>(a.book?.number??1)-(b.book?.number??1)):[];
    if(!sections.length)pair=undefined;
    section.replaceChildren();
    if(pair){
      name.textContent=name.title=title(sections[0]);
      for(const [i,d] of sections.entries()){
        const b=d.book;
        section.add(new Option(b?(i+1)+' · '+b.chapter+(b.totalParts>1?' · '+b.part+'/'+b.totalParts:''):d.title,String(i)));
      }
      before.hidden=after.hidden=section.hidden=sections.length<2;
      before.disabled=after.disabled=true;
      linked();
    }
    side.textContent='';side.lang='';side.removeAttribute('aria-busy');delete side.dataset.empty;
    reader.layout(()=>{
      spread.toggleAttribute('data-open',!!pair);
      tools.hidden=side.hidden=!pair;
      open.setAttribute('aria-expanded',String(!!pair));
    },manual);
    sync();
  }
  function choose(target:string){
    mount(group(current()),{target,linked:true,shift:0,position:0},true);remember();save();
    side.focus({preventScroll:true});
  }
  close.onclick=()=>{mount(group(current()),undefined,true);remember();save();open.focus({preventScroll:true});};
  add.onclick=()=>picker.click();
  picker.onchange=async()=>{
    const file=picker.files?.[0];picker.value='';
    if(!file)return;
    dialog.close();
    try{
      const imported=await reader.importTranslation(file);
      if(imported)choose(group(imported));
    }catch{reader.report(label('Не удалось открыть файл перевода.','Could not open translation file.'));}
  };
  dialog.onclose=()=>{if(!dialog.open){choices.replaceChildren();intro.textContent='';}};
  open.onclick=()=>{
    const doc=current(),source=group(doc),seen=new Set([source]);
    choices.replaceChildren();intro.textContent=label('Оригинал · ','Original · ')+title(doc);
    for(const d of documents()){
      const id=group(d);
      if(seen.has(id)||(!d.book&&!readerStorage.getItem(textKey(d.id))?.trim()))continue;
      seen.add(id);
      const item=document.createElement('button');item.type='button';item.className='reader-book-result';
      const text=document.createElement('strong'),meta=document.createElement('small');
      text.textContent=title(d);meta.textContent=[d.book?.format?.toUpperCase()??'TXT',d.author,d.book?.language].filter(Boolean).join(' · ');
      if(id===pair?.target)item.setAttribute('aria-current','true');
      item.append(text,meta);item.onclick=()=>{dialog.close();if(pair?.target!==id)choose(id);};
      choices.append(item);
    }
    dialog.showModal();
  };
  side.onclick=e=>{
    clearTimeout(clickTimer);
    if(e.detail>1||e.ctrlKey||e.altKey||e.shiftKey||e.metaKey||window.getSelection()?.toString())return;
    const word=wordAt(side,e,reader.words);
    if(word)clickTimer=window.setTimeout(()=>{if(!window.getSelection()?.toString()&&side.clientHeight)reader.lookup(word,lang);},300);
  };
  side.onkeydown=e=>{
    if(e.key!=='Enter')return;
    const s=window.getSelection(),text=s?.toString().trim();
    if(text&&text.length<=256&&side.contains(s!.anchorNode)&&side.contains(s!.focusNode))reader.lookup(text,lang);
  };
  return {
    active:()=>!!pair,
    pairWith(id:string){
      if(id===group(current())||!reader.documents().some(d=>group(d)===id))return false;
      if(pair?.target!==id)choose(id);
      return true;
    },
    refresh(editing:boolean){
      open.hidden=editing;
      const source=editing?'':group(current());
      if(source!==owner)mount(source,source?restore(source):undefined);
      else sync();
    },
    busy(value:boolean){tools.inert=side.inert=value;},
    forget(doc:ReaderDocument){
      const id=group(doc);
      try{
        readerStorage.removeItem(storageKey(id));
        if(pair?.target===id){mount(owner,undefined);remember();save();}
        // Other originals can reference the same translation.
        const prefix=storageKey('');
        for(const key of readerStorage.keys()){
          if(key.startsWith(prefix)&&restore(key.slice(prefix.length))?.target===id)readerStorage.removeItem(key);
        }
      }catch{/* Missing targets are also ignored on the next launch. */}
    }
  };
}
