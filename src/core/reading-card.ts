// Work on a small window. Keep the quote itself and its offsets untouched for
// reverse navigation, even when the displayed sentence is shortened.
const span=90;
export function readingContext(text:string,start:number,end:number){
 const left=text.slice(Math.max(start-span-1,0),start);
 const right=text.slice(end,end+span+1);
 const sentence=/.*(?:[.!?…](?:[»”"])?(?=\s)|[\r\n])/su.exec(left);
 const stop=/(?:[.!?…](?:[»”"])?(?=\s|$)|[\r\n])/u.exec(right);
 let before=sentence?left.slice(sentence[0].length):left;
 let after=stop?right.slice(0,stop.index+stop[0].length):right;
 if(before.length>span)before='…'+before.replace(/^\S*/u,'');
 if(after.length>span)after=after.replace(/\S*$/u,'')+'…';
 return {before:before.trimStart(),after:after.trimEnd()};
}

export function gapPrompt(before:string,quote:string,after:string){
 // Mask repeated whole words too. Do not turn a substring of a longer
 // word into an extra gap, or interpret punctuation as a regular expression.
 const escaped=quote.trim().replace(/[.*+?^{}()|[\]\\$]/gu,'\\$&');
 const repeated=new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])'+escaped+'(?![\\p{L}\\p{M}\\p{N}])','giu');
 return (before.replace(repeated,'$1___')+'___'+after.replace(repeated,'$1___')).trim().replace(/\s+/gu,' ');
}
