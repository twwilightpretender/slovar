import {uiEnglish} from './locale';
import type {ReaderDocument} from './reader-files';
import {readerStorage} from './reader-storage';

export const label=(ru:string,en:string)=>uiEnglish()?en:ru;
export type Paper={background:string;lightInk:boolean;preserveImages:boolean};
const tones={original:'',warm:'#f5ead2',dark:'#222831',custom:''};
const fonts={default:'var(--bodyfont)',serif:'Georgia, "Times New Roman", serif',sans:'system-ui, sans-serif'};
const key=(doc:ReaderDocument)=>'reader-appearance-v1:'+(doc.book?.id??doc.id);

function lightInk(color:string){
  const linear=(offset:number)=>{
    const value=parseInt(color.slice(offset,offset+2),16)/255;
    return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
  };
  return .2126*linear(1)+.7152*linear(3)+.0722*linear(5)<.179;
}

export function attachAppearance(panel:HTMLElement, size:HTMLInputElement, current:()=>ReaderDocument,
  reflow:()=>void, paint:(paper:Paper)=>void, report:(text:string)=>void){
  const controls=panel.querySelector<HTMLElement>('.reader-preferences')!;
  const heading=controls.previousElementSibling as HTMLElement;
  const colors=document.createElement('div');
  colors.className='reader-tools reader-paper-options';
  const color=document.createElement('input');
  color.type='color';color.id='reader-paper-color';
  color.setAttribute('aria-label',label('Выбрать цвет страницы','Choose page color'));
  const buttons=new Map<keyof typeof tones,HTMLButtonElement>();
  let tone:keyof typeof tones='original';
  for(const [name,title] of [
    ['original',label('Оригинал','Original')],['warm',label('Тёплый','Warm')],
    ['dark',label('Тёмный','Dark')],['custom',label('Свой','Custom')]
  ] as const){
    const button=document.createElement('button');
    button.type='button';button.className='chip';button.dataset.paper=name;button.textContent=title;
    button.onpointerdown=e=>e.preventDefault();
    button.onclick=()=>{tone=name;apply();save();};
    buttons.set(name,button);colors.append(button);
  }
  colors.append(color);
  function field(text:string,input:HTMLElement){
    const el=document.createElement('label');el.append(text,input);return el;
  }
  const images=document.createElement('input');
  images.type='checkbox';images.id='reader-paper-scans';
  const scans=field(label('Менять цвет сканов и иллюстраций','Recolor scans and illustrations'),images);
  scans.className='reader-language';
  heading.after(colors,scans);
  const family=document.createElement('select');family.id='reader-font';
  family.add(new Option(label('Как в словаре','Dictionary font'),'default'));
  family.add(new Option(label('С засечками','Serif'),'serif'));
  family.add(new Option(label('Без засечек','Sans serif'),'sans'));
  const line=document.createElement('input');line.id='reader-line';
  line.type='range';line.min='1.25';line.max='2.25';line.step='.05';
  const font=field(label('Гарнитура','Typeface'),family),spacing=field(label('Интервал','Spacing'),line);
  controls.append(font,spacing);
  const sizeLabel=size.closest('label')!;
  function mode(original:boolean){
    heading.textContent=original?label('Фон страницы PDF','PDF page color'):label('Фон и текст','Page and text');
    scans.hidden=!original;
    sizeLabel.hidden=font.hidden=spacing.hidden=original;
  }
  function apply(){
    const background=tone==='custom'?color.value:tones[tone];
    const light=!!background&&lightInk(background);
    for(const [name,button] of buttons){
      button.setAttribute('aria-pressed',String(name===tone));
      button.style.setProperty('--swatch',name==='custom'?color.value:tones[name]||'#fff');
    }
    panel.style.setProperty('--reader-paper',background);
    panel.style.setProperty('--reader-ink',background?(light?'#fff':'#000'):'');
    panel.style.setProperty('--reader-font',fonts[family.value as keyof typeof fonts]);
    panel.style.setProperty('--reader-leading',line.value);
    line.setAttribute('aria-valuetext',line.value);
    paint({background,lightInk:light,preserveImages:!images.checked});
  }
  function load(defaultSize:number,zoom:number){
    let saved;
    try{saved=JSON.parse(readerStorage.getItem(key(current()))??'null');}catch{/* optional preferences */}
    tone=Object.hasOwn(tones,saved?.tone)?saved.tone:'original';
    color.value=/^#[0-9a-f]{6}$/i.test(saved?.color)?saved.color:'#dfecdf';
    images.checked=saved?.scans===true;
    family.value=Object.hasOwn(fonts,saved?.family)?saved.family:'default';
    line.value=Number.isFinite(saved?.line)?String(saved.line):'1.65';
    size.value=String(Number.isFinite(saved?.size)?saved.size:defaultSize);
    panel.style.setProperty('--reader-size',size.value+'px');
    apply();
    bookZoom=Number.isFinite(saved?.zoom)?Math.max(.75,Math.min(3,saved.zoom)):zoom;
    return bookZoom;
  }
  let bookZoom=1;
  function save(){
    try{
      readerStorage.setItem(key(current()),JSON.stringify({
        tone,color:color.value,scans:images.checked,family:family.value,line:line.valueAsNumber,
        size:size.valueAsNumber,zoom:bookZoom,
      }));
    }catch{report(label('Не удалось сохранить оформление.','Could not save reading preferences.'));}
  }
  color.oninput=()=>{tone='custom';apply();};
  color.onchange=()=>{tone='custom';apply();save();};
  images.onchange=()=>{apply();save();};
  line.oninput=family.onchange=()=>{reflow();save();};
  return {mode,apply,load,save,saveZoom(zoom:number){bookZoom=zoom;save();},forget(doc:ReaderDocument){
    try{readerStorage.removeItem(key(doc));}catch{/* optional preferences */}
  },show(){heading.scrollIntoView({block:'start'});buttons.get(tone)?.focus({preventScroll:true});}};
}
