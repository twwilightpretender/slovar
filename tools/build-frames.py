"""Extract attested auxiliary flags from Grammalecte 7.7 (MPL-2.0)."""
import sys
import zipfile
from pathlib import Path
from fr_data import OUT, verify, write_parts

p = Path(sys.argv[1])
verify(p, 'bdccf2065e252010253171000a38de84581407896b6bc60aca7d4d69dab7e4d2')
tags = {}
initial_h = {}
with zipfile.ZipFile(p) as z:
    OUT.joinpath('Grammalecte-NOTICE.txt').write_bytes(z.read('README_lexique.txt'))
    for raw in z.open('lexique-grammalecte-fr-v7.7.txt'):
        r = raw.decode().split('\t')
        if len(r) < 5:
            continue
        features = r[4].split()
        if features and 'infi' in features and features[0].startswith('v') and len(features[0]) == 10:
            tags.setdefault(r[3], set()).add(features[0])
            if r[3].startswith('h') and len(r) > 7:
                # The release's Notes column uses hm (h muet) and pel
                # (pas d'élision). Keep a value only when the flags agree.
                initial_h.setdefault(r[3], set()).update(set(r[7].split()) & {'hm', 'pel'})
write_parts({
    'frames.json': {lemma: sorted(values) for lemma, values in tags.items()},
    'elision.json': {lemma: next(iter(flags)) for lemma, flags in initial_h.items() if len(flags) == 1},
})
print(len(tags), sum(map(len, tags.values())))
