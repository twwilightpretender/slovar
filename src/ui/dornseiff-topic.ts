import {tr} from './locale';
// The 2.0 DSL conversion marks lexical groups with a square and separates
// members with a middle dot. Preserve the wording and order, not a new taxonomy.
export function renderDornseiffTopic(target:HTMLElement,heading:string,text:string,
  selectTopic:(number:string)=>void,selectWord?:(word:string)=>void){
  const button=(label:string,action:()=>void)=>{
    const b=document.createElement('button');b.type='button';b.className='fr-action dornseiff-link';
    b.textContent=label;b.onclick=action;return b;
  };
  const structured=document.createElement('div');structured.className='dornseiff-topic';
  let lexicalHeading=false;
  for(const raw of text.split(/\r?\n/u)){
    const line=raw.trim();
    if(!line||line===heading)continue;
    if(line.startsWith('➔')){
      const refs=document.createElement('div');refs.className='dornseiff-references';
      const label=document.createElement('strong');label.textContent=tr('Связанные темы');refs.append(label);
      for(const ref of line.slice(1).split(';')){
        const value=ref.trim(),m=value.match(/^(\d+\.\d+)\s+(.+)$/u);
        if(m)refs.append(button(value,()=>selectTopic(m[1])));
        else if(value)refs.append(document.createTextNode(value));
      }
      structured.append(refs);continue;
    }
    if(!lexicalHeading){const label=document.createElement('h5');label.className='dornseiff-field-title';label.textContent=tr('Лексическое поле');structured.append(label);lexicalHeading=true;}
    const row=document.createElement('div');row.className='dornseiff-row';
    for(const group of line.split('■')){
      const words=group.split('·').map(w=>w.trim()).filter(Boolean);
      if(!words.length)continue;
      const cluster=document.createElement('div');cluster.className='dornseiff-cluster';
      for(const word of words){
        if(selectWord)cluster.append(button(word,()=>selectWord(word)));
        else cluster.append(document.createTextNode(word+' '));
      }
      row.append(cluster);
    }
    structured.append(row);
  }
  const original=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');
  summary.textContent=tr('Показать исходную статью');body.className='fr-local-article';body.textContent=text;
  original.append(summary,body);target.replaceChildren(structured,original);
}
