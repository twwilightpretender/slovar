"""Extract lexical frames and auxiliary evidence from the pinned Lefff elex."""
from collections import defaultdict
from pathlib import Path
import re
import sys
import tarfile
from fr_data import OUT, verify, write_parts

archive = Path(sys.argv[1])
expected = '4601ac0203f32fa6a5a1d27cd8e593cd72ab459e7cf3f1a96e38035bd7465f06'
verify(archive, expected)

legacy = defaultdict(set)
records = defaultdict(set)
predicate_re = re.compile(r'^\[pred="([^"]+)"')
generic_noun = 'Objde:(de-sinf|de-sn),Objà:(à-sinf)'
with tarfile.open(archive, 'r:gz') as source:
    license_bytes = source.extractfile('lefff-3.4.elex/LICENSE').read()
    (OUT / 'Lefff-LICENSE.txt').write_bytes(license_bytes)
    for line in source.extractfile('lefff-3.4.elex/lefff-3.4.elex'):
        fields = line.decode('latin-1').rstrip('\r\n').split('\t')
        if len(fields) != 9:
            continue
        spelling, _, pos, features, sense, form, _, voice, paradigm = fields
        match = predicate_re.match(features)
        if pos in ('nc', 'adj', 'cfi') and form == 'Default' and match and '<' in match[1]:
            lemma = match[1].split('___', 1)[0].split('<', 1)[0]
            arguments = match[1].split('<', 1)[1].split('>', 1)[0]
            specific = any(not slot.startswith('Suj:') for slot in arguments.split(','))
            if specific and not lemma.startswith('_') and (pos != 'nc' or arguments != generic_noun):
                if pos != 'cfi' or 'lightverb=' in features:
                    key = f'{"nc" if pos == "cfi" else pos}:{lemma}'
                    records[key].add((sense, paradigm, voice, features, spelling != lemma))
        if pos != 'v' or form != 'Infinitive':
            continue
        lemma = spelling
        records[f'v:{lemma}'].add((sense, paradigm, voice, features))
        # Retain this legacy artifact for older package readers.
        if voice != '%actif' or not features.startswith('[pred="' + lemma + '_') or '@pron,' in features:
            continue
        auxiliary = 'être' if '@être,' in features else 'avoir' if '@avoir,' in features else None
        if not auxiliary:
            continue
        direct = bool(re.search(r'<Obj:|,Obj:', features))
        arguments = features.split('<', 1)[1].split('>', 1)[0] if '<' in features else ''
        legacy[lemma].add((sense, paradigm, auxiliary, direct, arguments))

legacy_payload = {
    'notice': 'Benoît Sagot / Inria, Lefff 3.4. LGPL-LR (text supplied in the release). '
              'Modified 2026-12-02 for Slovar: extracted infinitival, explicit auxiliary evidence.',
    'records': {key: sorted(value) for key, value in legacy.items()},
}
payload = {
    'notice': 'Benoît Sagot / Inria, Lefff 3.4 elex, LGPL-LR (Lefff-LICENSE.txt). '
              'Modified 2026-12-03 for Slovar: selected infinitival verb rows and noun/adjective '
              'citation frames, indexed by spelling and part of speech. Fields are Lefff sense ID, '
              'inflection paradigm, voice, and original feature string.',
    'source': 'https://gitlab.inria.fr/almanach/alexina/lefff/-/package_files/2569/download',
    'sha256': expected,
    'records': {},
}
for key, rows in records.items():
    if key.startswith('v:'):
        payload['records'][key] = sorted(rows)
        continue
    unique = {}
    for row in sorted(rows, key=lambda row: (row[4], row[:4])):
        # Remove the final inflection feature for comparison only.
        signature = (*row[:3], re.sub(r',@[mf]?[sp]?\]$', ']', row[3]))
        unique.setdefault(signature, row[:4])
    payload['records'][key] = sorted(unique.values())
write_parts({'lefff.json': legacy_payload, 'lefff-frames.gz': payload})
for pos in ('v', 'nc', 'adj'):
    selected = [rows for key, rows in payload['records'].items() if key.startswith(pos + ':')]
    print(pos, len(selected), sum(map(len, selected)))
