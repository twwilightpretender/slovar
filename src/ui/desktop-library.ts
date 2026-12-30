import type {DesktopLookup} from './desktop-find';
import {lockedCopies} from './desktop-locked';
import {desktopStart,genreLabel,readingMinutes} from './desktop-start';
import type {Source} from '../core/protocol';
import type {attachReader} from './reader';
import {label as t} from './reader-appearance';
import {uiEnglish} from './locale';
import {allNotes} from './reader-research-store';
import {planLesson} from '../core/study-pack';
import {readStudy} from '../core/study-storage';
import './desktop-library.css';

type Reader=Awaited<ReturnType<typeof attachReader>>;
interface Actions {
  reader:()=>Promise<Reader|undefined>;
  dictionaries:()=>Source[];
  language:(id:string)=>string;
  startDeck?:(name:string)=>void;
  leave:()=>void;
  lookup:DesktopLookup;
  reviewOne?:(id:string)=>void;
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  return Object.assign(document.createElement(tag),{textContent:text,className:cls});
}
function btn(text:string,cls=''){
  return Object.assign(el('button',text,cls),{type:'button'});
}
function panel(id:string,title:string){
  const dialog=el('dialog','','pd-reading-tool'),header=el('header'),h=el('h2',title),close=btn('×','pt-close');
  dialog.id=id;h.id=id+'-heading';dialog.setAttribute('aria-labelledby',h.id);
  close.setAttribute('aria-label',t('Закрыть','Close'));close.onclick=()=>dialog.close();
  header.append(h,close);dialog.append(header);document.body.append(dialog);
  return dialog;
}
export function libraryTools(actions:Actions){
  function message(e:unknown){alert(e instanceof Error?e.message:String(e));}
  const hub=panel('pd-editions',t('230 текстов с уроками','230 texts with lessons'));
  const vault=panel('pd-vault',t('Заметки для Obsidian','Notes for Obsidian'));
  const audit=panel('pd-inspect',t('Повторы и целостность данных','Duplicates and data integrity'));
  function handle(name:string,run:(event:Event)=>Promise<void>){
    window.addEventListener(name,e=>{void run(e).catch(message);});
  }
  async function getReader(){
    const reader=await actions.reader();
    if(!reader)throw Error(t('Читалка пока недоступна.','Reader unavailable.'));
    return reader;
  }
  async function showShelf(view:'books'|'stats'){
    const reader=await getReader();
    actions.leave();await reader.openShelf(view);
  }
  let filter='',language='',current='',genre='',level='';
  async function showBooks(id?:string){
    const {editions}=await import('../editions');
    if(hub.open)return;
    const valid=id&&editions.some(item=>item.id===id);
    if(valid){genre=level=filter=language='';current=id;}
    const tabs=el('div','','pt-languages'),search=el('input'),layout=el('div','','pt-layout');
    search.type='search';search.placeholder=t('Название или автор','Title or author');search.maxLength=100;
    search.setAttribute('aria-label',search.placeholder);search.value=filter;
    const list=el('div','','pt-catalogue'),page=el('section','','pt-detail');
    list.setAttribute('role','group');
    list.setAttribute('aria-label',t('Тексты. Выберите стрелками, Enter — читать.','Texts. Use arrow keys to select and Enter to read.'));
    page.tabIndex=-1;
    const choices=new Map<string,HTMLButtonElement>();
    for(const [code,label] of [['',t('Все','All')],['en','English'],['fr','Français'],['de','Deutsch']]){
      const lang=btn(label);lang.dataset.code=code;choices.set(code,lang);
      lang.onclick=()=>{language=code;paint();};tabs.append(lang);
    }
    const levels=el('select'),genres=el('select');
    levels.id='edition-level';genres.id='edition-theme';
    levels.add(new Option(t('Все уровни','All levels'),''));
    for(const l of ['A2','B1','B2','C1','C2'])if(editions.some(e=>e.level===l))levels.add(new Option('≈ '+l,l));
    genres.add(new Option(t('Все темы','All themes'),''));
    for(const g of new Set(editions.map(e=>e.theme)))if(g)genres.add(new Option(genreLabel(g),g));
    levels.setAttribute('aria-label',t('Примерный уровень','Approximate level'));
    genres.setAttribute('aria-label',t('Тема','Theme'));
    levels.value=level;genres.value=genre;
    levels.onchange=()=>{level=levels.value;paint();};
    genres.onchange=()=>{genre=genres.value;paint();};
    tabs.append(levels,genres,search);layout.append(list,page);
    const local=new Map<string,number>();
    try{for(const card of readStudy(localStorage))local.set(card.deck,(local.get(card.deck)??0)+1);}catch{/* Reading remains available. */}
    function details(book:typeof editions[number]){
      current=book.id;
      const title=el('h3',book.title),credit=el('p',book.author+'  ·  '+book.year,'pt-credit');
      const meta=el('div','','pt-tags');
      for(const token of ['≈ '+book.level,genreLabel(book.theme),readingMinutes(book.text,book.level)+t(' мин',' min')])meta.append(el('span',token));
      const lead=el('p',book.text.slice(0,320).trim()+(book.text.length>320?'…':''),'pt-lead');
      title.lang=lead.lang=book.language;
      const line=el('div','','pt-buttons');
      const open=btn(t('Читать','Read'),'pt-primary'),lesson=btn(t('Учить слова','Study words')+' · '+book.lesson.cards.length);
      open.id='edition-read';lesson.id='edition-start';line.append(open,lesson);
      const note=el('p','','pt-feedback');note.setAttribute('role','status');
      const glossary=el('details','','pt-lesson'),defs=el('dl');
      const summary=el('summary',t('Слова, переводы и цитаты','Words, translations and examples'));
      for(const row of book.lesson.cards){
        const word=el('dt',row.front);word.lang=row.language;
        defs.append(word,el('dd',row.back));
      }
      glossary.append(summary,defs);
      const rights=el('details','','pt-rights');
      rights.append(el('summary',t('Источник и права','Source and rights')),el('p',book.rights),el('p',book.source),
        el('p',t('Перевод, вопросы и карточки подготовлены с помощью ИИ.','Russian translation, exercises and cards prepared with AI assistance.')));
      const intro=el('p',t('Чтение добавит текст на полку. Кнопка «Учить слова» добавит недостающие карточки. До пяти за раунд.',
        'Reading adds the text to your shelf. Study words adds any missing cards. Up to five per round.'),'pt-hint');
      const quiz=el('details','','pt-quiz');
      quiz.append(el('summary',t('Проверить понимание','Check comprehension')));
      const answer=el('p',book.answer),reveal=btn(t('Показать ответ','Show answer'));
      answer.hidden=true;
      reveal.onclick=()=>{answer.hidden=false;reveal.hidden=true;};
      quiz.append(el('p',book.question),el('p',t('Найдите в тексте','Find in the text')+' «'+book.focus+'».'),reveal,answer);
      const parallel=btn(t('С переводом','With translation'));
      parallel.id='edition-pair';
      if(book.translation)line.insertBefore(parallel,lesson);
      page.replaceChildren(credit,title,meta,lead,line,intro,note,quiz,glossary,rights);
      open.onclick=()=>read(false);parallel.onclick=()=>read(true);
      async function read(paired:boolean){
        open.disabled=lesson.disabled=parallel.disabled=true;
        try{
          const reader=await getReader();
          if(!hub.open||current!==book.id)return;
          if(await reader.openEdition(book,paired)){hub.close();actions.leave();}
          else note.textContent=t('Не удалось открыть текст. Проверьте свободное место и сохранение текущей книги.',
            'Could not open text. Check storage and whether the current book has been saved.');
        }catch(e){note.textContent=String(e);}
        finally{open.disabled=lesson.disabled=parallel.disabled=false;}
      };
      lesson.onclick=()=>{
        if(!actions.startDeck)return;
        try{
          const plan=planLesson(localStorage,book.lesson,actions.language);
          if(plan.added)plan.apply();
          window.dispatchEvent(new Event('pd-study-restored'));
          hub.close();actions.leave();actions.startDeck(plan.deck);
        }catch{
          note.textContent=t('Урок не добавлен. Проверьте место для карточек и сохраните резервную копию прогресса.',
            'Unable to add this lesson. Check space for cards and back up your progress.');
        }
      };
      page.scrollTop=0;
      for(const row of list.querySelectorAll<HTMLButtonElement>('button')){
        const selected=row.dataset.id===current;
        row.tabIndex=selected?0:-1;
        row.setAttribute('aria-pressed',String(selected));
      }
    }
    // Keep a single tab stop in the catalogue. Tab reaches the current book's
    // actions immediately, while keyboard navigation also updates the preview.
    list.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
      const row=(e.target as Element).closest<HTMLButtonElement>('.pt-edition');
      if(!row)return;
      if(e.key==='Enter'){
        e.preventDefault();
        if(!e.repeat){
          if(row.dataset.id!==current)row.click();
          page.querySelector<HTMLButtonElement>('#edition-read')?.click();
        }
        return;
      }
      const target=e.key==='Home'?list.firstElementChild:e.key==='End'?list.lastElementChild:
        e.key==='ArrowDown'?row.nextElementSibling:e.key==='ArrowUp'?row.previousElementSibling:undefined;
      if(target===undefined)return;
      e.preventDefault();
      if(target instanceof HTMLButtonElement){
        target.click();target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
      }
    };
    function paint(){
      for(const [id,b] of choices)b.setAttribute('aria-pressed',String(id===language));
      const normalize=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      const needle=normalize(filter.trim());
      const shown=editions.filter(b=>(!language||b.language===language)&&(!genre||b.theme===genre)&&(!level||b.level===level)&&normalize(b.title+' '+b.author+' '+b.rights).includes(needle));
      list.replaceChildren();page.replaceChildren();
      for(const book of shown){
        const row=btn('','pt-edition');row.dataset.id=book.id;row.dataset.lang=book.language;
        const body=el('span'),cover=el('span',book.language.toUpperCase(),'pt-bookcode');
        const exists=local.has(book.lesson.title);
        const title=el('strong',book.title);title.lang=book.language;
        body.append(title,el('small',(book.level??'')+' · '+book.author+(exists?t(' · Есть набор',' · Deck added'):'')));
        row.append(cover,body);row.onclick=()=>details(book);list.append(row);
      }
      if(shown.length)details(shown.find(b=>b.id===current)??shown[0]);
      else list.append(el('p',t('Ничего не найдено.','Nothing found.')));
      list.scrollTop=0;
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    }
    search.oninput=()=>{filter=search.value;paint();};
    hub.replaceChildren(hub.firstElementChild!,tabs,layout);
    hub.showModal();paint();
    if(valid)hub.querySelector<HTMLDetailsElement>('.pt-lesson')!.open=true;
    list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
  }

  async function obsidian(){
    if(vault.open)return;
    const reader=await getReader(),catalogue=reader.snapshot();
    if(!catalogue)throw Error(t('Сначала завершите сохранение книги.','Finish saving the book first.'));
    const docs=new Map(catalogue.documents.map((d,i)=>[d.id,{...d,index:i}]));
    const all=(await allNotes()).sort((a,b)=>(docs.get(a.documentId)?.index??Infinity)-(docs.get(b.documentId)?.index??Infinity)||a.start-b.start||a.created.localeCompare(b.created));
    const titles=new Map<string,string>();
    const rows=all.map(n=>{
      const doc=docs.get(n.documentId),b=doc?.book;
      const book=b?.id??n.bookId??n.documentId,title=b?.title??doc?.title??n.title;
      titles.set(book,title);
      const page=b?.page??n.page;
      const section=page?t('Страница ','Page ')+(b?.pageLabel||n.pageLabel||page):b?.chapter??n.chapter??'';
      return {id:n.id,book,title,author:doc?.author??n.author??'',source:doc?.source??n.source??'',
        section,position:n.start,quote:n.quote,comment:n.comment,created:n.created};
    });
    const main=el('div','','pt-body'),status=el('p','','pt-feedback');
    status.setAttribute('role','status');
    vault.replaceChildren(vault.firstElementChild!,main);
    if(!rows.length){
      main.append(el('p',t('Здесь появятся цитаты и комментарии. Выделите текст в книге и нажмите «Сохранить цитату».',
        'Select a passage and save a quotation to include it here.')));
    }else{
      const pick=el('select');pick.setAttribute('aria-label',t('Книги','Books'));
      pick.add(new Option(t('Все книги','All books')+' · '+titles.size,''));
      for(const [id,title] of titles)pick.add(new Option(title,id));
      const help=el('p',t('В новой папке появится оглавление Platinum Index и отдельный Markdown-файл для каждой книги. Сохранятся цитаты, заметки и указатели на страницы. Исходные книги и хранилище Obsidian останутся без изменений за пределами новой папки.',
        'A new folder will contain a Platinum Index and a Markdown file per book with quotations, notes and page references. Existing files are left untouched.'));
      const info=el('p','','pt-summary');
      const selected=()=>rows.filter(r=>!pick.value||r.book===pick.value);
      function count(){info.textContent=t('Заметок в подборке','Selected notes')+' · '+selected().length;status.textContent='';}
      pick.onchange=count;count();
      const options=el('div','','pt-buttons');
      const folder=btn(t('Выбрать хранилище','Select vault'),'pt-primary'),zip=btn(t('Сохранить ZIP','Save ZIP'));
      zip.id='vault-zip';folder.id='vault-folder';
      options.append(folder,zip);main.append(pick,info,help,options,status);
      async function save(mode:'zip'|'folder'){
        folder.disabled=zip.disabled=pick.disabled=true;
        try{
          const result=await window.platinumDesktop!.obsidian({notes:selected(),mode,english:uiEnglish()});
          status.textContent=result?t('Сохранено · ','Saved · ')+result:t('Экспорт не выполнен.','No files exported.');
        }catch{status.textContent=t('Ошибка сохранения.','Save failed.');}
        finally{folder.disabled=zip.disabled=pick.disabled=false;}
      }
      folder.onclick=()=>save('folder');zip.onclick=()=>save('zip');
    }
    vault.showModal();
  }
  const auditModule=import('./desktop-inspect').then(({inspector})=>inspector(audit,actions));
  const inspect=async()=>{(await auditModule).open();};
  handle('platinum-editions',e=>showBooks((e as CustomEvent).detail?.id));
  handle('platinum-shelf',()=>showShelf('books'));
  handle('platinum-obsidian',obsidian);
  const home=desktopStart({panel,showBooks,getReader,showShelf,...actions});
  const locked=lockedCopies(panel('pd-locked',t('Копия с паролем','Password-protected backup')),async()=>!!(await getReader()).snapshot());
  return {...home,locked,editions:()=>showBooks(),shelves:()=>showShelf('books'),readingStats:()=>showShelf('stats'),inspect,obsidian};
}
