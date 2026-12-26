"""Reproduce the offline release preview using only checked-in assets."""
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
import sys

here = Path(__file__).resolve().parent
repo = here.parents[1]
read = lambda file: file.read_text(encoding='utf-8')
inline = lambda blob: b64encode(blob).decode('ascii')


def illustration():
    ui = repo/'src/ui'
    desk = read(ui/'platinum-desk.svg')
    slot = '<g data-piece="tomes">'
    assert desk.count(slot) == 1
    desk = desk.replace(slot,read(ui/'room-seasons.svg')+slot)
    return desk.replace('</svg>',read(ui/'room-prizes.svg')+'</svg>')


def sample(entry):
    assert entry['author'] and 'Общественное достояние' in entry['rights']
    text = entry['text']
    cards = []
    for c in entry['lesson']['cards']:
        word = c['front']
        match = re.search(r'(?<!\w)'+re.escape(word)+r'(?!\w)',text)
        if not match:
            raise ValueError(word)
        gloss, quotation = c['back'].split('\n\n')
        if quotation not in text or word not in quotation:
            raise ValueError('Missing source for '+word)
        cards.append(dict(start=match.start(),word=word,gloss=gloss,quotation=quotation))
    cards.sort(key=lambda c:c['start'])
    end = 0
    pieces = []
    # Slice here so Python and the browser need not agree on Unicode indexing.
    for c in cards:
        pos = c.pop('start')
        if pos<end:
            raise ValueError('Overlapping terms')
        pieces.append(text[end:pos])
        end=pos+len(c['word'])
    pieces.append(text[end:])
    if len(cards)!=10:
        raise ValueError('Expected ten study cards')
    fields = ['language','title','level','theme','translation','question','answer']
    return {**{k:entry[k] for k in fields}, 'cards':cards, 'pieces':pieces}


def build():
    if json.loads(read(here.parent/'package.json'))['version']!='1.0.0-rc.3':
        raise ValueError('Update version, release notes and download links before packaging')
    catalogue = {item['id']:item for item in json.loads(read(repo/'src/editions/catalogue.json'))}
    entries = [catalogue[k] for k in ('en-01','fr-04','de-01')]
    data = json.dumps(list(map(sample,entries)),ensure_ascii=False,separators=(',',':'))
    fallback = ''.join(
        f'<article><h3 lang="{e["language"]}">{escape(e["title"])}</h3>'
        f'<p lang="{e["language"]}">{escape(e["text"])}</p>'
        f'<details><summary>Перевод</summary><p>{escape(e["translation"])}</p></details></article>'
        for e in entries)
    font=inline((repo/'src/assets/SourceSerif4Variable-Roman.woff2').read_bytes())
    script=read(here/'lesson.js')
    values={
        'TITLE_ICON':inline((repo/'public/assets/platinum-brand/icon-192.png').read_bytes()),
        'STYLES':read(here/'preview.css').replace('__SERIF__',font),
        'FONT_LICENSE':escape(read(repo/'public/fonts/SourceSerif4-OFL.txt')),
        'DESK':illustration(),
        'CAPTURE':inline((here/'editions-043.png').read_bytes()),
        'CHAPTER':inline((here/'epub-06.png').read_bytes()),
        'ROUTE':inline((here/'path-06.png').read_bytes()),
        'LESSONS':data.replace('<',r'\u003c'),
        'FALLBACK':fallback,
        'SCRIPT_HASH':inline(sha256(script.encode('utf8')).digest()),
        'SCRIPT':script
    }
    return re.sub(r'@@([A-Z_]+)@@',lambda m:values[m.group(1)],read(here/'template.html'))


if __name__ == '__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Usage: python3 desktop/showcase/build.py <output>/Platinum-Preview.html')
    path=Path(sys.argv[1])
    path.write_bytes(build().encode('utf-8'))
    print(f'{path.name} · {path.stat().st_size} bytes')
