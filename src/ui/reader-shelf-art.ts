// Original line engravings, drawn on a common 84 × 61 plate. Silhouettes
// use the linen colour of their own cover. No external images or fonts.
const plates=[
  // Mountains in sunlight
  '<circle cx="56" cy="21" r="13"/><path d="M56 3V0M70 10l5-4m-2 14h7M42 8l-3-4"/><path fill="var(--cloth)" d="M3 48 30 13l15 18 10-10 26 27Z"/><path d="M15 33l14-7-2 5 7-5 5 7 6-2m-5 17 5-17 11 17m3-22-5 12m-27-7-8 17M6 52h71m-55 4h37m-26 4h16"/>',
  // Whale's-tail schooner under stars
  '<path d="M13 40h58l-9 10H25ZM42 39V4l-7 4h7M38 12 17 35h21c-6-10-1-18 0-23ZM46 35h19L46 10Z"/><path d="M5 53q5-4 10 0t10 0 10 0 10 0 10 0 10 0 10 0m-53 5q5-4 10 0t10 0 10 0 10 0M12 14h8m-4-4v8m47-8h8m-4-4v8"/><circle cx="10" cy="30" r=".8"/><circle cx="59" cy="16" r=".8"/>',
  // Owl
  '<path d="M21 7 37 15h10L63 7l-4 15c7 19-1 32-17 32S18 41 25 22ZM11 54h62m-42-3v6m4-6v6m14-6v6m4-6v6M30 37q12 10 24 0m-21 7 3 2 3-2 3 2 3-2 3 2 3-2M39 32l3 5 3-5Z"/><circle cx="34" cy="26" r="7"/><circle cx="50" cy="26" r="7"/><circle cx="34" cy="26" r="2" fill="currentColor"/><circle cx="50" cy="26" r="2" fill="currentColor"/><path d="M38 7h8m-4-4v8m28 12h6m-3-3v6M6 32h10m-5-5v10"/>',
  // Astrolabe
  '<circle cx="42" cy="30" r="24"/><circle cx="42" cy="30" r="21"/><path d="M42 1l5 24 23 5-23 5-5 24-5-24-23-5 23-5ZM26 14l16 16 16-16M26 46l16-16 16 16M5 30h6m62 0h6M42 1v58M14 30h56"/><circle cx="42" cy="30" r="4" fill="var(--cloth)"/>',
  // Waxing moon and firs
  '<path d="M54 5a14 14 0 1 0 13 16A16 16 0 0 1 54 5ZM11 49h62M25 9 15 26h6L9 43h32L29 26h6ZM25 20v29M47 25l-11 18h22ZM47 34v15m17-18-8 12h16ZM64 38v11m-49 5h53m-43 5h24M8 11h6m-3-3v6m23-8h6m-3-3v6m33 7h6m-3-3v6"/>',
  // Open volume and a plume
  '<path d="M8 22q18-4 34 8 15-12 34-8v27q-17-4-34 7-16-11-34-7ZM42 30v26M4 28v25q20-3 34 5m42-30v25q-20-3-34 5M14 29l17 4m-17 2 14 3m-14 3 8 2m46-14-17 4m17 2-14 3m14 3-8 2"/><path fill="var(--cloth)" d="M32 29Q27 11 56 2q-3 21-24 27Z"/><path d="M26 37 50 9M46 8v5l5 1"/>',
  // Lighthouse
  '<path d="M9 49h66M28 49l8-27h12l8 27M31 22h22m-19-3V11h16v8M30 11l12-8 12 8ZM11 9l18 6-18 6m62-12-18 6 18 6M36 25l14 7m-17 0 19 9m-21-2 19 10M13 54q5-4 10 0t10 0 10 0 10 0 10 0 10 0m-50 5h40"/>',
  // Poppy
  '<path d="M42 59Q39 37 43 23M42 47Q19 50 12 29q25 1 30 18Zm0 7q24 2 30-22-24 5-30 22ZM22 36l20 11m20-5L42 54"/><path d="M42 24Q22 25 24 9q5-2 11 0 7-12 14 0 6-2 11 0 3 16-18 15ZM34 9l5 11m10-11-4 11m-18 7q16 9 30 0M15 10v6m-3-3h6m49 10h8m-4-4v8"/>',
  // Ringed planet
  '<circle cx="42" cy="31" r="22"/><path d="M22 18Q44 21 55 13M21 25Q43 30 60 17M28 48Q45 50 62 37M20 31C-22 60 54 42 74 25Q88 12 61 19M60 22C92 15 31 44 14 42Q10 41 20 34M8 14h10m-5-5v10m49 32h10m-5-5v10M50 4h6m-3-3v6"/><circle cx="71" cy="33" r=".8"/><circle cx="24" cy="55" r=".8"/>',
  // Oak
  '<path d="M12 53h60m-49 4h38m-29 3h20M39 54l2-32 2 32M41 38 26 26m16 10 14-13m-26 7-1-8m18 9 10-1M38 43q-6 4-10-2-9 5-12-4-10-5-2-13-3-9 8-10 2-8 12-6 7-10 16 0 11-2 12 6 11 1 8 10 8 8-2 13-3 9-12 4-4 6-10 2M42 25l-5-7m5 7 6-8"/>'
];
const pigments=[
  ['#205754','#f1cd8a'],['#773c31','#f7d49b'],['#263f60','#e7c585'],['#593952','#efbd93'],
  ['#4b5535','#f2d394'],['#873b49','#ffd3a0'],['#7c4a28','#fed890'],['#3b435f','#fae0aa'],
  ['#2b525c','#e4d7a6'],['#6a4227','#f1d395']
];
export function coverArt(title:string,author:string,index:number){
  const el=document.createElement('span');
  el.className='bound-cover';
  const [cloth,gold]=pigments[index%pigments.length];
  el.style.setProperty('--cloth',cloth);el.style.setProperty('--foil',gold);
  const frame=document.createElement('span');frame.className='bound-frame';
  const name=document.createElement('strong');name.textContent=title;name.dir='auto';
  const writer=document.createElement('span');writer.textContent=author;writer.dir='auto';
  name.style.setProperty('--title-size',title.length>45?'13px':title.length>29?'15px':title.length>16?'17px':'20px');
  const stamp=document.createElement('span');
  stamp.innerHTML='<svg viewBox="0 0 84 61" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">'+
    plates[(index+3*Math.floor(index/plates.length))%plates.length]+'</svg>';
  frame.append(writer,name,stamp);
  el.append(frame);
  return el;
}
