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

# Grammar release: only counts and source-attributed auxiliary/participle pairs.
grammar=p['grammar']
assert grammar['sentences']==15589 and len(grammar['government'])==1827
assert sum(len(rows) for rows in grammar['government'].values())==7204
assert all(count>0 and kind in ('argument','oblique','clause') and case in ('Acc','Dat','Gen','') for rows in grammar['government'].values() for prep,case,kind,count in rows)
assert grammar['wikiAuxMeta']['license']=='CC BY-SA 4.0'
assert grammar['wikiAuxMeta']['candidates']==6612 and not grammar['wikiAuxMeta']['failed']
assert len(grammar['wikiAux'])==6018 and sum(len(rows) for rows in grammar['wikiAux'].values())==6513
parts={}
for lemma,pos,gender,source,rows in entries:
    if pos=='V':parts.setdefault(lemma,set()).update(f for f,i in rows if {'PTCP','PST'}<=set(tags[i].split(';')))
assert all(aux in ('haben','sein') and pp in parts[lemma] and pageid>0 and revid>0 for lemma,rows in grammar['wikiAux'].items() for aux,pp,pageid,revid in rows)
assert ('sein','umfahren') not in {(aux,pp) for aux,pp,*_ in grammar['wikiAux']['umfahren']}
assert ('sein','umgefahren') in {(aux,pp) for aux,pp,*_ in grammar['wikiAux']['umfahren']}
print('German evidence: 6,018 Wiktionary lemmas; 6,513 pairs; 1,827 corpus lemmas; 7,204 observed patterns')
