// The same 168-pixel grid as the desk. A single shared outline separates
// neighbouring bindings. Each six-volume set leaves two pixels for a divider.
const bindings=[
  // width, height, cloth
  [6,12,0],[4,10,1],[5,11,2],[5,9,3],[4,9,4],[6,13,5],
  [5,11,2],[6,12,6],[4,10,1],[4,11,3],[6,12,0],[5,10,4],
  [4,10,5],[5,12,3],[6,13,2],[5,11,1],[6,11,6],[4,9,0],
  [5,9,4],[4,10,2],[6,12,5],[4,10,3],[5,11,0],[6,13,1],
] as const;
export const maxBooks=bindings.length;
const cloth=[
  ['#ac3546','#f47755'],['#337571','#81d2a9'],['#59508a','#ac92cf'],
  ['#ba552b','#ffaf49'],['#275777','#5ca7c1'],['#7c3362','#d47784'],['#467154','#a2c065'],
] as const;
const wood=[
  // frame, trim and shadow follow Oak, Cedar, Twilight and Amber.
  ['#ac6141','#edab61','#70343a'],['#468076','#aacc89','#255056'],
  ['#815890','#d399be','#532f55'],['#ce7829','#ffd76b','#903f29'],
] as const;
const ink='#392436',gold='#ffc466',glint='#fff1b7';
const path=(fill:string,d:string)=>`<path fill="${fill}" d="${d}"/>`;

function tooling(index:number,w:number,h:number){
  const ring=(y:number)=>`M1 ${y}h${w-1}v1H1z`;
  const pair=ring(2)+ring(h-2);
  if(w===6){
    // Wide bindings carry a star, a gilded lozenge or a paper label.
    if(index===5||index===14||index===20)
      return path(gold,pair+'M3 4h1v1h1v1H4v1H3V6H2V5h1z')+path(glint,'M3 5h1v1H3z');
    if(index===7||index===16)
      return path(gold,ring(h-2)+ring(h-4))+path(glint,'M2 3h3v3H2z')+path(ink,'M3 4h1v1H3z');
    return path(gold,pair+'M3 4h1v1h1v2H4v1H3V7H2V5h1z')+path(ink,'M3 5h1v2H3z');
  }
  if(w===5){
    if(index%2===0)return path(gold,pair+'M2 4h2v2H2z');
    return path(glint,'M1 3h3v2H1z')+path(gold,ring(h-2));
  }
  return index%2===0?path(gold,pair):path(glint,'M2 3h1v3H2z');
}

function book(index:number,x:number){
  const [w,h,color]=bindings[index];
  const [body,highlight]=cloth[color];
  return `<g data-book="${index+1}" transform="translate(${x} ${13-h})">`+
    path(ink,`M1 0h${w-1}v1h1v${h-1}H0V1h1z`)+
    path(body,`M1 1h${w-1}v${h-1}H1z`)+
    path(highlight,`M1 1h${w-1}v1H2v${h-3}H1z`)+
    tooling(index,w,h)+'</g>';
}

export function wordShelf(books:number,scene:number):SVGSVGElement{
  const count=Number.isFinite(books)?Math.min(maxBooks,Math.max(0,Math.floor(books))):0;
  const theme=Number.isInteger(scene)&&scene>=0&&scene<wood.length?scene:0;
  const [frame,trim,shade]=wood[theme];
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','pd-word-shelf');
  svg.setAttribute('viewBox','0 0 168 18');
  svg.setAttribute('shape-rendering','crispEdges');
  svg.setAttribute('aria-hidden','true');
  svg.dataset.scene=String(theme);
  svg.dataset.books=String(count);
  // Only fixed colours, integer coordinates and indices enter this markup.
  let art=
    // Raised ends, a recessed rail and a bevelled shelf.
    path(ink,'M3 13h4v-2h10V4h4v6h126V4h4v7h10v2h4v3h-4v1h-12v1h-7v-1H26v1h-7v-1H7v-1H3z')+
    path(shade,'M4 14h160v1h-4v1H8v-1H4zM8 12h12V5h-2v6H8zM148 5h2v6h10v2h-12zM21 11h126v2H21z')+
    path(frame,'M4 14h160v1H4zM18 5h2v7h-2zM148 5h2v7h-2zM21 11h126v1H21z')+
    path(trim,'M4 14h24v1H4zm31 0h15v1H35zm21 0h30v1H56zm40 0h4v1h-4zm10 0h24v1h-24zm30 0h10v1h-10zm15 0h13v1h-13zM18 5h2v1h-2zM148 5h2v1h-2z')+
    // Gilt moon and sun bookends.
    path(ink,'M8 11V9H6V7H5V4h1V2h2V1h5v2h-2v3h1v1h3V6h2v3h-1v2h-2v1H8zM153 11V9h-1V5h1V4h1V3h4v1h1v1h1v4h-1v2z')+
    path(gold,'M8 3h2v4h1v1h4v1h-2v1H9V9H8V8H7V7H6V4h2zM154 5h4v1h1v3h-1v1h-4V9h-1V6h1zM15 1h1v1h1v1h-1v1h-1V3h-1V2h1zM155 0h2v2h-2zM161 6h2v1h-2zM160 2h2v1h-2zM151 2h1v1h-1zM160 10h2v1h-2z')+
    path(glint,'M8 3h2v1H8zM7 4h1v3H7zM154 6h2v2h-2z');
  let x=21;
  for(let i=0;i<maxBooks;i++){
    if(i<count)art+=book(i,x);
    else if(i%6===2){
      art+=path(trim,`M${x+4} 4h1v1h1v1h-1v1h-1V6h-1V5h1zM${x+10} 2h1v1h-1z`);
      if(i-2>=count)art+=path(trim,`M${x-4} 7h1v1h-1z`);
    }
    x+=bindings[i][0];
    if(i%6===5){
      const gem=x-15;
      art+=path(ink,`M${gem-2} 14h5v2h-5z`)+path(i<count?gold:shade,`M${gem-1} 14h3v1h-3z`);
      x+=2;
    }
  }
  svg.innerHTML=art;
  return svg;
}
