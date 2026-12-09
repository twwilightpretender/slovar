// The file/source ID is authoritative (not the editable title). A 64-bit
// fingerprint drives both palette and a visible mosaic; no finite sprite pool.
const palette=[
 ['#492b22','#865338','#bc8251','#e0bc79'],
 ['#26364a','#436883','#729cba','#dec6a2'],
 ['#203d36','#366e60','#69a18b','#d5cb92'],
 ['#4c3045','#81516f','#b67e9c','#e4c4a3'],
 ['#4e3b21','#97713d','#c8a05d','#f1d8a0'],
 ['#34314d','#5b5486','#9b8cb9','#e6ce9b'],
 ['#482c2b','#87504c','#bd796e','#efc49b'],
 ['#293a3e','#496e75','#82a6a6','#e0d1a3'],
] as const;
const motifs=['M11 8h6v2h-4v3h4v2h-6z','M12 8h4v2h2v4h-2v2h-4v-2h-2v-4h2z','M10 8h2v6h6v2h-8z','M14 7l4 4-4 5-4-5z','M10 8h8v2h-3v6h-2v-6h-3z','M10 9h8v2h-8zm2 3h4v3h-4z','M14 7h2v4h3v2h-3v4h-2v-4h-3v-2h3z','M10 8h3v3h3V8h2v8h-2v-3h-3v3h-3z'];
export function dictionaryCover(id:string):string{
 const key=id;
 let h=0xcbf29ce484222325n;
 for(const c of key){h=BigInt.asUintN(64,(h^BigInt(c.codePointAt(0)!))*0x100000001b3n);}
 const n=(shift:number,mod:number)=>Number((h>>BigInt(shift))%BigInt(mod));
 const [edge,body,light,metal]=palette[n(0,palette.length)];
 const ink=palette[n(3,palette.length)][2];
 const rect=(x:number,y:number,w:number,h:number,fill:string)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>';
 const bits=rect(10,20,8,8,edge)+'<path fill="'+metal+'" d="'+Array.from({length:64},(_,i)=>((h>>BigInt(i))&1n)?'M'+(10+i%8)+' '+(20+Math.floor(i/8))+'h1v1h-1z':'').join('')+'"/>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="28" height="35" viewBox="0 0 28 35" shape-rendering="crispEdges">'+
 rect(3,2,22,30,'#171514')+rect(4,3,20,29,edge)+rect(6,29,18,4,'#d7c7a6')+rect(7,30,16,1,'#a39880')+
 rect(4,2,20,28,body)+rect(3,3,3,27,edge)+rect(6,3,1,26,light)+rect(8,4,14,1,metal)+rect(8,28,14,1,metal)+rect(8,5,1,23,light)+rect(21,5,1,23,edge)+
 rect(9,6,11,12,edge)+rect(10,7,9,10,ink)+'<path d="'+motifs[n(6,motifs.length)]+'" fill="'+metal+'"/>'+
 rect(9,19,10,10,light)+bits+rect(16+n(9,5),31,2,4,ink)+'</svg>';
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
