import {readingCoverage,vocabularyLoad,type ReadingGoal,type ReadingGroup} from '../core/reading-coverage';
import type {ReadingPick} from '../core/reading-picks';
import {uiEnglish} from './locale';
import './study-coverage.css';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const num=(n:number)=>n.toLocaleString(uiEnglish()?'en':'ru');
// Truncate so a value just below a target never appears to have reached it.
const share=(n:number,total:number)=>num(Math.floor(1000*n/total)/10)+'%';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>
  Object.assign(document.createElement(tag),{textContent:text,className});

export function attachStudyCoverage(picks:ReadingPick[],all:number,group:(word:string)=>ReadingGroup,
  create:(words:ReadingPick[])=>void){
  const root=el('section');root.id='study-coverage';
  root.setAttribute('aria-label',say('Лексика и сложность','Vocabulary and difficulty'));
  const metrics=el('div','','study-metrics'),bar=el('div','','study-meter');
  bar.setAttribute('aria-hidden','true');
  const scope=el('p'),difficulty=el('p'),load=el('p'),summary=el('div','','study-plan');
  summary.setAttribute('role','status');
  const goals=el('div','','study-goals'),choices=new Map<ReadingGoal,HTMLButtonElement>();
  goals.append(el('span',say('Цель','Goal')));
  let goal:ReadingGoal=95;
  for(const value of [90,95,98] as const){
    const button=el('button',value+'%','chip');
    button.type='button';
    button.onclick=()=>{goal=value;showPlan();};
    choices.set(value,button);
    goals.append(button);
  }
  const action=el('button','','chip coverage-primary');
  action.id='study-goal-deck';action.type='button';
  goals.append(action);
  let profile:ReturnType<typeof readingCoverage>;
  function showPlan(){
    const {total,tokens}=profile;
    const {fresh,review,projected,reachable}=profile.plan(goal);
    for(const [value,button] of choices)button.setAttribute('aria-pressed',String(goal===value));
    const explanation=el('strong');
    const words=fresh.length+review.length;
    explanation.textContent=!words&&reachable?say('Цель достигнута','Goal reached'):
      say('Новых слов · ','New words · ')+num(fresh.length)+
      say('   Уже в карточках · ','   Already in cards · ')+num(review.length)+
      say('   После изучения · ','   After learning · ')+share(projected,total);
    summary.replaceChildren(explanation);
    if(!reachable)summary.append(el('p',say(
      'При текущих пропусках цель недостижима. Верните слова из группы «Пропущены здесь».',
      'Skipped words put this goal out of reach. Restore words from “Skipped here”.')));
    function example(label:string,rows:ReadingPick[]){
      if(!rows.length)return;
      summary.append(el('p',label+rows.slice(0,5).map(x=>x.word+' × '+num(x.count)).join(' · ')+(rows.length>5?' …':'')));
    }
    if(tokens.known<total){
      example(say('Выучить · ','Learn · '),fresh);
      example(say('Повторить · ','Review · '),review);
    }
    action.hidden=!fresh.length;
    action.textContent=say('Набор по цели · ','Create goal set · ')+num(fresh.length);
    action.onclick=()=>create(fresh);
  }
  function update(valid=true){
    if(!valid){
      root.replaceChildren(el('p',say('Расчёт недоступен. Проверьте карточки и отметки.','Check your cards and marks before calculating coverage.')));
      return;
    }
    if(!picks.length){
      root.replaceChildren(el('p',say('После фильтрации слов для расчёта не осталось. Проверьте язык текста.','No eligible words after filtering. Check the text language.')));
      return;
    }
    profile=readingCoverage(picks,group);
    const {tokens,types,total,singletons}=profile;
    metrics.replaceChildren();bar.replaceChildren();
    function metric(color:string,title:string,count:number){
      const metric=el('div'),chunk=el('span','','study-band-'+color);
      chunk.style.width=100*count/total+'%';
      bar.append(chunk);
      metric.append(el('strong',share(count,total)),el('span',title+' · '+num(count)+' / '+num(total)));
      metrics.append(metric);
    }
    metric('known',say('Знакомые вхождения','Known occurrences'),tokens.known);
    metric('cards',say('В карточках','In cards'),tokens.saved);
    metric('rest',say('Остальные','Other'),tokens.new+tokens.skip);
    scope.textContent=say(
      'Доли по отметкам с учётом повторов. В подборке '+num(total)+' из '+num(all)+' слов текста. Служебные слова и шум отфильтрованы.',
      'Shares by status, counting repeats. The shortlist covers '+num(total)+' of '+num(all)+' text words. Function words and noise are filtered.');
    difficulty.textContent=say('Разных слов · ','Distinct words · ')+num(picks.length)+
      say('   Встречаются один раз · ','   Occur once · ')+num(singletons)+
      say('   Пропущено · ','   Skipped · ')+num(types.skip);
    if(!tokens.known)scope.textContent+=say(' Пока нет отметок «Знаю». Отметьте знакомые слова, чтобы уточнить расчёт.',
      ' No “I know this” marks yet. Mark familiar words to refine this estimate.');
    const {sample,expected}=vocabularyLoad(picks,group,all);
    load.textContent=sample===all
      ?say('Разных слов без отметки «Знаю» во всём тексте · ','Distinct words without a Known mark in this text · ')+num(expected)
      :say('Лексическая нагрузка · в случайной выборке из 100 слов текста в среднем '+num(expected)+' разных слов из подборки без отметки «Знаю».',
        'Vocabulary load · a random sample of 100 text words contains an average of '+num(expected)+' distinct shortlist words without a Known mark.');
    root.replaceChildren(metrics,bar,scope,difficulty,load,goals,summary);
    showPlan();
  }
  return {root,update};
}
