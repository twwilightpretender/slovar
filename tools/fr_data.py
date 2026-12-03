"""Shared deterministic French package serialization."""
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata

OUT = Path(__file__).resolve().parents[1] / 'public/fr'
MYTHES_REF = '79195b017e6d70151337856c59e7d13d311d6630'
MYTHES_DATA_SHA = '52efa736c37f98d7f0abfe5dd4345b6f712880ca0ca664c15a8168d9475a0b46'
MYTHES_NOTICE_SHA = '431a690c5be7741eeaa0e9654aeb75ed2b0af337492e622e8393d090b4612b3e'
MYTHES_LICENSE_SHA = '20e50fe7aae3e56378ebf0417d9de904f55a0e61e4df315333e632a4d3555d95'
MYTHES_SOURCE = f'https://github.com/LibreOffice/dictionaries/tree/{MYTHES_REF}/fr_FR'


def verify(path, expected):
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    if digest != expected:
        raise ValueError(f'Unexpected SHA-256 for {path.name}: {digest}')


def write_parts(parts):
    manifest_path = OUT / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    for name, payload in parts.items():
        data = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()
        if name.endswith('.gz'):
            data = gzip.compress(data, compresslevel=9, mtime=0)
            data = data[:9] + b'\xff' + data[10:]  # Portable gzip OS byte.
        (OUT / name).write_bytes(data)
        manifest[name] = hashlib.sha256(data).hexdigest()
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding='utf-8')


def thesaurus_key(word):
    return unicodedata.normalize('NFC', word.strip()).lower().replace('’', "'")


def read_thesaurus(data):
    entries = {}
    with data.open(encoding='utf-8') as stream:
        if stream.readline().rstrip('\n') != 'UTF-8':
            raise ValueError('Expected the UTF-8 myThes header')
        for line in stream:
            header = re.fullmatch(r'(.*)\|([1-9][0-9]*)\n?', line)
            if not header:
                raise ValueError(f'Invalid myThes header: {line!r}')
            word, count = header.groups()
            groups = []
            for _ in range(int(count)):
                row = stream.readline()
                if not row:
                    raise ValueError(f'Missing myThes group for {word!r}')
                label, *words = row.rstrip('\n').split('|')
                if not label:
                    raise ValueError(f'Missing myThes group label for {word!r}')
                groups.append([label, words])
            entries.setdefault(thesaurus_key(word), []).append([word, groups])
    return entries


def build_thesaurus(folder):
    data = folder / 'thes_fr.dat'
    notice = folder / 'README_thes_fr.txt'
    verify(data, MYTHES_DATA_SHA)
    verify(notice, MYTHES_NOTICE_SHA)
    verify(OUT / 'myThes-LGPL-2.1.txt', MYTHES_LICENSE_SHA)
    write_parts({'synonyms.gz': {
        'version': '2.3', 'source': MYTHES_SOURCE, 'sha256': MYTHES_DATA_SHA,
        'license': 'LGPL-2.1-or-later', 'entries': read_thesaurus(data),
    }})
    (OUT / 'myThes-NOTICE.txt').write_bytes(notice.read_bytes())


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description='Build the pinned French myThes data')
    parser.add_argument('folder', type=Path, help='Folder with thes_fr.dat and README_thes_fr.txt')
    build_thesaurus(parser.parse_args().folder)
