import type { ThematicEntry, ThematicHit } from '../core/protocol';
import './thematic-mentions.css';
import { renderDornseiffTopic } from './dornseiff-topic';

type Named<T> = T & { source: string };
export interface ThematicLookup {
  available(language?:string): boolean;
  search(word: string,language?:string): Promise<Named<ThematicHit>[]>;
  open(entry: ThematicEntry,language?:string): Promise<Named<{ heading: string; text: string; kind?: 'dornseiff' }> | null>;
}

const refreshers = new WeakMap<Element, () => void>();

export function refreshThematicMentions() {
  for (const section of document.querySelectorAll('.fr-thematic-mentions')) refreshers.get(section)?.();
}

export function thematicMentions(word: string, lookup: ThematicLookup,language='fr', selectWord?:(word:string)=>void) {
  const section = document.createElement('section');
  section.className = 'card fr-local-thesauri fr-thematic-mentions';
  const heading = document.createElement('h4');
  heading.textContent = 'Упоминания в тематических тезаурусах';
  const explanation = document.createElement('p');
  explanation.className = 'fr-note';
  explanation.textContent = 'Совпадения в тексте статей сами по себе не указывают на синонимию.';
  const status = document.createElement('p');
  status.className = 'fr-note';
  status.setAttribute('role', 'status');
  const results = document.createElement('div');
  section.append(heading, explanation, status, results);

  let sequence = 0;
  let queryWord=word;
  const back=document.createElement('button');back.type='button';back.className='fr-action';back.textContent='К исходному запросу';back.hidden=true;
  back.onclick=()=>{queryWord=word;void load();};
  section.insertBefore(back,status);
  async function load() {
    const id = ++sequence;
    section.hidden = !lookup.available(language);
    results.replaceChildren();
    back.hidden=queryWord===word;
    if (section.hidden) return;
    status.textContent = 'Поиск упоминаний…';
    const current = () => id === sequence && section.isConnected;
    try {
      const hits = await lookup.search(queryWord,language);
      if (!current()) return;
      status.textContent = hits.length ? (hits.some(h=>h.kind==='dornseiff')?'Тематических групп: '+hits.filter(h=>h.kind==='dornseiff').length:'') : 'Упоминаний не найдено.';
      for (const hit of hits) {
        const card = document.createElement('div');
        card.className = 'fr-thematic-hit';
        const title = document.createElement('strong');
        title.lang = language;
        title.textContent = hit.heading;
        if(hit.kind==='dornseiff')card.classList.add('dornseiff-hit');
        const source = document.createElement('small');
        source.textContent = hit.source;
        const snippet = document.createElement('p');
        snippet.lang = language;
        const match = document.createElement('mark');
        match.textContent = hit.snippet.match;
        snippet.append(hit.snippet.before, match, hit.snippet.after);
        const original = document.createElement('details');
        const link = document.createElement('summary');
        link.textContent = 'Открыть тему';
        link.setAttribute('aria-label', 'Открыть тему: ' + hit.heading + ' · ' + hit.source);
        const body = document.createElement('div');
        body.className = 'fr-local-article';
        body.lang = language;
        original.append(link, body);
        let opened = false;
        original.ontoggle = async () => {
          if (!original.open || opened || !current()) return;
          opened = true;
          body.textContent = 'Чтение статьи…';
          try {
            const article = await lookup.open(hit,language);
            if(current()){
              if(article?.kind==='dornseiff')renderDornseiffTopic(body,article.heading,article.text,number=>{queryWord=number;void load();},selectWord);
              else body.textContent=article?.text||'Статья недоступна.';
            }
          } catch {
            if (current()) body.textContent = 'Не удалось прочитать статью.';
          }
        };
        card.append(title, source, snippet, original);
        results.append(card);
      }
    } catch {
      if (current()) status.textContent = 'Не удалось найти упоминания.';
    }
  }
  const refresh = () => void load();
  refreshers.set(section, refresh);
  refresh();
  return section;
}
