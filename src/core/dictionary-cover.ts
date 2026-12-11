import {coverLettering} from './cover-lettering';

// Spine shadow, leather, raised edge, blind tooling, gilt, and ribbon.
const palettes = [
  ['#352019','#633b2a','#9b6447','#84523a','#cdb07b','#ac6952'],
  ['#192631','#2f485e','#577891','#405b71','#b3c9cc','#ab6554'],
  ['#172f29','#305448','#5a8371','#426b5b','#c4c89e','#b27853'],
  ['#33202d','#57384e','#8d647d','#714d66','#d3acaa','#a58051'],
  ['#352a17','#594827','#8d7749','#725e37','#d5ba7b','#8b614e'],
  ['#23233a','#424263','#6e6e98','#555579','#c3bbd5','#ac8051'],
  ['#351f21','#633538','#9a6460','#804a4c','#d6ae90','#947854'],
  ['#1d2c2d','#365153','#648484','#4b6869','#b2ccbb','#aa6959'],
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

export function dictionaryCover(id: string): string {
  const hash = fingerprint(id);
  const [shadow, leather, edge, emboss, gold, ribbon] = palettes[Number(hash & 7n)];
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
    // Double rule, stepped corners, and a gilt ornament above the title.
    + path('M15 9h42v55H15zm1 1v53h40V10z', gold)
    + path('M17 11h38v1H17zm0 51h38v1H17zm0-48h1v44h-1zm37 0h1v44h-1z', emboss)
    + path('M17 12h4v1h-3v3h-1zm34 0h4v4h-1v-3h-3zM17 56h1v3h3v1h-4zm37 0h1v4h-4v-1h3z', gold)
    + path('M35 12h2v1h1v2h-1v1h-2v-1h-1v-2h1zm-5 1h2v2h-2zm10 0h2v2h-2z', gold)
    + path(tooling(hash), emboss)
    + `<g class="cover-title">${path(coverLettering(id), '#fff0cc')}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
