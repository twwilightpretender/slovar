/** Display-only adapter for the inspected Grimm 2 GLS conversion.
 * Original italics denote much of the editorial prose, not only emphasis.
 * Preserve every text node, existing link and original semantic element.
 */
export const isGrimm2=(name:string)=>/^Grimm 2\.gls$/iu.test(name.normalize('NFC'));
const marker=/^(?:[IVXLCDM]+\.|\d{1,3}[.)]|[a-zα-ω]{1,2}\)|[A-ZΑ-Ω][.)])$/u;
export function grimmArticle(body:string):string{
 const doc=new DOMParser().parseFromString(body,'text/html');
 const article=doc.createElement('div');article.className='grimm-article';
 // Only direct-child numbered labels are used as boundaries; labels inside
 // quotations, bibliographical references and other inline structures stay put.
 let section=doc.createElement('div');section.className='grimm-segment';article.append(section);
 for(const node of Array.from(doc.body.childNodes)){
  if(node.nodeType===1){
   const el=node as HTMLElement;
   const t=el.textContent?.trim()||'';
   if((el.tagName==='B'||el.tagName==='STRONG')&&marker.test(t)){
    section=doc.createElement('div');section.className='grimm-segment grimm-sense';
    if(/^[IVXLCDM]+\.$/.test(t))section.classList.add('grimm-major');
    el.classList.add('grimm-marker');article.append(section);
   }
  }
  section.append(node);
 }
 for(const font of article.querySelectorAll<HTMLElement>('font[color]')){
  const c=font.getAttribute('color')?.trim().toLowerCase();
  const kind=c==='#227733'?'source':c==='blue'?'evidence':c==='red'?'grammar':c==='darkmagenta'?'poetic':null;
  if(kind)font.classList.add('grimm-'+kind);
 }
 // The conversion marks verse with a distinctive max-content layout and
 // attributions with an obsolete Komplett font. Replace layout, not content.
 for(const div of article.querySelectorAll<HTMLElement>('div[style]')){
  const style=div.getAttribute('style')||'';
  if(/width\s*:\s*max-content/i.test(style)&&/padding\s*:/i.test(style)){
   div.classList.add('grimm-verse');
   for(const p of ['width','padding','font-size'])div.style.removeProperty(p);
  }
  if(/text-align\s*:\s*right/i.test(style)&&div.closest('.grimm-verse')){
   div.classList.add('grimm-attribution');div.style.removeProperty('font-family');
  }
 }
 // Some records (e.g. Zeit) wrap most content in a SPAN. Keep those
 // wrappers and insert a visual boundary only at unambiguous numbered labels.
 for(const el of article.querySelectorAll<HTMLElement>('b,strong')){
  if(el.classList.contains('grimm-marker')||!marker.test(el.textContent?.trim()||'')||el.closest('font,.grimm-verse'))continue;
  el.classList.add('grimm-marker','grimm-nested-marker');
  if(/^[IVXLCDM]+\.$/.test(el.textContent!.trim()))el.classList.add('grimm-nested-major');
  // A break is present in some source variants; avoid introducing a second one.
  let previous=el.previousSibling;
  while(previous?.nodeType===3&&!previous.textContent?.trim())previous=previous.previousSibling;
  if(!(previous?.nodeType===1&&(previous as Element).tagName==='BR')){
   const br=doc.createElement('br');br.className='grimm-structural-break';el.before(br);
  }
 }
 return article.outerHTML;
}
