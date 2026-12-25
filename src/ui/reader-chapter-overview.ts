import {bookTotals,familiarityChange,type ChapterSummary,type ReadingGoal} from '../core/reading-coverage';
import type {Chapter} from '../core/chapter-plan';
import {label as t} from './reader-appearance';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>
  Object.assign(document.createElement(tag),{textContent:text,className});
export const percent=(n:number,total:number)=>(Math.floor(n*1000/total)/10).toLocaleString(t('ru','en'))+'%';

export function comparison(current:Pick<ChapterSummary,'known'|'total'>,next:Pick<ChapterSummary,'known'|'total'>,pdf:boolean){
  const change=familiarityChange(current,next);
  if(change===undefined)return '';
  const label=pdf?t('Доля знакомых слов на этой и следующей странице','Known share on this page and the next'):
    t('Доля знакомых слов в этой и следующей главе','Known share in this chapter and the next');
  const difference=change?(change>0?'+':'')+change.toLocaleString(t('ru','en'))+t(' п. п.',' pp'):
    t('без изменений','unchanged');
  return label+' · '+percent(current.known,current.total)+' → '+percent(next.known,next.total)+' ('+difference+')';
}

export function overview(host:HTMLElement,chapters:Chapter[],rows:ChapterSummary[],current:number,pdf:boolean,
                         goal:ReadingGoal,prepare:(scope:string)=>void){
  const {known,total,included}=bookTotals(rows);
  const head=el('section','','ch-overview-head');
  const summary=el('div'),action=el('button',t('Слова всей книги','Whole book vocabulary'));
  action.type='button';action.onclick=()=>prepare('all');
  summary.append(el('small',t('Знакомо по книге','Known across the book')),
    el('strong',total?percent(known,total)+' · '+known+' / '+total:'—'));
  if(rows[current+1]){
    const diff=comparison(rows[current],rows[current+1],pdf);
    if(diff)summary.append(el('p',diff,'ch-change'));
  }
  head.append(summary);
  if(total)head.append(action);
  const note=el('p',t('Считаем отметки «Знаю» с повторами, без служебных слов. Каждая часть разобрана отдельно. ',
    'Known marks include repeated occurrences and exclude function words. Each section is analysed separately. ')+
    (pdf?t('Страниц учтено · ','Pages included · '):t('Разделов учтено · ','Sections included · '))+included+' / '+rows.length);
  if(total&&!known)note.append(t(' Отметьте знакомые слова, чтобы сравнить сложность.',' Mark familiar words to compare difficulty.'));
  const list=el('ol','','ch-overview');
  const nav=el('div','','ch-pager');
  // Keep the DOM small for scanned PDFs with hundreds of pages.
  const size=30;
  function show(start:number){
    const end=Math.min(start+size,rows.length);
    list.replaceChildren();list.start=start+1;
    for(let i=start;i<end;i++){
      const row=rows[i],item=el('li');
      const open=el('button');open.type='button';open.dataset.section=String(i);
      if(i===current)open.setAttribute('aria-current','location');
      const position=i===current?t('Сейчас · ','Current · '):i===current+1?t('Дальше · ','Next · '):'';
      open.append(el('b',position+(i+1)+'. '+chapters[i].title));
      if(row.total){
        const value=percent(row.known,row.total);
        const meter=el('meter');meter.max=row.total;meter.value=row.known;
        meter.setAttribute('aria-label',t('Знакомо','Known'));meter.setAttribute('aria-valuetext',value);
        const {fresh,review,reachable}=row.goals[goal];
        const workload=!reachable?t('Верните пропущенные слова','Restore skipped words'):
          !fresh&&!review?t('Цель достигнута','Goal reached'):
          t('До ','For ')+goal+'% · '+t('новых ','new ')+fresh+t(' / в карточках ',' / saved ')+review;
        open.append(el('strong',value),meter,el('small',workload));
      }else{
        open.append(el('small',pdf&&!row.tokens?t('Нет текстового слоя','No text layer'):
          t('Нет слов для разбора','No eligible words')));
      }
      open.onclick=()=>prepare(String(i));
      item.append(open);list.append(item);
    }
    nav.replaceChildren();
    if(rows.length<=size)return;
    const prev=el('button',t('Назад','Back')),next=el('button',t('Далее','Next'));
    prev.type=next.type='button';prev.disabled=start===0;next.disabled=end===rows.length;
    const status=el('span',(start+1)+'–'+end+' / '+rows.length);status.setAttribute('role','status');
    function turn(to:number){
      show(to);host.scrollTop=0;list.querySelector('button')?.focus({preventScroll:true});
    }
    prev.onclick=()=>turn(start-size);next.onclick=()=>turn(end);
    nav.append(prev,status,next);
  }
  host.replaceChildren(head,note,nav,list);
  show(Math.floor(current/size)*size);
}
