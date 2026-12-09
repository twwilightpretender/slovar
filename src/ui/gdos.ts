/** Native controls for sanitized GDoS markup; no dictionary JavaScript executes. */
export function formatGdos(art:HTMLElement){
 for(const entry of art.querySelectorAll<HTMLElement>('article.entry')){
  entry.querySelectorAll('.showhideallquots,.timelinearea').forEach(el=>el.remove());
  const tables=[...entry.querySelectorAll<HTMLTableElement>('table.qtable')];
  if(!tables.length)continue;
  const controls=document.createElement('div');controls.className='gdos-controls';
  const button=document.createElement('button');button.type='button';
  let expanded=true;
  const apply=()=>{for(const t of tables)t.classList.toggle('gdos-collapsed',!expanded);button.textContent=expanded?'Hide quotations':'Show quotations';button.setAttribute('aria-expanded',String(expanded));};
  button.addEventListener('click',e=>{e.stopPropagation();expanded=!expanded;apply();});
  controls.append(button);const h=entry.querySelector('h2.head');if(h)h.after(controls);else entry.prepend(controls);apply();
 }
}
