import {tr} from './locale';
import type { ThematicEntry, ThematicHit } from '../core/protocol';
import './thematic-mentions.css';
import { renderDornseiffTopic } from './dornseiff-topic';

type Named<T> = T & { source: string };
export type ThematicScope = 'dornseiff' | 'other';
export interface ThematicLookup {
  available(language?:string,scope?:ThematicScope): boolean;
  search(word: string,language?:string,scope?:ThematicScope): Promise<Named<ThematicHit>[]>;
  open(entry: ThematicEntry,language?:string): Promise<Named<{ heading: string; text: string; kind?: 'dornseiff' }> | null>;
}

const refreshers = new WeakMap<Element, () => void>();
export function registerThesaurusRefresh(section:HTMLElement,refresh:()=>void){
  refreshers.set(section,refresh);
}
export function refreshThematicMentions() {
  for (const section of document.querySelectorAll('.fr-local-thesauri')) refreshers.get(section)?.();
}

export function thematicMentions(word: string, lookup: ThematicLookup,language='fr', selectWord?:(word:string)=>void,scope:ThematicScope='other') {
  const dedicated=scope==='dornseiff';
  const section = document.createElement('section');
  section.className = 'card fr-local-thesauri fr-thematic-mentions';
  if(dedicated)section.classList.add('dornseiff-panel');
  const heading = document.createElement('h4');
  heading.textContent = dedicated?'Dornseiff':tr('Упоминания в тематических тезаурусах');
  const explanation = document.createElement('p');
  explanation.className = 'fr-note';
  explanation.textContent = dedicated?tr('Der deutsche Wortschatz nach Sachgruppen · тематические рубрики из вашего локального словаря. Тематическая близость не означает взаимозаменяемость.'):tr('Совпадения в тексте статей сами по себе не указывают на синонимию.');
  const status = document.createElement('p');
  status.className = 'fr-note';
  status.setAttribute('role', 'status');
  const results = document.createElement('div');
  const queryLabel=document.createElement('p');queryLabel.className='dornseiff-query';
  const back=document.createElement('button');back.type='button';back.className='fr-action';back.textContent=tr('К исходному запросу');back.hidden=true;
  const refresh=document.createElement('button');refresh.type='button';refresh.className='fr-action dornseiff-refresh';refresh.textContent=tr('Обновить');
  section.append(heading,explanation);
  if(dedicated)section.append(queryLabel);
  section.append(back,refresh,status,results);
  let sequence = 0;
  let queryWord=word;
  let topicSource:string|undefined;
  back.onclick=()=>{queryWord=word;topicSource=undefined;void load();};
  refresh.onclick=()=>void load();
  async function load() {
    const id = ++sequence;
    section.hidden = !lookup.available(language,scope);
    results.replaceChildren();
    back.hidden=queryWord===word&&!topicSource;
    queryLabel.textContent=(topicSource?tr('Тема: '):tr('Запрос: '))+queryWord;
    if (section.hidden) return;
    status.textContent = tr('Поиск упоминаний…');
    const current = () => id === sequence && section.isConnected;
    try {
      const all = await lookup.search(queryWord,language,scope);
      if (!current()) return;
      const hits=topicSource?all.filter(h=>h.sourceId===topicSource):all;
      const direct=hits.filter(h=>h.kind==='dornseiff');
      status.textContent = hits.length ? (direct.length?tr('Тематических рубрик: ')+direct.length+(direct.length!==hits.length?tr(' · Других упоминаний: ')+(hits.length-direct.length):''):tr('Найдено упоминаний: ')+hits.length) : tr('Упоминаний не найдено.');
      for (const hit of hits) {
        const card = document.createElement('div');
        card.className = 'fr-thematic-hit';
        const structured=hit.kind==='dornseiff';
        if(structured)card.classList.add('dornseiff-hit');
        const original = document.createElement('details');
        const link = document.createElement('summary');
        link.textContent = structured?hit.heading:tr('Открыть тему');
        link.lang=structured?language:document.documentElement.lang;
        link.setAttribute('aria-label', tr('Открыть тему: ') + hit.heading + ' · ' + hit.source);
        const body = document.createElement('div');
        body.className = 'fr-local-article';
        body.lang = language;
        const source = document.createElement('small');source.textContent=hit.source;
        if(!structured){
          const title = document.createElement('strong');title.lang=language;title.textContent=hit.heading;
          const snippet=document.createElement('p');snippet.lang=language;
          const match=document.createElement('mark');match.textContent=hit.snippet.match;
          snippet.append(hit.snippet.before,match,hit.snippet.after);
          card.append(title,source,snippet);
        }
        original.append(link);
        if(structured)original.append(source);
        original.append(body);
        let opened = false;
        async function openTopic(){
          if (!original.open || opened || !current()) return;
          opened = true;
          body.textContent = tr('Чтение статьи…');
          try {
            const article = await lookup.open(hit,language);
            if(current()){
              if(article?.kind==='dornseiff')renderDornseiffTopic(body,article.heading,article.text,number=>{queryWord=number;topicSource=hit.sourceId;void load();},selectWord);
              else body.textContent=article?.text||tr('Статья недоступна.');
              if(!article)opened=false;
            }
          } catch {
            if (current()) {body.textContent = tr('Не удалось прочитать статью. Закройте и откройте тему повторно.');opened=false;}
          }
        }
        original.ontoggle=()=>void openTopic();
        card.append(original);
        results.append(card);
        if(structured&&hits.length===1){original.open=true;void openTopic();}
      }
    } catch {
      if (current()) status.textContent = tr('Не удалось найти упоминания.');
    }
  }
  const reload = () => void load();
  registerThesaurusRefresh(section,reload);
  reload();
  return section;
}
