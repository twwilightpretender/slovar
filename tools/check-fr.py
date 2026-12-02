"""Verify retained records, IDs, checksum manifest and linguistic regression cases."""
import gzip, hashlib, json, pathlib
root = pathlib.Path(__file__).resolve().parents[1] / 'public/fr'
for name, digest in json.loads((root/'manifest.json').read_text()).items():
    assert hashlib.sha256((root/name).read_bytes()).hexdigest() == digest, name
lemmas = forms = phon_lemmas = phon_forms = 0
expected = [('résoudre','résolvions','subjunctive'),('résoudre','résolvions','indicative'),
            ('suivre','suis','imperative'),('être','suis','indicative'),('avoir','eussent','subjunctive'),
            ('acquérir','acquerraient','conditional'),('ancien','anciennes','-'),('cheval','chevaux','-')]
found = set()
for file in root.glob('entries-*.gz'):
    for identifier,(lemma,rows) in json.load(gzip.open(file)).items():
        assert identifier == lemma[1] and len(lemma)==9
        lemmas += 1
        phon_lemmas += bool(lemma[7].strip())
        for row in rows:
            assert len(row)==9 and row[1].isdigit()
            forms += 1
            phon_forms += bool(row[7].strip())
            sample = (lemma[0], row[0], row[3])
            if sample in expected: found.add(sample)
assert (lemmas,forms)==(159271,976570)
assert set(expected)==found
print(lemmas, forms, phon_lemmas, phon_forms)
