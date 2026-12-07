/** Restrict this native presentation to the inspected OED2 2024 conversion. */
export const isOed2=(filename:string)=>/^OED2024❹V2\(网络版\)\.mdx$/iu.test(filename.normalize('NFC'));
export function isOed2Article(filename:string,links:string[],body:string){
 return isOed2(filename)&&links.some(h=>/(^|[\\/])oed2\.css$/i.test(h))&&/class=["'][^"']*\bentryContent\b/.test(body);
}
export const isOed2Sheet=(href:string)=>/(^|[\\/])oed2\.css$/i.test(href);
