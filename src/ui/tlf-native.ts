import {tr} from './locale';
export const isTlf=(name:string)=>/^fra-fra_TLF_le_1_1\.dsl$/i.test(name);
export function formatTlf(art:HTMLElement){
 art.classList.add('tlf-native');
 for(const line of art.querySelectorAll<HTMLElement>('.m1')){
  const t=line.textContent?.trim()||'',first=line.firstElementChild;
  if(/^⇒/.test(t))line.classList.add('tlf-head');
  else if(first?.matches('b')&&/^(?:[IVXLCDM]+\.|[A-Z]\.|\d+\.|[a-z]\))/.test(first.textContent?.trim()||''))line.classList.add('tlf-sense');
  else if(/^•\s*\d+\./.test(t)){line.classList.add('tlf-quote');const next=line.nextElementSibling;if(next?.matches('.m1')&&/^[\p{Lu}\d.\- ]{2,},/u.test(next.textContent?.trim()||''))next.classList.add('tlf-citation');}
 }
 for(const img of art.querySelectorAll<HTMLImageElement>('img[data-res]')){
  if(!/^i-\d+-\d+\.jpg$/i.test(img.dataset.res||''))continue;
  const btn=document.createElement('button');btn.type='button';btn.className='tlf-glyph';btn.title=tr('Увеличить оригинальный символ');btn.setAttribute('aria-label',btn.title);img.replaceWith(btn);btn.append(img);
  btn.onclick=()=>{if(!img.complete||!img.naturalWidth||!img.src.startsWith('blob:'))return;const dlg=document.createElement('dialog');dlg.className='lex-dialog';const close=document.createElement('button');close.textContent=tr('Закрыть');close.onclick=()=>dlg.close();const enlarged=img.cloneNode() as HTMLImageElement;enlarged.removeAttribute('class');enlarged.style.cssText='width:'+Math.min(640,img.naturalWidth*4)+'px;max-width:100%;height:auto;background:white';const label=document.createElement('p');label.textContent=tr('Исходное растровое изображение TLF · ')+img.dataset.res;dlg.append(close,label,enlarged);document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();};
 }
}