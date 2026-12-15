import {coverLettering} from './cover-lettering';
import {stamp, stamps, type Stamp} from './binding-art';

// Spine shadow, dyed leather, highlight, blind tooling, gilt, and silk ribbon.
const palettes = [
  ['#15203c','#284581','#648fcd','#3c5fa2','#ffd37e','#e95450'],
  ['#152e2d','#146052','#53b18b','#257d67','#ffd78c','#f09d46'],
  ['#40172b','#8b2340','#de6372','#b33951','#ffd886','#51c1bc'],
  ['#472012','#904022','#e78547','#b55830','#ffe19d','#49b2bc'],
  ['#301735','#633879','#af74bd','#844d97','#ffe599','#e8654d'],
  ['#102e3d','#10617a','#4ab2bc','#1b8094','#ffd985','#ea5d49'],
  ['#381f25','#633634','#ac6960','#864541','#ffca78','#e95450'],
  ['#212038','#3e4263','#827bb1','#535881','#ffe1a0','#ec8641'],
] as const;

function fingerprint(id: string): bigint {
  let hash = 0xcbf29ce484222325n;
  for (const character of id) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(character.codePointAt(0)!)) * 0x100000001b3n);
  }
  return hash;
}

const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path fill="${fill}" d="${d}"/>`;

function tooling(hash: bigint): string {
  // Four positions per impression encode the hash along the foot and spine.
  const spineRows = [16, 18, 20, 22, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 48, 50];
  let d = '';
  for (let i = 0; i < spineRows.length; i++) {
    const foot = Number((hash >> BigInt(2 * i)) & 3n);
    const spine = Number((hash >> BigInt(32 + 2 * i)) & 3n);
    d += `M${21 + 2 * i} ${58 + foot}h1v1h-1zM${6 + spine} ${spineRows[i]}h1v1h-1z`;
  }
  return d;
}

function binding(hash: bigint, palette: number, panel: string): string {
  const [shadow, leather, edge, emboss, gold, ribbon] = palettes[palette];
  const bookmark = 21 + Number((hash >> 3n) & 15n);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="80" viewBox="0 0 64 80" shape-rendering="crispEdges">'
    // Board silhouette and paper block, visible below the front cover.
    + path('M7 4h53v70H9v2H5v-6H3V10h2V6h2z', '#181617')
    + rect(9, 63, 50, 11, shadow)
    + rect(13, 65, 45, 7, '#c2b08b')
    + rect(14, 66, 43, 2, '#e4d7b6')
    + rect(16, 69, 42, 1, '#9d8b6d')
    + rect(14, 71, 44, 1, '#e9d8b3')
    + rect(8, 63, 5, 10, edge)
    + path(`M${bookmark} 70h6v9h-1v-1h-1v-1h-2v1h-1v1h-1z`, ribbon)
    + rect(bookmark, 70, 1, 7, gold)
    // Rounded spine, raised bands, and bevel of the leather face.
    + rect(5, 8, 9, 56, shadow)
    + rect(7, 7, 3, 57, leather)
    + rect(11, 6, 48, 59, leather)
    + path('M12 6h47v2H13v56h-2V8h1z', edge)
    + path('M58 8h1v57H13v-1h45z', shadow)
    + path('M6 12h4v3H6zm0 11h4v2H6zm0 22h4v2H6zm0 12h4v3H6z', edge)
    + path('M6 14h4v1H6zm0 9h4v1H6zm0 22h4v1H6zm0 14h4v1H6z', gold)
    // Brass corner protectors, with studs and a recessed panel.
    + path('M15 9h43v55H15zm1 1v53h41V10z', gold)
    + path('M16 10h41v1H16zm0 52h41v1H16z', emboss)
    + path('M14 8h8v2h-4v2h-2v4h-2zM58 8h-8v2h4v2h2v4h2zM14 64v-8h2v4h2v2h4v2zM58 64v-8h-2v4h-2v2h-4v2z', gold)
    + path('M15 9h2v2h-2zM55 9h2v2h-2zM15 61h2v2h-2zM55 61h2v2h-2z', shadow)
    + path(tooling(hash), emboss)
    + panel + '</svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function flourish(y: number, fill: string): string {
  return path(`M35 ${y}h3v1h1v2h-1v1h-3v-1h-1v-2h1zM23 ${y+1}h9v2h-9zm18 0h9v2h-9z`, fill);
}

export function dictionaryCover(id: string): string {
  const hash = fingerprint(id);
  const palette = Number(hash & 7n);
  const [shadow,,,, gold] = palettes[palette];
  const mark = stamps[Number((hash >> 9n) % BigInt(stamps.length))];
  const title = coverLettering(id);
  // Lettering is vertically centred. Respect all three lines, including accents.
  const top = Number(/^M\d+ (\d+)/.exec(title)?.[1]);
  const crest = top >= 30 ? stamp(mark, 12, 1.5)
    : top >= 23 ? stamp(mark, 11, 1) : flourish(11, gold);
  const foot = top >= 30 ? 50 : top >= 23 ? 53 : 58;
  return binding(hash, palette, crest
    + `<g transform="translate(0 1)">${path(title, shadow)}</g>`
    + `<g class="cover-title">${path(title, '#fff0cc')}</g>`
    + flourish(foot, gold));
}

const languages = ['FR','DE','EN','LA','GRC'];
const firstWords: Stamp[] = ['rose','book','globe','scroll','lyre'];
const topics: Stamp[] = [
  'cottage','heart','hourglass','globe','cottage','rose',
  'key','ship','ink','heart','temple','quill',
  'hourglass','heart','temple','ship','lamp','lyre',
  'scroll','globe','cottage','hourglass','book','ink','quill','key',
];
const classics: Stamp[] = ['heart','ink','globe','temple','lamp','scroll','hourglass','key'];
const grammarMarks: Stamp[] = ['ink','quill','scroll','key'];

export function lessonCover(code: string): string {
  if (!/^(?:[01][1-5]|[1-5]\d{2})$/.test(code)) return dictionaryCover(code);
  const starter = code.length === 2;
  const language = Number(code[starter ? 1 : 0]) - 1;
  const slot = starter ? 0 : Number(code.slice(1));
  const grammar = starter ? code[0] === '1' : (slot >= 31 && slot <= 33) || slot >= 75;
  const mark = grammar ? grammarMarks[slot % grammarMarks.length]
    : starter ? firstWords[language]
    : language >= 3 && slot >= 19 && slot <= 26 ? classics[slot - 19]
    : topics[slot - 1] ?? stamps[slot % stamps.length];
  const [shadow,,,, gold] = palettes[language];
  const label = (text: string, top: number, fill: string) =>
    `<g transform="translate(0 ${top - 32})">${path(coverLettering(text), fill)}</g>`;
  // Grammar volumes carry a pale cartouche and a red wax seal.
  const panel = rect(21, 11, 31, 14, grammar ? gold : shadow)
    + label(languages[language], 13, grammar ? shadow : '#fff0cc')
    + stamp(mark, 27, 2, grammar ? 34 : 37)
    + (grammar ? path('M47 42h5v2h2v5h-2v2h-5v-2h-2v-5h2z', '#e64535')
      + rect(48, 45, 3, 3, gold) : '')
    + path(starter ? 'M22 53h2v2h2v2h-2v2h-2v-2h-2v-2h2zm27 0h2v2h2v2h-2v2h-2v-2h-2v-2h2z'
      : 'M20 55h6v2h-6zm27 0h6v2h-6z', gold)
    + label(code.slice(-2), 51, '#fff0cc');
  return binding(fingerprint(code), language, panel);
}
