import {PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, type PDFPage} from 'pdf-lib';
import {validCoords,type PdfMark} from './reader-pdf-mark';
import type {ReaderNote} from './reader-research-store';

export type SaveRequest={source:Blob;pages:number;notes:ReaderNote[]};
export type SaveResult={error:'protected'|'signed'|'unsupported'}|{blob:Blob;unknown:boolean};
const key=PDFName.of;
const string=PDFHexString.fromText;
const date=(v:string)=>PDFString.fromDate(new Date(v));
const subtype=(d:PDFDict)=>d.lookupMaybe(key('Subtype'),PDFName)?.decodeText();
const nativeId=(ref:PDFRef)=>ref.objectNumber+'R'+(ref.generationNumber||'');

function geometry({kind,color,coords}:PdfMark){
  if(!/^#[\da-f]{6}$/i.test(color)||!coords.length||!validCoords(coords))throw Error();
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
  const ink=rgb.map(c=>c.toFixed(5)).join(' ');
  if(kind==='Text'){
    if(coords.length!==2)throw Error();
    const [x,y]=coords;
    return {rgb,rect:[x-9,y-9,x+9,y+9],bbox:[0,0,18,18],
      path:ink+' rg 0.18 G 1 w 1 1 m 1 17 l 17 17 l 17 6 l 12 1 l h B 4 13 m 14 13 l 4 10 m 12 10 l 4 7 m 10 7 l S'};
  }
  if(coords.length%8||kind!=='Highlight'&&kind!=='Underline')throw Error();
  const underline=kind==='Underline';
  const xs=coords.filter((_,i)=>!(i%2)),ys=coords.filter((_,i)=>i%2);
  const rect=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const lines=[underline?ink+' RG 1 w':ink+' rg /Blend gs'];
  for(let i=0;i<coords.length;i+=8){
    const [x,y,r,s,a,b,c,d]=coords.slice(i,i+8);
    if(underline){
      // Inset the baseline so that the stroke fits in the appearance box.
      const shift=(v:number,w:number)=>(v+.08*(w-v)).toFixed(3);
      lines.push(shift(a,x)+' '+shift(b,y)+' m '+shift(c,r)+' '+shift(d,s)+' l S');
    }else lines.push(x+' '+y+' m '+r+' '+s+' l '+c+' '+d+' l '+a+' '+b+' l h f');
  }
  return {rgb,rect,bbox:rect,path:lines.join('\n')};
}

function addMark(doc:PDFDocument,page:PDFPage,note:ReaderNote){
  const pdf=note.pdf!,ctx=doc.context;
  const {rgb,rect,bbox,path}=geometry(pdf);
  const ap=ctx.register(ctx.stream(path,{
    Type:'XObject',Subtype:'Form',FormType:1,BBox:bbox,
    Resources:pdf.kind==='Highlight'?{ExtGState:{Blend:{Type:'ExtGState',BM:'Multiply',ca:.58}}}:{},
  }));
  const annotation=ctx.obj({
    Type:'Annot',Subtype:pdf.kind,P:page.ref,Rect:rect,C:rgb,F:4,
    NM:string('slovar-'+note.id),T:string('Platinum'),Contents:string(note.comment),
    M:date(note.updated),CreationDate:date(note.created),AP:{N:ap},
    ...(pdf.kind==='Text'?{Name:'Comment'}:{QuadPoints:pdf.coords,CA:pdf.kind==='Highlight'?.58:1}),
  });
  const ref=ctx.register(annotation);
  // Clone the array so another page sharing it is not changed. Avoid page
  // normalization, which also rewrites unrelated Resources and Contents.
  const annots=page.node.Annots()?.clone()??ctx.obj([]);
  annots.push(ref);
  if(note.comment){
    const box=page.getCropBox(),w=Math.min(220,box.width),h=Math.min(100,box.height);
    const x=Math.max(box.x,Math.min(rect[2],box.x+box.width-w));
    const y=Math.max(box.y,Math.min(rect[3]-h,box.y+box.height-h));
    const popup=ctx.register(ctx.obj({Type:'Annot',Subtype:'Popup',Parent:ref,P:page.ref,Rect:[x,y,x+w,y+h],Open:false}));
    annots.push(popup);annotation.set(key('Popup'),popup);
  }
  page.node.set(key('Annots'),annots);
}

async function save({source,pages,notes}:SaveRequest):Promise<SaveResult>{
  const doc=await PDFDocument.load(await source.arrayBuffer(),{updateMetadata:false,throwOnInvalidObject:true});
  if(doc.isEncrypted)return {error:'protected'};
  const form=doc.catalog.lookupMaybe(key('AcroForm'),PDFDict);
  if(form?.has(key('XFA'))||doc.getPageCount()!==pages)return {error:'unsupported'};
  if(doc.catalog.has(key('Perms'))||form?.lookupMaybe(key('SigFlags'),PDFNumber)?.asNumber())return {error:'signed'};
  for(const [,obj] of doc.context.enumerateIndirectObjects()){
    if(obj instanceof PDFDict&&(obj.has(key('ByteRange'))||obj.get(key('Type'))===key('Sig')||obj.get(key('FT'))===key('Sig')))return {error:'signed'};
  }
  const known=new Map<string,PDFDict>();
  let unknown=false,changed=false;
  for(const [index,page] of doc.getPages().entries()){
    const annots=page.node.Annots();
    if(!annots)continue;
    for(let i=0;i<annots.size();i++){
      const ann=annots.lookup(i,PDFDict),ref=annots.get(i),type=subtype(ann);
      if(type==='Link'||type==='Popup')continue;
      if(ref instanceof PDFRef&&(type==='Text'||type==='Underline'||type==='Highlight')&&!ann.has(key('IRT'))){
        known.set((index+1)+'/'+nativeId(ref),ann);
      }else unknown=true;
    }
  }
  for(const note of notes){
    const pdf=note.pdf;
    if(!pdf||!note.page)throw Error();
    const page=doc.getPage(note.page-1);
    if(!pdf.ref){addMark(doc,page,note);changed=true;continue;}
    const id=note.page+'/'+pdf.ref;
    const ann=known.get(id);
    if(!ann||subtype(ann)!==pdf.kind)throw Error();
    known.delete(id);
    if((note.revision??1)<=1)continue;
    const flags=ann.lookupMaybe(key('F'),PDFNumber)?.asNumber()??0;
    if(pdf.locked||flags&(64|128|512)||ann.has(key('RC')))return {error:'protected'};
    ann.set(key('Contents'),string(note.comment));
    ann.set(key('M'),date(note.updated));
    changed=true;
  }
  if(!changed)return {blob:source,unknown:unknown||known.size>0};
  const bytes=await doc.save({addDefaultPage:false,updateFieldAppearances:false,useObjectStreams:false});
  return {blob:new Blob([bytes as BlobPart],{type:'application/pdf'}),unknown:unknown||known.size>0};
}

self.onmessage=async({data}:MessageEvent<SaveRequest>)=>{
  try{self.postMessage(await save(data));}
  catch{self.postMessage({error:'unsupported'});}
};
