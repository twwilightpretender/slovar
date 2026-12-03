"""Verify release integrity, source retention and French regression examples."""
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

root = Path(__file__).resolve().parents[1] / 'public/fr'
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
expected_files = {f'{kind}-{n}.gz' for kind in ('entries', 'forms') for n in range(64)}
expected_files.update(('frames.json', 'lefff.json', 'lefff-frames.gz', 'elision.json', 'collocations.gz'))
assert set(manifest) == expected_files
for name, digest in manifest.items():
    assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest, name

expected = {
    # lemma, spelling, mood, tense, person, number
    ('résoudre', 'résolvions', 'subjunctive', 'present', 'firstPerson', 'plural'),
    ('résoudre', 'résolvions', 'indicative', 'imperfect', 'firstPerson', 'plural'),
    ('être', 'suis', 'indicative', 'present', 'firstPerson', 'singular'),
    ('suivre', 'suis', 'indicative', 'present', 'firstPerson', 'singular'),
    ('suivre', 'suis', 'indicative', 'present', 'secondPerson', 'singular'),
    ('suivre', 'suis', 'imperative', 'present', 'secondPerson', 'singular'),
    ('avoir', 'eussent', 'subjunctive', 'imperfect', 'thirdPerson', 'plural'),
    ('venir', 'vint', 'indicative', 'simplePast', 'thirdPerson', 'singular'),
    ('venir', 'vînt', 'subjunctive', 'imperfect', 'thirdPerson', 'singular'),
    ('devoir', 'dû', 'participle', 'past', '-', 'singular'),
    ('croire', 'cru', 'participle', 'past', '-', 'singular'),
    ('croître', 'crû', 'participle', 'past', '-', 'singular'),
    ('acquérir', 'acquerraient', 'conditional', 'present', 'thirdPerson', 'plural'),
    ('asseoir', 'asseyons', 'indicative', 'present', 'firstPerson', 'plural'),
    ('asseoir', 'assoyons', 'indicative', 'present', 'firstPerson', 'plural'),
    ('payer', 'paye', 'indicative', 'present', 'firstPerson', 'singular'),
    ('payer', 'paie', 'indicative', 'present', 'firstPerson', 'singular'),
    ('falloir', 'faut', 'indicative', 'present', 'thirdPerson', 'singular'),
    ('clore', 'clos', 'participle', 'past', '-', 'invariable'),
    ('frire', 'frites', 'participle', 'past', '-', 'plural'),
    ('haïr', 'haïssons', 'indicative', 'present', 'firstPerson', 'plural'),
    ('moudre', 'moulons', 'indicative', 'present', 'firstPerson', 'plural'),
    ('coudre', 'cousons', 'indicative', 'present', 'firstPerson', 'plural'),
    ('envoyer', 'enverrai', 'indicative', 'future', 'firstPerson', 'singular'),
}
found = set()
all_entries = {}
lemma_count = forms = phon_lemmas = phon_forms = 0
for file in root.glob('entries-*.gz'):
    for identifier, (lemma, rows) in json.load(gzip.open(file)).items():
        assert identifier == lemma[1] and len(lemma) == 9
        if len(sys.argv) > 1:
            all_entries[identifier] = (lemma, iter(rows))
        lemma_count += 1
        phon_lemmas += bool(lemma[7].strip())
        for row in rows:
            assert len(row) == 9 and row[1].isdigit()
            forms += 1
            phon_forms += bool(row[7].strip())
            sample = (lemma[0], row[0], row[3], row[5], row[6], row[2])
            if sample in expected:
                found.add(sample)
            if lemma[0] == 'acquérir':
                assert row[0] != 'acquérraient'
if all_entries:
    with zipfile.ZipFile(sys.argv[1]) as archive:
        with archive.open(next(name for name in archive.namelist() if name.endswith('.csv'))) as source:
            for row in csv.reader(io.TextIOWrapper(source, encoding='utf8'), delimiter=';'):
                if len(row) < 18 or not row[10].isdigit():
                    continue
                if row[0]:
                    lemma, saved = all_entries.pop(row[1])
                    assert lemma == row[:9], row[:2]
                assert next(saved) == row[9:18], row[9:11]
    assert not all_entries
assert found == expected, expected - found
assert (lemma_count, forms, phon_lemmas, phon_forms) == (159271, 976570, 93407, 522385)
evidence = json.loads((root / 'lefff.json').read_text(encoding='utf8'))['records']
for lemma in ['accourir', 'descendre', 'monter', 'rentrer', 'sortir']:
    assert any(aux == 'être' and not direct for _, _, aux, direct, _ in evidence[lemma]), lemma
print(len(found), 'grammatical cases; phonetics:', phon_lemmas, phon_forms, '; Lefff:', len(evidence), 'spellings')
