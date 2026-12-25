import type {ReadingPick} from './reading-picks';

export type ReadingGroup='known'|'saved'|'new'|'skip';
export type ReadingGoal=90|95|98;

// A word with a card is still being learned. Only an explicit “I know this”
// is evidence of current familiarity. Keep skipped terms in the denominator
// so skips can never inflate a score or manufacture an attainable goal.
export function readingCoverage(picks:readonly ReadingPick[],group:(word:string)=>ReadingGroup){
  const tokens={known:0,saved:0,new:0,skip:0};
  const types={known:0,saved:0,new:0,skip:0};
  const available:{pick:ReadingPick;saved:boolean}[]=[];
  let total=0,singletons=0;
  for(const pick of picks){
    const state=group(pick.word);
    tokens[state]+=pick.count;
    types[state]++;
    total+=pick.count;
    if(pick.count===1)singletons++;
    if(state==='new'||state==='saved')available.push({pick,saved:state==='saved'});
  }
  // Descending frequency minimizes the number of terms needed to cover
  // a given share of occurrences. At a tie prefer an existing card, then
  // the stable study ranking. Do not disturb the normal suggestions list.
  available.sort((a,b)=>b.pick.count-a.pick.count||Number(b.saved)-Number(a.saved));
  function plan(goal:ReadingGoal){
    const target=Math.ceil(total*goal/100);
    const fresh:ReadingPick[]=[],review:ReadingPick[]=[];
    let projected=tokens.known;
    for(const {pick,saved} of available){
      if(projected>=target)break;
      projected+=pick.count;
      (saved?review:fresh).push(pick);
    }
    return {fresh,review,projected,reachable:total>0&&projected>=target};
  }
  return {total,singletons,tokens,types,plan};
}

// Expected distinct shortlist terms without a Known mark in a sample
// drawn uniformly without replacement from the full, tokenized text.
// This avoids comparing a novel and an excerpt by raw vocabulary size.
// Frequencies repeat often, so compute each probability only once.
export function vocabularyLoad(picks:readonly ReadingPick[],group:(word:string)=>ReadingGroup,corpusSize:number){
  const sample=Math.min(100,corpusSize);
  if(!sample)return {sample,expected:0};
  const probability=new Map<number,number>();
  let expected=0;
  for(const {word,count} of picks){
    if(group(word)==='known')continue;
    let present=probability.get(count);
    if(present===undefined){
      let absent=1;
      for(let i=0;i<sample&&absent;i++)absent*=(corpusSize-count-i)/(corpusSize-i);
      present=1-absent;
      probability.set(count,present);
    }
    expected+=present;
  }
  return {sample,expected:Math.round(expected*10)/10};
}

// Keep only numbers when comparing many chapters. The original picks retain
// quote offsets and text and only need to live while a chapter is open.
export function chapterSummary(profile:ReturnType<typeof readingCoverage>,tokens:number){
  function workload(goal:ReadingGoal){
    const {fresh,review,reachable}=profile.plan(goal);
    return {fresh:fresh.length,review:review.length,reachable};
  }
  return {
    tokens,total:profile.total,known:profile.tokens.known,
    goals:{90:workload(90),95:workload(95),98:workload(98)}
  };
}

export type ChapterSummary=ReturnType<typeof chapterSummary>;
type Counts=Pick<ChapterSummary,'known'|'total'>;

export function bookTotals(chapters:readonly Counts[]){
  let known=0,total=0,included=0;
  for(const row of chapters){
    if(!row.total)continue;
    known+=row.known;
    total+=row.total;
    included++;
  }
  return {known,total,included};
}

// A difference in percentage points, at the same precision as the two
// displayed shares. Missing text and a chapter with no marks are distinct.
export function familiarityChange(current:Counts,next:Counts){
  if(!current.total||!next.total||(!current.known&&!next.known))return;
  const tenths=(row:Counts)=>Math.floor(row.known*1000/row.total);
  return (tenths(next)-tenths(current))/10;
}
