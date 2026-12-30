'use strict';
// This sandboxed preload owns a single local page with no page scripts.
// Never send article markup or expose Electron APIs to the document.
const {ipcRenderer}=require('electron');
function node(tag,text){
  const element=document.createElement(tag);
  element.textContent=text;
  return element;
}
window.addEventListener('DOMContentLoaded',()=>{
  const results=document.querySelector('#results');
  const input=document.querySelector('#word');
  const pin=document.querySelector('#pin');
  pin.onclick=()=>ipcRenderer.send('quick:pin');
  window.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.isComposing){event.preventDefault();window.close();}
  });
  document.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    ipcRenderer.send('quick:query',input.value);
  };
  let id,status;
  ipcRenderer.on('quick:paint',(_event,model)=>{
    const say=(ru,en)=>model.english?en:ru;
    document.documentElement.lang=say('ru','en');
    input.placeholder=say('Слово или фраза','Word or phrase');
    input.setAttribute('aria-label',input.placeholder);
    document.querySelector('#find').textContent=say('Найти','Look up');
    document.querySelector('footer').textContent=say('Локальные словари  ·  Esc закрывает окно','Local dictionaries  ·  Esc closes this window');
    pin.setAttribute('aria-pressed',String(model.pinned));
    pin.querySelector('span').textContent=say('Поверх окон','Keep on top');
    if(id===model.id&&status===model.status)return;
    if(id!==model.id){
      id=model.id;
      if(model.status!=='invalid')input.value=model.word;
      if(model.focus){input.focus();input.select();}
    }
    status=model.status;
    results.replaceChildren();
    results.scrollTop=0;
    if(model.word)results.append(node('h1',model.word));
    if(status==='results'){
      // Show translations first when searching between scripts, keeping
      // the original order of equally ranked articles.
      const mixed=row=>/\p{Script=Cyrillic}/u.test(model.word)!==/\p{Script=Cyrillic}/u.test(row.text);
      const hits=model.entries.map((row,index)=>({row,index}));
      for(const {row,index} of hits.sort((a,b)=>Number(mixed(b.row))-Number(mixed(a.row)))){
        const article=document.createElement('article');
        const label=row.heading&&row.heading!==model.word?row.source+' · '+row.heading:row.source;
        const text=row.text.replace(/(\p{Script=Latin})(\p{Script=Cyrillic})/gu,'$1 $2')
          .replace(/(\p{Script=Cyrillic})(\p{Script=Latin})/gu,'$1 $2').replace(/\s*\n\s*/g,'\n')
          .replace(/^(noun|verb|adjective|adverb|preposition|interjection|conjunction|pronoun)\n/gim,'$1 · ')
          .trim()+(row.text.length===2500?'…':'');
        const body=node('p',text);
        body.dir='auto';
        article.append(node('h2',label),body);
        if(text.length>315){
          const excerpt=text.slice(0,295).replace(/\s+\S*$/,'')+'…';
          const more=node('button',say('Читать дальше','Read more'));
          more.type='button';more.setAttribute('aria-expanded','false');
          body.textContent=excerpt;
          more.onclick=()=>{
            const expand=more.getAttribute('aria-expanded')==='false';
            more.setAttribute('aria-expanded',String(expand));
            more.textContent=expand?say('Свернуть','Show less'):say('Читать дальше','Read more');
            body.textContent=expand?text:excerpt;
          };
          article.append(more);
        }
        const open=node('button',say('Открыть полную статью','Open full entry'));
        open.type='button';
        open.onclick=()=>ipcRenderer.send('quick:select',model.id,index);
        article.append(open);
        results.append(article);
      }
      return;
    }
    const messages={
      empty:[say('Словари под рукой','Your dictionaries, close at hand'),
        say('Введите слово и нажмите Enter. В настройках Platinum можно включить перевод выделенного текста из других программ.',
           'Type a word and press Enter. Enable selection lookup in Platinum settings to look up words in other apps.')],
      selection:[say('Не удалось прочитать выделение','Selection unavailable'),model.mac?
        say('Проверьте разрешение «Универсальный доступ» в настройках macOS или вставьте слово в строку поиска.',
            'Check Accessibility access in macOS settings, or paste your selection into the search field.'):
        say('Выделите до шести слов. Если приложение не поддерживает чтение выделения, вставьте слово вручную.',
            'Select up to six words. If your app does not support selection access, paste a word manually.')],
      invalid:[say('Проверьте запрос','Check your query'),
        say('До шести слов и 80 символов. Допустимы буквы, дефисы, пробелы и апострофы.',
            'Use up to six words and 80 characters. Letters, hyphens, spaces and apostrophes are allowed.')],
      loading:[say('Поиск…','Searching…'),''],
      missing:[say('Совпадений нет','No results'),
        say('Попробуйте начальную форму слова или подключите другие словари.','Try a base form or enable more dictionaries.')],
      offline:[say('Словари ещё не готовы','Dictionaries not ready'),
        say('Подключите папку в основном окне Platinum или дождитесь индексации. Повторите поиск клавишей Enter.',
            'Choose a dictionary folder in Platinum or wait for indexing. Press Enter to retry.')],
      error:[say('Не удалось открыть статью','Could not open this entry'),
        say('Проверьте папку в библиотеке и повторите поиск.','Check your dictionary folder and try again.')]
    };
    const [title,detail]=messages[status]||messages.error;
    const hint=document.createElement('div');hint.className='hint';
    hint.append(node('b',title),detail);
    results.append(hint);
  });
});
