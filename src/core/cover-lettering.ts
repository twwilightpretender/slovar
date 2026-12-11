// Original uppercase pixel lettering. The rows are drawn on the cover's pixel grid.
const letters: Record<string, string> = {
  A:'010/101/111/101/101', B:'110/101/110/101/110', C:'011/100/100/100/011',
  D:'110/101/101/101/110', E:'111/100/110/100/111', F:'111/100/110/100/100',
  G:'0111/1000/1011/1001/0111', H:'101/101/111/101/101', I:'1/1/1/1/1',
  J:'001/001/001/101/010', K:'101/101/110/101/101', L:'100/100/100/100/111',
  M:'10001/11011/10101/10001/10001', N:'1001/1101/1011/1001/1001',
  O:'010/101/101/101/010', P:'110/101/110/100/100', Q:'0110/1001/1001/1011/0111',
  R:'110/101/110/101/101', S:'011/100/010/001/110', T:'111/010/010/010/010',
  U:'101/101/101/101/111', V:'101/101/101/101/010', W:'10001/10001/10101/10101/01010',
  X:'101/101/010/101/101', Y:'101/101/010/010/010', Z:'111/001/010/100/111',
  0:'111/101/101/101/111', 1:'010/110/010/010/111', 2:'110/001/010/100/111',
  3:'110/001/010/001/110', 4:'101/101/111/001/001', 5:'111/100/110/001/110',
  6:'011/100/110/101/010', 7:'111/001/010/010/010', 8:'010/101/010/101/010',
  9:'010/101/011/001/110',
  Æ:'01111/10100/11110/10100/10111', Œ:'01111/10100/10110/10100/01111',
  Ø:'0111/1011/1101/1001/1110', Ł:'100/110/100/100/111',
  Đ:'0110/0101/1101/0101/0110', Ð:'0110/0101/1101/0101/0110',
  Þ:'100/110/101/110/100', ẞ:'0111/1000/1010/1001/1010',
  Б:'111/100/110/101/110', Г:'111/100/100/100/100',
  Д:'01110/01010/01010/11111/10001', Ж:'10101/10101/01110/10101/10101',
  З:'110/001/010/001/110', И:'1001/1001/1011/1101/1001',
  Л:'011/101/101/101/101', П:'111/101/101/101/101',
  У:'101/101/011/001/110', Ф:'00100/01110/10101/01110/00100',
  Ц:'1010/1010/1010/1010/1111', Ч:'101/101/011/001/001',
  Ш:'10101/10101/10101/10101/11111', Щ:'101010/101010/101010/111110/000011',
  Ъ:'1100/0100/0110/0101/0110', Ы:'10001/10001/11001/10101/11001',
  Ь:'100/100/110/101/110', Э:'110/001/011/001/110',
  Ю:'10110/11001/11001/11001/10110', Я:'011/101/011/101/101',
  Є:'011/100/110/100/011', Ђ:'1110/1000/1110/1001/1001',
  Љ:'01100/10100/10110/10101/10110', Њ:'10100/10100/11110/10101/10110',
  Ћ:'1110/0100/0110/0101/0101', Џ:'101/101/101/111/010',
  Δ:'010/101/101/101/111', Θ:'01110/10001/11111/10001/01110',
  Λ:'010/101/101/101/101', Ξ:'111/000/111/000/111', Σ:'111/100/010/100/111',
  Φ:'00100/01110/10101/01110/00100', Ψ:'10101/10101/01110/00100/00100',
  Ω:'01110/10001/10001/01010/11011',
  '&':'0100/1010/0101/1010/0111', "'":'1/1/0/0/0', '…':'00000/00000/00000/00000/10101',
};

// Letterforms shared by more than one script.
const aliases: Record<string, string> = {
  А:'A', В:'B', Е:'E', К:'K', М:'M', Н:'H', О:'O', Р:'P', С:'C', Т:'T', Х:'X',
  І:'I', Ј:'J', Ѕ:'S', Ґ:'Г',
  Α:'A', Β:'B', Γ:'Г', Ε:'E', Ζ:'Z', Η:'H', Ι:'I', Κ:'K', Μ:'M',
  Ν:'N', Ο:'O', Π:'П', Ρ:'P', Τ:'T', Υ:'Y', Χ:'X',
};
const accents: Record<string, string> = {
  '\u0300':'100/010', '\u0301':'001/010', '\u0302':'010/101', '\u0303':'011/110',
  '\u0304':'000/111', '\u0306':'101/010', '\u0307':'000/010', '\u0308':'000/101',
  '\u0309':'011/010', '\u030a':'010/101', '\u030b':'0101/1010', '\u030c':'101/010',
  '\u0313':'010/001', '\u0314':'010/100', '\u0342':'011/110',
};
const below: Record<string, string> = { '\u0323':'010', '\u0327':'010/100', '\u0328':'010/001' };

interface Glyph {
  body: string;
  width: number;
  above?: string;
  below?: string;
}

function glyph(character: string): Glyph | undefined {
  const [base, ...marks] = character.normalize('NFD');
  const body = letters[aliases[base] ?? base];
  if (!body) return undefined;
  const above = marks.includes('\u0308') && marks.includes('\u0301')
    ? '001/101' : marks.map(mark => accents[mark]).find(Boolean);
  return {body, width: body.indexOf('/') * 2, above, below: marks.map(mark => below[mark]).find(Boolean)};
}

const lineWidth = 40;
const gap = 2;
const wordGap = 4;
const maxLines = 3;
const widthOf = (word: Glyph[]) => word.reduce((sum, letter) => sum + letter.width + gap, -gap);
type Line = {glyph: Glyph; x: number}[];

function titleLines(id: string): Line[] {
  const basename = id.slice(Math.max(id.lastIndexOf('/'), id.lastIndexOf('\\')) + 1);
  const title = basename.replace(/\.(?:dsl(?:\.dz)?|mdx|ifo|slob|bgl|gls)$/i, '');
  const words: Glyph[][] = [];
  let word: Glyph[] = [];
  for (const [character] of title.toUpperCase().replace(/’/g, "'").matchAll(/\P{M}\p{M}*/gu)) {
    const letter = glyph(character);
    if (letter) word.push(letter);
    else if (word.length) {
      words.push(word);
      word = [];
    }
  }
  if (word.length) words.push(word);
  if (!words.length) words.push(Array.from('DICT', letter => glyph(letter)!));

  const lines: Line[] = [[]];
  let line = lines[0], end = 0;
  const nextLine = () => {
    line = [];
    lines.push(line);
    end = 0;
  };
  for (const letters of words) {
    const width = widthOf(letters);
    if (end && (width > lineWidth || end + wordGap + width > lineWidth)) nextLine();
    else if (end) end += wordGap;
    for (const letter of letters) {
      if (end + letter.width > lineWidth) nextLine();
      if (lines.length > maxLines) {
        const last = lines[maxLines - 1], dots = glyph('…')!;
        // Keep the left edge of the truncated line and free space for the ellipsis.
        while (last.at(-1)!.x + last.at(-1)!.glyph.width + gap + dots.width > lineWidth) last.pop();
        const tail = last.at(-1)!;
        last.push({glyph: dots, x: tail.x + tail.glyph.width + gap});
        return lines.slice(0, maxLines);
      }
      line.push({glyph: letter, x: end});
      end += letter.width + gap;
    }
    end -= gap;
  }
  return lines;
}

function pixels(bitmap: string, x: number, y: number, scale: number): string {
  return bitmap.split('/').map((row, i) => Array.from(row.matchAll(/1+/g), ({0: run, index}) => {
    const width = run.length * scale;
    return `M${x + index * scale} ${y + i * scale}h${width}v${scale}h-${width}z`;
  }).join('')).join('');
}

export function coverLettering(id: string): string {
  const lines = titleLines(id);
  const top = 37 - Math.floor(lines.length * 14 / 2);
  return lines.map((line, i) => {
    const last = line.at(-1)!;
    const left = 17 + Math.floor((lineWidth - last.x - last.glyph.width) / 2);
    const y = top + i * 14;
    return line.map(({glyph, x}) => {
      const start = left + x;
      const mark = (pattern: string, row: number) =>
        pixels(pattern, start + Math.floor((glyph.width - pattern.split('/')[0].length) / 2), row, 1);
      return pixels(glyph.body, start, y + 2, 2)
        + (glyph.above ? mark(glyph.above, y) : '')
        + (glyph.below ? mark(glyph.below, y + 12) : '');
    }).join('');
  }).join('');
}
