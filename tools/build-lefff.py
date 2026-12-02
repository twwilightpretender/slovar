"""Extract attested auxiliary and argument evidence from the Lefff 3.4 elex."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile

archive = Path(sys.argv[1])
expected = '4601ac0203f32fa6a5a1d27cd8e593cd72ab459e7cf3f1a96e38035bd7465f06'
if hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
    raise ValueError('Unexpected Lefff archive')

out = Path(__file__).resolve().parents[1] / 'public/fr'
records = {}
with tarfile.open(archive, 'r:gz') as source:
    license_bytes = source.extractfile('lefff-3.4.elex/LICENSE').read()
    (out / 'Lefff-LICENSE.txt').write_bytes(license_bytes)
    for line in source.extractfile('lefff-3.4.elex/lefff-3.4.elex'):
        fields = line.decode('latin-1').rstrip('\r\n').split('\t')
        if len(fields) != 9 or fields[2] != 'v' or fields[5] != 'Infinitive':
            continue
        lemma, _, _, features, sense, _, _, voice, paradigm = fields
        # Some pronominal predicates carry %actif without @pron.
        if voice != '%actif' or not features.startswith('[pred="' + lemma + '_') or '@pron,' in features:
            continue
        auxiliary = 'être' if '@être,' in features else 'avoir' if '@avoir,' in features else None
        if not auxiliary:
            continue
        direct = bool(re.search(r'<Obj:|,Obj:', features))
        arguments = features.split('<', 1)[1].split('>', 1)[0] if '<' in features else ''
        records.setdefault(lemma, set()).add((sense, paradigm, auxiliary, direct, arguments))

# Data license and dated modification notice travel with the extracted records.
payload = {
    'notice': 'Benoît Sagot / Inria, Lefff 3.4. LGPL-LR (text supplied in the release). '
              'Modified 2026-12-02 for Slovar: extracted infinitival, explicit auxiliary evidence.',
    'records': {key: sorted(value) for key, value in records.items()},
}
data = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()
(out / 'lefff.json').write_bytes(data)
manifest_file = out / 'manifest.json'
manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
manifest['lefff.json'] = hashlib.sha256(data).hexdigest()
manifest_file.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
print(len(records), sum(map(len, records.values())))
