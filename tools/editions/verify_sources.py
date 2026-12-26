"""Verify text identity offline or compare every word with pinned Gutenberg transcriptions."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import unicodedata
import urllib.request

here = Path(__file__).resolve().parent
catalogue = here.parents[1] / 'src/editions/catalogue.json'
manifest = here / 'sources.json'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def tokens(text):
    # The print typography differs for ligatures, quotes, dashes and punctuation.
    return re.findall(r'[^\W_]+', unicodedata.normalize('NFC', text)
                      .replace('œ', 'oe').replace('Œ', 'Oe').replace('Æ', 'Ae').replace('æ', 'ae'))


def transcription(volume, text):
    # Omit line-independent numbering and editorial note markers only.
    if volume == '21811':
        text = re.sub(r'(?m)^\s*(?:[IV]+|[234])\.(?:\[mu\])?\s*$|\[(?:304|m[m-v])\]', '', text)
    if volume == '4650':
        text = text.replace('[1]', '')
    return text


def verify():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument('--check', action='store_true', help='Offline catalogue check')
    source.add_argument('--local', type=Path, help='Directory containing pgNUMBER.txt files')
    source.add_argument('--fetch', action='store_true', help='Read referenced public-domain originals online')
    args = parser.parse_args()
    books = json.loads(catalogue.read_bytes())
    proof = json.loads(manifest.read_bytes())
    if set(proof['works']) != {b['id'] for b in books} or len(books) != 230:
        raise ValueError('Wrong list of works')
    archives = {}
    for entry in books:
        key = entry['id']
        volume, start, end, skip, trim, digest = proof['works'][key]
        content = [entry[f] for f in ('title', 'author', 'year', 'source', 'rights', 'text')]
        if sha(json.dumps(content, ensure_ascii=False).encode()) != digest:
            raise ValueError('Text or attribution changed in '+key)
        if volume not in proof['editions'] or not 1 <= start <= end:
            raise ValueError('Invalid source in '+key)
        if not (args.local or args.fetch):
            continue
        if volume not in archives:
            name = 'pg'+volume+'.txt'
            if args.fetch:
                url = 'https://www.gutenberg.org/cache/epub/'+volume+'/'+name
                with urllib.request.urlopen(url, timeout=30) as response:
                    data = response.read()
            else:
                data = (args.local / name).read_bytes()
            if sha(data) != proof['editions'][volume]:
                raise ValueError('Recheck the source edition, SHA-256 changed for '+name)
            archives[volume] = data.decode('utf-8-sig').splitlines()
        original = '\n'.join(archives[volume][start-1:end])
        sequence = tokens(transcription(volume, original))
        if min(skip, trim) < 0 or sequence[skip:len(sequence)-trim] != tokens(entry['text']):
            raise ValueError(f'Original differs for {key} in #{volume}, lines {start}–{end}')
    print(f'PASS {len(books)} texts and attributions, {len(proof["editions"])} source editions, '
          f'{len(archives)} source files compared word for word')


if __name__ == '__main__':
    verify()
