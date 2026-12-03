"""Verify release integrity, source retention and French regression examples."""
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile
from fr_data import MYTHES_DATA_SHA, MYTHES_LICENSE_SHA, MYTHES_NOTICE_SHA, MYTHES_SOURCE, thesaurus_key, verify

root = Path(__file__).resolve().parents[1] / 'public/fr'
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
expected_files = {f'{kind}-{n}.gz' for kind in ('entries', 'forms') for n in range(64)}
expected_files.update(('frames.json', 'lefff.json', 'lefff-frames.gz', 'elision.json', 'collocations.gz'))
expected_files.update(('synonyms.gz','wiktionary-aux.json','corpus-aux.json','wiki-conjugation-aux.json'))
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

# Cross-check structural integrity of the new source-backed datasets.
with gzip.open(root / 'lefff-frames.gz', 'rt', encoding='utf8') as stream:
    lexical = json.load(stream)
records = lexical['records']
assert len(records) == 8212
assert all(key.split(':', 1)[0] in ('v', 'nc', 'adj') and rows for key, rows in records.items())
assert all(len(row) == 4 and all(isinstance(field, str) for field in row)
           for rows in records.values() for row in rows)
assert any('Objà:' in row[3] and 'à-sn' in row[3] for row in records['v:parler'])
assert any('Objde:' in row[3] and 'de-sinf' in row[3] for row in records['v:parler'])
assert any('lightverb=avoir' in row[3] for row in records['nc:besoin'])
assert any('de-sinf' in row[3] for row in records['adj:fier'])
print(len(records), 'Lefff lemma-POS keys;', sum(map(len, records.values())), 'raw frames')

with gzip.open(root / 'collocations.gz', 'rt', encoding='utf8') as stream:
    corpus = json.load(stream)
assert corpus['license'] == 'https://creativecommons.org/licenses/by-sa/4.0/'
assert corpus['sentenceCounts'] == {'train': 14450, 'dev': 1476, 'test': 416}
pairs, examples, index = corpus['pairs'], corpus['examples'], corpus['index']
assert len(pairs) == 59649 and len(examples) == 14746 and len(index) == 13546
assert len({tuple(pair[:4]) for pair in pairs}) == len(pairs)
assert sum(pair[4] for pair in pairs) == 71497
assert sum(pair[4] >= 2 for pair in pairs) == 5544
for i, (kind, head, dep, prep, count, example) in enumerate(pairs):
    assert isinstance(count, int) and count > 0
    assert 0 <= example < len(examples)
    assert i in index[head] and i in index[dep]
for key, ids in index.items():
    assert len(set(ids)) == len(ids)
    assert all(0 <= i < len(pairs) and key in pairs[i][1:3] for i in ids)
for split, sent_id, original in examples:
    assert 0 <= split < len(corpus['splits']) and sent_id and original
assert any(pairs[i][:5] == ['obj', 'VERB:prendre', 'NOUN:décision', '', 3] for i in index['NOUN:décision'])
print(len(pairs), 'corpus pairs;', len(examples), 'source examples;', len(index), 'lemma-POS keys')

verify(root / 'myThes-NOTICE.txt', MYTHES_NOTICE_SHA)
verify(root / 'myThes-LGPL-2.1.txt', MYTHES_LICENSE_SHA)
with gzip.open(root / 'synonyms.gz', 'rt', encoding='utf8') as stream:
    thesaurus = json.load(stream)
entries = thesaurus.pop('entries')
assert thesaurus == {
    'version': '2.3', 'source': MYTHES_SOURCE, 'sha256': MYTHES_DATA_SHA,
    'license': 'LGPL-2.1-or-later',
}
assert len(entries) == 36227
heads = groups = words = empty_fields = 0
for key, records in entries.items():
    assert records
    for head, rows in records:
        assert thesaurus_key(head) == key and rows
        heads += 1
        for label, synonyms in rows:
            assert isinstance(label, str) and label and isinstance(synonyms, list)
            assert all(isinstance(word, str) for word in synonyms)
            groups += 1
            words += len(synonyms)
            empty_fields += synonyms.count('')
assert (heads, groups, words, empty_fields) == (36241, 37220, 428209, 19)
assert {head for head, _ in entries['église']} == {'Église', 'église'}
assert entries['à'] == [['à', [['(Preposition)', ['chez', 'dans', 'parmi']]]]]
assert [label for label, _ in entries['fin'][0][1]] == ['(Adverbe Adjectif Nom)', '(nom)', '(nom)']
assert [label for label, _ in entries['parler'][0][1]] == ['(Verbe)', '(Nom)']
print(heads, 'myThes headwords;', groups, 'original groups;', words, 'source word fields')

# Additional exact-spelling category evidence is not a direct-object dictionary.
wiki = json.loads((root / 'wiktionary-aux.json').read_text(encoding='utf8'))
assert wiki['license'] == 'CC BY-SA 4.0'
assert wiki['retrieved'] == '2026-12-03'
assert {k: v['count'] for k, v in wiki['snapshots'].items()} == {'transitive':25952,'pronominal':7748,'etre':34}
assert len(wiki['records']) == 2554
assert all(isinstance(v,int) and v > 0 for v in wiki['records'].values())
assert not set(wiki['records']) & set(json.loads((root/'frames.json').read_text(encoding='utf8')))
assert not set(wiki['records']) & {k[2:] for k in lexical['records'] if k.startswith('v:')}
assert not set(wiki['records']) & set(evidence)
assert wiki['records']['recataloguer'] == 1310738
assert 'aller' not in wiki['records'] and 'abstenir' not in wiki['records']
print(len(wiki['records']), 'Wiktionnaire exact transitive spellings; fallback only')

conjugation=json.loads((root/'wiki-conjugation-aux.json').read_text(encoding='utf8'))
assert conjugation['license']=='CC BY-SA 4.0' and conjugation['candidates']==1402
assert len(conjugation['records'])==348
assert all(w.endswith('er') and row['pageid']>0 and row['revid']>0 for w,row in conjugation['records'].items())
assert not set(conjugation['records']) & set(wiki['records'])
assert conjugation['records']['bissecter']['revid']==28833562
corpus_aux=json.loads((root/'corpus-aux.json').read_text(encoding='utf8'))
assert corpus_aux['sentences']==16342 and len(corpus_aux['records'])==598
print('348 pinned ordinary Wiktionnaire conjugation pages; 598 corpus avoir lemmas')
