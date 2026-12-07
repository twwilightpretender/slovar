/** Recognize only the inspected Grand Robert conversion, not the CLE edition. */
export const isGrandRobert=(name:string)=>/^GrandRobert\.mdx$/iu.test(name.normalize('NFC'));
export function tableauTitle(s:string){
 return s.normalize('NFC').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;|’/gi,"'").replace(/\s+/gu,' ').trim().replace(/\.$/,'');
}
export function tableauRefs(html:string):string[]{
 const found=new Set<string>();
 for(const m of html.matchAll(/➪\s*(?:<[^>]+>\s*)*tableau\s*<b>([^<]+)<\/b>/gi)){
  const title=tableauTitle(m[1]);if(title&&title.length<=240)found.add(title);
 }
 return [...found];
}
export type TableauGroup={title:string;words:{h:string;entry:number}[]};
export type TableauIndex={groups:TableauGroup[];scanned:number;failed:number};
