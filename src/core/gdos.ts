/** GDoS 2024 MDX uses opaque keys for full articles and source records. */
export const isGdosName=(name:string)=>/^gdos2024[.]mdx$/i.test(name);
export const isGdosTitle=(title:string)=>/^gdos 2024$/i.test(title.trim());
export const gdosId=(key:string)=>/^[a-z0-9]{7}$/.test(key);
export const gdosAux=(key:string)=>/^sources_[0-9]+$|^about_[a-z_]+$/i.test(key);
export function gdosHeading(html:string):string|undefined {
 const m=/<title>([^<]+)<\/title>/i.exec(html);
 if(!m)return;
 const title=m[1].replace(/\s*[—–-]\s*Green[’']s Dictionary of Slang\s*$/i,'').trim();
 if(title===m[1].trim())return;
 return title.replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'");
}
export const isGdosArticleId=(key:string,html:string)=>gdosId(key)&&!!gdosHeading(html)&&!html.startsWith('@@@LINK=');
