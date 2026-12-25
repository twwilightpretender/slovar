import desk from './platinum-desk.svg?raw';

export const coats=[
 ['ginger','Рыжий','Ginger'],['tuxedo','Смокинг','Tuxedo'],['silver','Полосатый','Silver tabby'],
 ['snow','Белый','Snow'],['calico','Трёхцветный','Calico'],['siamese','Сиамский','Siamese'],
] as const;
export type Coat=typeof coats[number][0];
export function coatId(value:unknown):Coat{
 return coats.find(([id])=>id===value)?.[0]??'ginger';
}

// Only fur and eye pixels in the original cat layers participate. Keeping
// the original fills also lets a cloned head return exactly to ginger.
const colours={
 tuxedo:{
  shade:'#292838',fur:'#4f5063',gleam:'#797b8d',stripe:'#3c3b4d',
  tail:'#3c3b4d',tip:'#ffefd2',sock:'#fff3df',sole:'#baa8a4',ear:'#353245',iris:'#ffcf52',
  chin:'#fff3df',cheek:'#655264',whisker:'#ffeabf',lid:'#120f1b',
 },
 silver:{
  shade:'#667088',fur:'#a8b6c8',gleam:'#e5eff0',stripe:'#424761',
  tail:'#8d99af',tip:'#444865',sock:'#ede7df',sole:'#a599a1',ear:'#79839e',iris:'#c7e765',
  chin:'#fff1df',cheek:'#d58c8b',whisker:'#ded6d8',lid:'#352038',
 },
 snow:{
  shade:'#c7b9c9',fur:'#fff8eb',gleam:'#ffffff',stripe:'#e8dbe0',
  tail:'#eee7f0',tip:'#ffffff',sock:'#fff9f4',sole:'#b9adbf',ear:'#ecdde1',iris:'#73cbf5',
  chin:'#fffefa',cheek:'#ffa5a1',whisker:'#aca0b9',lid:'#41223c',
 },
 calico:{
  shade:'#c99372',fur:'#fff1c9',gleam:'#fffbe5',stripe:'#ef8735',
  tail:'#ee933c',tip:'#ffedc8',sock:'#fff4d5',sole:'#c7855b',ear:'#ef8936',iris:'#8cde99',
  chin:'#fff9e2',cheek:'#e98166',whisker:'#ffdc95',lid:'#231928',
 },
 siamese:{
  shade:'#b88362',fur:'#efc990',gleam:'#ffe5ac',stripe:'#e9b87e',
  tail:'#67413a',tip:'#412b33',sock:'#56383a',sole:'#422937',ear:'#583537',iris:'#8ee4ff',
  chin:'#bf8665',cheek:'#a56b53',whisker:'#ffdcab',lid:'#241825',
 }
};
type Palette=typeof colours.tuxedo;
const shade:Record<string,keyof Palette>={
 '#d86635':'shade','#df662e':'shade','#e17032':'shade','#e47535':'shade','#e47631':'shade',
 '#ffad47':'fur','#ffb24c':'fur','#feac45':'fur','#ffab46':'fur','#e27a36':'fur','#e87934':'fur',
 '#ffd479':'gleam','#b44a30':'stripe','#a83c2c':'stripe','#a63c30':'stripe','#ae442d':'stripe',
 '#ac3e2e':'stripe','#ab412c':'stripe','#ac412c':'stripe','#b4492e':'stripe',
 '#ef8537':'tail','#f58936':'tail','#ffda87':'tip','#ffdc8c':'tip',
 '#ffe0a2':'sock','#ffe1a0':'chin','#ffe4a0':'sock','#ffe4a8':'sock',
 '#e2a766':'sole','#efb769':'sole','#bb5832':'shade','#bd5b31':'shade',
 '#f07847':'cheek','#ffcd6d':'whisker','#422332':'lid','#b9ce7a':'iris',
};
const ns='http://www.w3.org/2000/svg';
function patch(parent:Element,d:string,fill:string,before:Element|null=null){
 const mark=document.createElementNS(ns,'path');
 mark.dataset.coatMark='';
 mark.setAttribute('d',d);mark.setAttribute('fill',fill);
 parent.insertBefore(mark,before);
}
const areas=':is(.pd-rest,.pd-peek,.pd-high-five,.pd-striding-body,.pd-near-legs,.pd-far-legs,.pd-striding-head)';
function tint(root:Element,coat:Coat){
 root.querySelectorAll(areas+' [data-coat-mark]').forEach(p=>p.remove());
 const palette=coat==='ginger'?null:colours[coat];
 const paths=root.classList.contains('pd-coat-icon')?'path[fill]':areas+' path[fill]';
 for(const p of root.querySelectorAll<SVGPathElement>(paths)){
  const role=shade[p.getAttribute('fill')!];
  if(!role)continue;
  if(!palette){p.style.removeProperty('fill');continue;}
  let fill=palette[role];
  if(role==='shade'&&p.parentElement?.classList.contains('pd-cat-ear'))
   fill=coat==='calico'&&p.parentElement.classList.contains('pd-cat-ear-right')?'#403242':palette.ear;
  if(role==='chin'&&p.closest('[data-leg]'))fill=palette.sock;
  if(coat==='siamese'&&role==='sock'&&p.parentElement?.classList.contains('pd-belly'))fill='#ffe6bb';
  if(coat==='siamese'&&p.closest('.pd-raised-tail,.pd-tail')&&role==='stripe')fill=palette.tip;
  if(coat==='calico'&&p.closest('.pd-raised-tail,.pd-tail')&&role==='stripe')fill='#51333d';
  p.style.fill=fill;
 }
 if(!palette)return;
 // Register the markings to the animated bones. A paw, ear or head can
 // move independently without the markings drifting into the background.
 for(const face of root.querySelectorAll('.pd-nap')){
  const muzzle=face.querySelector(':scope > [fill="#ffe1a0"]');
  if(coat==='tuxedo'){
   patch(face,'M75 34h1v2h1v2h1v1h2v2h-9v-2h2v-1h1v-2h1z',palette.chin,muzzle);
  }else if(coat==='silver'){
   patch(face,'M68 34h3v1h-3zm12 0h3v1h-3zm-13 3h2v1h-2zm15 0h2v1h-2z',palette.stripe,muzzle);
  }else if(coat==='snow'){
   const eye=face.querySelector('.pd-alert');
   if(eye)patch(eye,'M78 36h4v2h-4z','#b0d867',eye.querySelector('.pd-pupils'));
  }else if(coat==='calico'){
   patch(face,'M68 34h2v-2h2v-1h2v4h-1v3h-2v1h-3z','#f39a3c',muzzle);
   patch(face,'M78 31h2v1h2v2h2v5h-3v-1h-3v-3h-1v-2h1z','#615064',muzzle);
   patch(face,'M80 32h2v2h2v1h-3v-1h-1z','#413548',muzzle);
   const back=face.querySelector('.pd-nape');
   if(back)patch(back,'M78 34h5v5h-2v2h-4v-3h1z','#514052');
  }else if(coat==='siamese'){
   patch(face,'M68 35h2v-1h3v1h5v-1h4v1h2v4h-2v2h-2v1h-9v-1h-2v-2h-1z','#91604e',muzzle);
   patch(face,'M71 38h3v-1h3v1h3v3h-9z','#65403d',muzzle);
  }
 }
 if(coat==='tuxedo'){
  root.querySelectorAll('.pd-rest').forEach(g=>patch(g,'M64 39h4v4h-2v1h-3v-3h1z',palette.chin,g.querySelector('.pd-belly')));
  root.querySelectorAll('.pd-striding-body').forEach(g=>patch(g,'M36 21h7v3h-2v1h-2v2h-4v-4h1z',palette.chin));
 }
 if(coat==='calico'){
  root.querySelectorAll('.pd-hind').forEach(g=>{
   patch(g,'M50 37h2v-2h3v-1h2v4h-2v2h-5z','#514052');
   patch(g,'M60 33h6v1h2v4h-2v1h-4v-2h-2z','#ef8434');
  });
  root.querySelectorAll('.pd-striding-body').forEach(g=>{
   patch(g,'M21 16h2v-1h6v2h1v3h-2v2h-5v-2h-2z','#524152');
   patch(g,'M32 14h6v2h2v4h-3v2h-4v-2h-2v-4h1z','#ef8434');
  });
  root.querySelectorAll('.pd-near-legs [data-leg=rear]').forEach(g=>patch(g,'M18 19h6v4h-1v2h-4v-1h-1z','#524152'));
 }
}

export function paintCoat(root:HTMLElement,coat:Coat){
 coat=coatId(coat);
 root.dataset.coat=coat;
 tint(root,coat);
 if(root.classList.contains('pd-desk')&&root.hasAttribute('data-roaming')){
  const stage=root.closest('#pd-launcher')?.querySelector('.pd-cat-stage');
  if(stage)tint(stage,coat);
 }
}

// Reuse the actual portrait. Remove motion classes so the palette never
// winks or changes to the current cat's pose while choosing another coat.
let original:Element|undefined;
export function coatIcon(coat:Coat):SVGSVGElement{
 if(!original){
  const template=document.createElement('template');template.innerHTML=desk;
  original=template.content.querySelector('.pd-cat-head')!;
 }
 const icon=document.createElementNS(ns,'svg');
 icon.setAttribute('viewBox','63 23 26 24');
 icon.setAttribute('aria-hidden','true');
 icon.setAttribute('shape-rendering','crispEdges');
 icon.classList.add('pd-coat-icon');
 icon.append(original.cloneNode(true));
 tint(icon,coat);
 icon.querySelectorAll('.pd-cat-sleepy,.pd-cat-closed,.pd-nape,.pd-yawn').forEach(node=>node.remove());
 icon.querySelectorAll('[class]').forEach(node=>node.removeAttribute('class'));
 return icon;
}
