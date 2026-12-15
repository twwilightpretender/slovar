import type {PDFPageProxy} from 'pdfjs-dist';

export type PdfViewport=ReturnType<PDFPageProxy['getViewport']>;
export interface PdfMark {
  kind:'Highlight'|'Underline'|'Text';
  color:string;
  // PDF user space, before page rotation. Text uses a point, markup uses
  // Acrobat's top-left, top-right, bottom-left, bottom-right quad order.
  coords:number[];
  ref?:string;
  locked?:boolean;
  unmatched?:boolean;
}
export interface ImportedMark {part:number;text:string;start:number;quote:string;comment:string;pdf:PdfMark}
export const yellow='#ffdf35';
export const validCoords=(a:number[])=>a.length<=16000&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e8);

export function pdfPoint(sheet:HTMLElement,viewport:PdfViewport,x:number,y:number){
  const bounds=sheet.getBoundingClientRect();
  return viewport.convertToPdfPoint((x-bounds.left)*viewport.width/bounds.width,(y-bounds.top)*viewport.height/bounds.height)
    .map(v=>Math.round(v*1000)/1000);
}

export function selectionCoords(sheet:HTMLElement,viewport:PdfViewport,range:Range){
  const points:number[]=[];
  // A range spanning multiple spans also returns the parent boxes for whole
  // spans. Measure each selected text node once, so column gaps stay clear.
  for(const span of sheet.querySelectorAll<HTMLElement>('[data-pdf-item]')){
    const node=span.firstChild;
    if(!node||node.nodeType!==3||!range.intersectsNode(node))continue;
    const piece=document.createRange();piece.selectNodeContents(node);
    if(node===range.startContainer)piece.setStart(node,range.startOffset);
    if(node===range.endContainer)piece.setEnd(node,range.endOffset);
    if(!piece.toString().trim())continue;
    const degrees=viewport.rotation+parseFloat(span.style.getPropertyValue('--rotate')||'0');
    if(!Number.isFinite(degrees)||degrees%90!==0)return;
    const turn=(degrees/90%4+4)%4;
    for(const {left,top,right,bottom,width,height} of piece.getClientRects()){
      if(!width||!height)continue;
      const corners=[[left,top],[right,top],[right,bottom],[left,bottom]];
      for(const i of [0,1,3,2]){
        const [x,y]=corners[(i+turn)%4];
        points.push(...pdfPoint(sheet,viewport,x,y));
      }
      if(points.length>16000)return;
    }
  }
  if(points.length&&validCoords(points))return points;
}

type Annotation={
  subtype:string;id:string;annotationFlags:number;quadPoints?:Float32Array;rect:number[];
  color?:Uint8ClampedArray;contentsObj?:{str?:string};overlaidText?:string;richText?:unknown;inReplyTo?:string;
};

export function nativeMarks(annotations:Annotation[],text:string,chunks:string[],part:number){
  const marks:ImportedMark[]=[];
  let plain:string|undefined;
  const offsets:number[]=[];
  for(const item of annotations){
    const kind=item.subtype;
    if(kind!=='Highlight'&&kind!=='Underline'&&kind!=='Text'||!/^\d+R\d*$/.test(item.id)||item.inReplyTo)continue;
    const [x,y,r,t]=item.rect;
    const coords=kind==='Text'?[(x+r)/2,(y+t)/2]:Array.from(item.quadPoints??[]);
    if(!coords.length||!validCoords(coords)||kind!=='Text'&&coords.length%8)continue;
    const color=item.color?.length===3?'#'+Array.from(item.color,c=>c.toString(16).padStart(2,'0')).join(''):yellow;
    const pdf:PdfMark={kind,color,coords,ref:item.id};
    if(item.annotationFlags&(64|128|512)||item.richText)pdf.locked=true;
    let quote=kind==='Text'?'':item.overlaidText?.trim()??'',start=0,index=0;
    if(kind!=='Text'){
      // PDF.js intersects the native quad with glyphs. Recover original line
      // breaks only when the extracted passage can be located unambiguously.
      if(plain===undefined){
        plain=text.replace(/\s/g,'');
        for(let i=0;i<text.length;i++)if(!/\s/.test(text[i]))offsets.push(i);
      }
      const needle=quote.replace(/\s/g,''),at=needle?plain.indexOf(needle):-1;
      pdf.unmatched=true;
      if(at>=0&&plain.lastIndexOf(needle)===at){
        const first=offsets[at],end=offsets[at+needle.length-1]+1;
        let offset=0;
        for(const [i,chunk] of chunks.entries()){
          if(first>=offset&&end<=offset+chunk.length){
            index=i;start=first-offset;quote=text.slice(first,end);delete pdf.unmatched;break;
          }
          offset+=chunk.length;
        }
      }
    }
    marks.push({pdf,part:part+index,text:chunks[index],start,quote,comment:item.contentsObj?.str??''});
  }
  return marks;
}
