"""Conservative additional evidence of transitive French uses.
Source: French Wiktionary category memberships, CC BY-SA 4.0.
No definitions or conjugation tables copied; retain page IDs and provenance.
Input is three JSON snapshots from the MediaWiki categorymembers API.
"""
import gzip
import hashlib
import json
import zipfile
from pathlib import Path
import sys
import unicodedata
from fr_data import OUT, verify, write_parts

SOURCES = {
    'transitive': ('Verbes transitifs en français', '01bb754f60d45959eed138dab7a0198f563cdf2bb243cd8852ebc362cc58a26a'),
    'pronominal': ('Verbes pronominaux en français', 'a4f7306a2d128ead63f3f36a328a279d853264fedc82df9ef0d8932d27ad0e61'),
    'etre': ('Verbes en français à auxiliaire être', '39557bb41c97cb9baf821203c1cf8232107c641d13c99dfa1404d9896d462bfe'),
}
def load_snapshot(folder, key):
    name, digest = SOURCES[key]
    if folder.is_file():
        with zipfile.ZipFile(folder) as archive:
            raw = archive.read(key + '.json')
        assert hashlib.sha256(raw).hexdigest() == digest
        data = json.loads(raw)
    else:
        p = folder / (key + '.json')
        verify(p, digest)
        data = json.loads(p.read_text(encoding='utf8'))
    assert data['title'] == name and data['retrieved'] == '2026-12-03'
    assert all(x['ns'] == 0 and isinstance(x['pageid'], int) for x in data['members'])
    return {unicodedata.normalize('NFC', x['title']): x['pageid'] for x in data['members']}

def build(folder):
    transitive, pron, etre = (load_snapshot(folder, k) for k in SOURCES)
    tags = json.loads((OUT / 'frames.json').read_text(encoding='utf8'))
    with gzip.open(OUT / 'lefff-frames.gz', 'rt', encoding='utf8') as f:
        frames = json.load(f)['records']
    old = json.loads((OUT / 'lefff.json').read_text(encoding='utf8'))['records']
    lemmas = set()
    for path in OUT.glob('entries-*.gz'):
        with gzip.open(path, 'rt', encoding='utf8') as f:
            for lemma, _ in json.load(f).values():
                if lemma[2] == 'Verbe' and lemma[3] not in ('impersonnel', 'défectif') and not lemma[0].startswith(('se ', 's’', "s'")):
                    lemmas.add(lemma[0])
    records = {w: transitive[w] for w in lemmas if w in transitive and w not in pron and w not in etre and w not in tags and 'v:'+w not in frames and w not in old}
    payload = {'retrieved':'2026-12-03','license':'CC BY-SA 4.0','source':'https://fr.wiktionary.org/wiki/Catégorie:Verbes_transitifs_en_français','rule':'https://vitrinelinguistique.oqlf.gouv.qc.ca/24224/la-grammaire/le-verbe/auxiliaires/emploi-des-auxiliaires-avoir-et-etre','snapshots':{k:{'category':v[0],'sha256':v[1],'count':len(s)} for (k,v),s in zip(SOURCES.items(),(transitive,pron,etre))},'records':records}
    write_parts({'wiktionary-aux.json':payload})
    print(len(records),'additional exact spellings with transitive category evidence')

if __name__ == '__main__':
    build(Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).with_name('snapshots')/'wiktionary-aux-2026-12-03.zip')
