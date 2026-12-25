import {label} from './reader-appearance';
import {defaultLibrary,textKey,type ReaderDocument,type ReaderLibrary} from './reader-files';
import {readerStorage} from './reader-storage';
import './reader-desktop-tabs.css';

// A tab points to the last section viewed in that book. Only the active
// section has a mounted reader, a text layer and (if applicable) a PDF worker.
const key='reader-desktop-tabs-v1';
const group=(doc:ReaderDocument)=>doc.book?.id??doc.id;
const title=(doc:ReaderDocument)=>doc.book?.title??doc.title;
const button=(caption:string,hint:string)=>{
  const el=document.createElement('button');
  el.type='button';el.textContent=caption;el.title=hint;el.setAttribute('aria-label',hint);
  return el;
};

export function attachDesktopTabs(panel:HTMLElement,library:()=>ReaderLibrary,
    navigate:(id:string)=>Promise<boolean>,openFile:()=>void){
  const row=document.createElement('div'),strip=document.createElement('div');
  row.id='reader-desktop-tabs';row.hidden=true;
  const open=button('+',label('Открыть файл в новой вкладке','Open a file in a new tab'));
  open.id='reader-tab-open';open.onclick=openFile;
  strip.setAttribute('role','tablist');
  strip.setAttribute('aria-label',label('Открытые книги','Open books'));
  row.append(strip,open);
  panel.querySelector('.reader-title-row')!.after(row);

  let ids:string[]=[];
  try{
    const saved:unknown=JSON.parse(readerStorage.getItem(key)??'[]');
    if(Array.isArray(saved))ids=saved.filter((id):id is string=>typeof id==='string');
  }catch{/* The active library and reading positions are kept separately. */}

  function selected(){
    return strip.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]');
  }
  function reveal(){
    const active=selected();
    if(!active)return;
    const rect=active.parentElement!.getBoundingClientRect(),box=strip.getBoundingClientRect();
    if(rect.x<box.x)strip.scrollLeft+=rect.x-box.x;
    else if(rect.right>box.right)strip.scrollLeft+=rect.right-box.right;
  }
  new ResizeObserver(reveal).observe(strip);
  async function activate(index:number){
    if(row.inert||!ids.length)return;
    const id=ids[(index+ids.length)%ids.length];
    if(await navigate(id)){
      selected()?.focus({preventScroll:true});
      reveal();
    }
  }
  async function dismiss(id:string){
    if(row.inert||ids.length<2)return;
    const i=ids.indexOf(id);
    if(i<0)return;
    // Keep the tab intact if saving the current document or loading its
    // neighbour fails. No library document is removed when a tab closes.
    if(id===library().active&&!await navigate(ids[i+1]??ids[i-1]))return;
    ids=ids.filter(x=>x!==id);refresh();
    selected()?.focus({preventScroll:true});
  }
  function refresh(){
    const {documents,active}=library();
    const byId=new Map(documents.map(doc=>[doc.id,doc]));
    const tabs=new Map<string,ReaderDocument>();
    for(const id of ids){
      const doc=byId.get(id);
      if(doc)tabs.set(group(doc),doc);
    }
    const current=byId.get(active)!;
    const placeholder=current.id==='legacy'&&current.title===defaultLibrary.documents[0].title
      &&!readerStorage.getItem(textKey('legacy'))&&tabs.size===0;
    if(!placeholder)tabs.set(group(current),current);
    ids=Array.from(tabs.values(),doc=>doc.id);
    row.hidden=!ids.length;
    try{
      if(ids.length)readerStorage.setItem(key,JSON.stringify(ids));
    }catch{/* Even with storage full, switching tabs works for this session. */}
    strip.replaceChildren();
    for(const [index,id] of ids.entries()){
      const doc=byId.get(id)!,name=title(doc),current=id===active;
      const item=document.createElement('div');item.setAttribute('role','presentation');
      const jump=button(name,doc.book?name+' · '+doc.book.chapter:name);
      jump.setAttribute('role','tab');
      jump.setAttribute('aria-selected',String(current));
      jump.setAttribute('aria-controls','reader-page reader-text reader-pdf-original');
      jump.tabIndex=current?0:-1;
      jump.onclick=()=>void activate(index);
      item.append(jump);
      if(ids.length>1){
        const close=button('×',label('Закрыть вкладку «','Close tab “')+name+label('»','”'));
        close.tabIndex=-1;close.onclick=()=>void dismiss(id);
        item.onauxclick=e=>{if(e.button===1){e.preventDefault();void dismiss(id);}};
        item.append(close);
      }
      strip.append(item);
    }
    reveal();
  }
  strip.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    const index=ids.indexOf(library().active);
    if(e.key==='ArrowRight')void activate(index+1);
    else if(e.key==='ArrowLeft')void activate(index-1);
    else if(e.key==='Home')void activate(0);
    else if(e.key==='End')void activate(ids.length-1);
    else if(e.key==='Delete')void dismiss(library().active);
    else return;
    e.preventDefault();
  });
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||!e.ctrlKey||e.altKey||e.metaKey||e.key!=='Tab'||ids.length<2||
      panel.parentElement?.dataset.reader!=='reading'||document.querySelector('dialog[open],body.drawer'))return;
    e.preventDefault();
    void activate(ids.indexOf(library().active)+(e.shiftKey?-1:1));
  });
  return {refresh,busy:(value:boolean)=>{row.inert=value;}};
}
