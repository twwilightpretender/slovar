"""python -B tools/build-classics.py UNI_DIR ARCHIVE_DIR [OUTPUT_DIR]"""
from classic_sources import latinflexi, perseus, notice
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import sys
import unicodedata as ud
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'la': ('lat', '7aed5a2fd17c29474e85e315d42654d1794a3d3efc956b387714ca601a608a2b'),
    'grc': ('grc', '09ff9231d90dbe481942bba143f04800ab919a31ab11801c01301488605cadd9'),
}


def fold(word):
    return ''.join(c for c in ud.normalize('NFD', word.lower()) if not ud.combining(c)).replace('ς', 'σ')


@lru_cache(maxsize=16384)
def word(s, script):
    return s and all(ud.combining(c) or c.isalpha() and script in ud.name(c, '') for c in s)


def build(lang, directory):
    code, checksum = SOURCES[lang]
    data = (directory / code).read_bytes()
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f'Unexpected UniMorph data for {code}. Check the revision first.')
    groups = defaultdict(dict)
    credits=set()
    def key(s):
        k=fold(s)
        return k.replace('v','u').replace('j','i').replace('æ','ae').replace('œ','oe') if lang=='la' else k
    script = 'LATIN' if lang == 'la' else 'GREEK'
    for line in data.decode().splitlines():
        if line.count('\t') != 2:
            continue
        lemma, form, tags = ud.normalize('NFC', line).split('\t')
        pos, _, description = tags.partition(';')
        if lang == 'grc' and pos == 'N' and ' ' in form:
            # Remove prefixed articles, including combined genders such as ὁ, ἡ.
            *prefix, form = form.split()
            if any(fold(p.rstrip(',')) not in ARTICLES for p in prefix):
                continue
        if not word(lemma, script) or not word(form, script) or not description:
            continue
        groups[lemma, pos][form, description] = None

    # Store searchable keys separately so the worker only parses the matched paradigms.
    def append(records):
        for lemma,form,pos,tags in records:
            lemma,form=(ud.normalize('NFC',x) for x in (lemma,form))
            if tags and word(lemma,script) and word(form,script):
                groups[lemma,pos][form,tags]=None
    archives=Path(sys.argv[2])
    if lang=='la':append(latinflexi(archives))
    append(perseus(archives,lang,credits))
    ids = defaultdict(set)
    tags = {}
    entries = []
    for (lemma, pos), forms in sorted(groups.items()):
        idx = len(entries)
        ids[key(lemma)].add(idx)
        packed = [lemma, pos]
        for form, description in forms:
            ids[key(form)].add(idx)
            packed.append(form + ':' + str(tags.setdefault(description, len(tags))))
        entries.append('|'.join(packed))
    index = [k + '\t' + ','.join(map(str, sorted(ids[k]))) for k in sorted(ids)]
    blob = json.dumps(dict(version=2,index=index, entries=entries, tags=list(tags)), ensure_ascii=False,
                      separators=(',', ':')).encode()
    output = (Path(sys.argv[3]) if len(sys.argv)>3 else ROOT / 'public') / lang
    output.mkdir(parents=True,exist_ok=True)
    pack = gzip.compress(blob, compresslevel=6, mtime=0)
    (output / 'paradigms.gz').write_bytes(pack)
    (output / 'manifest.json').write_text(json.dumps({'paradigms.gz': hashlib.sha256(pack).hexdigest()}) + '\n', encoding='utf8')
    (output / 'NOTICE.txt').write_text(notice(lang,code,checksum,credits),encoding='utf8')
    print(lang, len(groups), 'paradigms,', len(ids), 'keys,', len(blob), 'bytes, gzip', len(pack))


ARTICLES = set('ο η το τω οι αι τα του τησ των τοιν τη τοισ ταισ τον την τουσ τασ'.split())
if __name__ == '__main__':
    for language in SOURCES:
        build(language, Path(sys.argv[1]))
