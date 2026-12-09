import {tr} from './locale';
import {preferenceGet,preferenceSet} from '../private/profile-storage';
import { thematicStyle } from '../core/thematic-source';
import type { LexicalGroup } from './thesaurus-format';
import { thematicMentions, registerThesaurusRefresh, type ThematicLookup } from './thematic-mentions';

// Local dictionaries retain their original format and storage. The role is
// a user preference keyed by the existing stable Source.id.
export type SourceRole = 'dictionary' | 'thesaurus' | 'both';
const storageKey = 'source-roles-v1';
const valid = (value: unknown): value is SourceRole =>
  value === 'dictionary' || value === 'thesaurus' || value === 'both';
const roles = new Map<string,SourceRole>();
try {
  const saved = JSON.parse(preferenceGet(storageKey) || '{}');
  for (const [id, role] of Object.entries(saved)) if (valid(role)) roles.set(id,role);
} catch { /* a bad preference must not hide dictionaries */ }
export const defaultRole = (id: string,title=''): SourceRole => {
 const name=(id.split(/[\\/]/).at(-1)+' '+title).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 if(/\blongman\s+activator\b/.test(name))return 'both';
 return thematicStyle(id)==='dornseiff'||/(?:^|[\\/])thesauri[\\/]/i.test(id)||/\b(?:thesaurus|dornseiff|dictionnaire des synonymes|dictionary of synonyms|dictionary of synonyms and antonyms)\b/.test(name)?'thesaurus':'dictionary';
};
export const roleOf = (id: string,title=''): SourceRole => roles.get(id) || defaultRole(id,title);
export const roleLabels: Record<SourceRole,string> = {
  dictionary:'Словарь', thesaurus:'Тезаурус', both:'Словарь и тезаурус',
};
export function resetRole(id:string){
  roles.delete(id);
  try { preferenceSet(storageKey,JSON.stringify(Object.fromEntries(roles))); return true; } catch { return false; }
}
export function setRole(id: string, role: SourceRole) {
  roles.set(id,role); // An explicit choice remains explicit when inference improves.
  try { preferenceSet(storageKey,JSON.stringify(Object.fromEntries(roles))); return true; }
  catch { return false; }
}

export interface LocalThesaurusArticle {
  source: string;
  heading: string;
  text: string;
  groups?: LexicalGroup[];
  thematic?: boolean;
}
export interface LocalThesaurusResult {
  count: number;
  articles: LocalThesaurusArticle[];
  unavailable?: boolean;
}
// Use inert text, never arbitrary dictionary markup or remote resources in
// this view. Preserve line and block breaks and the source's actual wording.
export function articleText(html: string): string {
  // Template content is inert, including images and other remote resources.
  const template=document.createElement('template');template.innerHTML=html;const doc=template.content;
  doc.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,head,noscript,svg,audio,video').forEach(el=>el.remove());
  doc.querySelectorAll('br').forEach(el=>el.replaceWith(document.createTextNode('\n')));
  doc.querySelectorAll('p,div,li,dt,dd,section,article,h1,h2,h3,h4,h5,h6,blockquote,tr,hr').forEach(el=>el.append(document.createTextNode('\n')));
  return (doc.textContent || '').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}

export function localThesauri(element: HTMLElement, word: string, lookup: (word:string,language?:string)=>Promise<LocalThesaurusResult>,
  thematic: ThematicLookup, language='fr', selectWord?:(word:string)=>void) {
  const section = document.createElement('section');
  section.className = 'card fr-local-thesauri';
  const heading = document.createElement('h4');
  heading.textContent = tr('Мои тезаурусы');
  const note = document.createElement('p');
  note.className = 'fr-note';
  note.textContent = tr('Оригинальные статьи локальных источников. Их содержание не смешивается автоматически с данными открытого тезауруса.');
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'fr-action';
  refresh.textContent = tr('Обновить');
  const status = document.createElement('p');
  status.className = 'fr-note';
  status.setAttribute('role','status');
  const results = document.createElement('div');
  section.append(heading,note,refresh,status,results);
  element.prepend(section, thematicMentions(word, thematic,language,selectWord), thematicMentions(word, thematic,language,selectWord,'dornseiff'));
  let sequence = 0;
  async function load() {
    const id=++sequence;
    status.textContent=tr('Поиск в локальных тезаурусах…');
    results.replaceChildren();
    try {
      const result=await lookup(word,language);
      if(id!==sequence) return;
      section.hidden=!result.unavailable&&!result.count&&thematic.available(language,'dornseiff');
      if(result.unavailable) status.textContent=tr('Локальные словари ещё не готовы. После загрузки нажмите «Обновить».');
      else if(!result.count) status.textContent=tr('Назначьте нужному словарю роль «Тезаурус» или «Словарь и тезаурус» в настройках.');
      else if(!result.articles.length) status.textContent=tr('В выбранных тезаурусах нет статьи для этого слова.');
      else status.textContent=tr('Найдено статей: ')+result.articles.length;
      const sources=new Map<string,LocalThesaurusArticle[]>();
      for(const entry of result.articles) {
        const entries=sources.get(entry.source) || [];
        entries.push(entry);sources.set(entry.source,entries);
      }
      const ordered=[...sources.values()].sort((a,b)=>Number(!!a[0].thematic)-Number(!!b[0].thematic));
      for(const entries of ordered) {
        const card=document.createElement('details');
        card.className='fr-thesaurus-source';
        const title=document.createElement('summary');
        title.textContent=entries[0].source+(entries[0].thematic?tr(' · Тематический тезаурус'):'');
        card.append(title);
        for(const entry of entries){
          const body=document.createElement('div');
          body.className='fr-local-article';
          body.lang=language;
          body.textContent=entry.text || tr('В статье нет извлекаемого текста.');
          if(entry.groups?.length){
            const structured=document.createElement('div');
            structured.className='fr-thesaurus-structured';
            structured.lang=language;
            for(const group of entry.groups){
              const sense=document.createElement('div');sense.className='fr-thesaurus-sense';
              for(let i=0;i<group.rows.length;i++){
                const row=group.rows[i];
                const line=document.createElement('div');line.className='fr-thesaurus-row fr-thesaurus-'+row.kind;
                if(row.kind==='synonym'||row.kind==='antonym'){
                  const tag=document.createElement('span');tag.className='fr-thesaurus-label';
                  tag.lang='ru';tag.textContent=row.kind==='synonym'?tr('Синонимы'):tr('Антонимы');line.append(tag);
                  const text=document.createElement('p');
                  const words=[row.text];
                  while(group.rows[i+1]?.kind===row.kind)words.push(group.rows[++i].text);
                  text.textContent=words.join(' · ');line.append(text);
                }else{line.textContent=row.text;}
                sense.append(line);
              }
              structured.append(sense);
            }
            const original=document.createElement('details');
            original.className='fr-thesaurus-original';
            const label=document.createElement('summary');label.textContent=tr('Исходная статья · ')+entry.heading;
            original.append(label,body);
            card.append(structured,original);
          }else{card.append(body);}
        }
        results.append(card);
      }
    } catch (error) {
      if(id===sequence)status.textContent=tr('Не удалось прочитать локальные тезаурусы: ')+String(error);
    }
  }
  refresh.onclick=()=>void load();
  registerThesaurusRefresh(section,()=>void load());
  void load();
}
