"""Build the original Platinum 5x7 UI font from the approved SVG glyphs."""
import re
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
root=Path(__file__).resolve().parents[1]
src=(root/'src/ui/platinum-pixel.ts').read_text(encoding='utf-8')
patterns={}
for bare,quoted,rows in re.findall(r"(?:(\w)|'([^']+)'):\[([^\]]+)\]",src):
    bits=re.findall(r"'([01]+)'",rows)
    if len(bits)==7: patterns[bare or quoted]=bits
for key,alias in re.findall(r"(\w):glyph\.(\w)",src):
    patterns[key]=patterns[alias]
digits=['01110 10001 10011 10101 11001 10001 01110','010 110 010 010 010 010 111','01110 10001 00001 00010 00100 01000 11111','11110 00001 00001 01110 00001 00001 11110','00010 00110 01010 10010 11111 00010 00010','11111 10000 10000 11110 00001 00001 11110','01110 10000 10000 11110 10001 10001 01110','11111 00001 00010 00100 01000 01000 01000','01110 10001 10001 01110 10001 10001 01110','01110 10001 10001 01111 00001 00001 01110']
for i,bits in enumerate(digits):patterns[str(i)]=bits.split()
for char,bits in {'-':'000 000 000 111 000 000 000',':':'0 1 1 0 1 1 0','·':'0 0 0 1 0 0 0','+':'00000 00100 00100 11111 00100 00100 00000','?':'01110 10001 00001 00010 00100 00000 00100','!':'1 1 1 1 1 0 1','(':'001 010 100 100 100 010 001',')':'100 010 001 001 001 010 100'}.items():patterns[char]=bits.split()
assert all(c in patterns for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789')
glyphs={};metrics={};mapping={}
for name in ['.notdef','space']:
    glyphs[name]=TTGlyphPen(None).glyph();metrics[name]=(380,0)
mapping[32]='space';mapping[160]='space'
for char,rows in sorted(patterns.items()):
    name=f'u{ord(char):04X}'; pen=TTGlyphPen(None)
    # Merge horizontal runs into contours, avoiding overlapping rectangles.
    for y,row in enumerate(rows):
        for run in re.finditer(r'1+',row):
            l=40+run.start()*100;r=40+run.end()*100;b=600-y*100;t=b+100
            pen.moveTo((l,b));pen.lineTo((l,t));pen.lineTo((r,t));pen.lineTo((r,b));pen.closePath()
    if char=='Й':
        # The base remains exactly seven rows, with a separate compact breve.
        for i,b,t in [(1,825,900),(2,750,825),(3,825,900)]:
            l=40+i*100;r=l+100
            pen.moveTo((l,b));pen.lineTo((l,t));pen.lineTo((r,t));pen.lineTo((r,b));pen.closePath()
    glyphs[name]=pen.glyph();metrics[name]=(max(map(len,rows))*100+100,40)
    mapping[ord(char)]=name
    if len(char.lower())==1:mapping[ord(char.lower())]=name
fb=FontBuilder(1000,isTTF=True);fb.setupGlyphOrder(list(glyphs));fb.setupCharacterMap(mapping);fb.setupGlyf(glyphs);fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=850,descent=-150)
fb.setupNameTable({'familyName':'Platinum Pixel UI','styleName':'Regular','uniqueFontIdentifier':'PlatinumPixelUI-1.0','fullName':'Platinum Pixel UI','psName':'PlatinumPixelUI-Regular','version':'Version 1.0'})
fb.setupOS2(sTypoAscender=850,sTypoDescender=-150,usWinAscent=900,usWinDescent=150,sCapHeight=700,sxHeight=700)
fb.setupPost()
# Check baseline, body width and all base outlines are identical.
base=glyphs['u0418'];breve=glyphs['u0419']
assert patterns['Й']==patterns['И']
assert metrics['u0418']==metrics['u0419']
assert list(breve.coordinates)[:len(base.coordinates)]==list(base.coordinates)
assert max(y for _,y in base.coordinates)==700
assert max(y for _,y in breve.coordinates)==900
# Node already ships Brotli; avoid installing an extra Python dependency.
from fontTools.ttLib import woff2
if not woff2.haveBrotli:
    import subprocess
    from types import SimpleNamespace
    def compress(data, mode=0):
        return subprocess.run(['node','-e',"const z=require('node:zlib'),f=require('node:fs');process.stdout.write(z.brotliCompressSync(f.readFileSync(0),{params:{[z.constants.BROTLI_PARAM_MODE]:Number(process.argv[1]),[z.constants.BROTLI_PARAM_QUALITY]:11}}))",str(mode)],input=bytes(data),stdout=subprocess.PIPE,check=True).stdout
    woff2.brotli=SimpleNamespace(compress=compress,MODE_FONT=2,MODE_TEXT=1)
    woff2.haveBrotli=True
fb.font.flavor='woff2'
out=root/'src/assets/platinum-pixel-ui.woff2';fb.save(out);print(out.name,out.stat().st_size)
