"""Verify German package integrity and source-tagged regression examples."""
import collections,gzip,hashlib,json,pathlib
root=pathlib.Path(__file__).resolve().parents[1]/'public/de'
manifest=json.loads((root/'manifest.json').read_text(encoding='utf8'))
assert set(manifest)=={'paradigms.gz'}
raw=(root/'paradigms.gz').read_bytes()
assert hashlib.sha256(raw).hexdigest()==manifest['paradigms.gz']
p=json.loads(gzip.decompress(raw))
assert p['version']==1 and len(p['records'])==102366
assert sum(len(r[-1]) for r in p['records'])==961499
tags=p['tags']; entries=p['records']
assert all(r[1] in ('N','V','ADJ') and r[3] in ('U','M','W') and r[-1] for r in entries)
assert all(len({tuple(f) for f in rows})==len(rows) and all(f and 0<=i<len(tags) for f,i in rows) for *_,rows in entries)
assert len({tuple(r[:4]) for r in entries})==len(entries)
def has(lemma,form,*wanted,gender=None):
    assert any(l==lemma and (gender is None or g==gender) and any(f==form and set(wanted)<=set(tags[i].split(';')) for f,i in rows) for l,pos,g,s,rows in entries), (lemma,form,wanted,gender)
has('Haus','Häusern','DAT','PL',gender='NEUT')
has('Gedanke','Gedankens','GEN','SG',gender='MASC')
has('Erkenntnis','Erkenntnissen','DAT','PL',gender='FEM')
has('Band','Bände','NOM','PL',gender='MASC')
has('Band','Bänder','NOM','PL',gender='NEUT')
has('Band','Bands','NOM','PL',gender='FEM')
has('sein','bin','IND','PRS','1','SG')
has('sein','wäre','SBJV','PST','1','SG')
has('sein','gewesen','PTCP','PST')
has('aufstehen','steht auf','IND','PRS','3','SG')
has('aufstehen','aufgestanden','PTCP','PST')
has('gut','besser','CMPR')
has('gut','am besten','SPRL')
has('verstehen','verstand','IND','PST','1','SG')
has('begreifen','begriffen','PTCP','PST')
print('German package:',len(entries),'records',sum(len(r[-1]) for r in entries),'forms;',collections.Counter(r[1] for r in entries),';',collections.Counter(r[3] for r in entries))
print('15 regression cases OK')
