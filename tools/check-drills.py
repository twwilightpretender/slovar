"""Cross-check authored answers against local packs. No downloads or changes.
Only checks new rows, not synonyms or glosses. Report gaps, never invent evidence.
"""
from pathlib import Path
import collections
import gzip
import json
import unicodedata as ud
import re

root = Path(__file__).resolve().parents[1]
src = (root/'src/core/lexicon/drills.ts').read_text(encoding='utf8').split('`')[1]
tests = collections.defaultdict(list)
for block in src[1:].split('\n#'):
    head,*rows=block.splitlines()
    lang,n=re.match(r'([a-z]+)3([123]) ',head).groups()
    for row in rows:
        a,b=row.split()
        tests[lang].append((a,b,int(n)-1))

rules={
    'fr':['plural','participle past','future firstPerson singular'],
    'de':['NOM PL','PTCP PST','IND PST 1 SG'],
    'en':['PL','PP','PST'],
    'la':['GEN SG','PRS ACT IND 3 PL','PRF ACT IND 1 SG'],
    'grc':['GEN SG','NFIN PRS','AOR IND 3 SG']
}
def canon(lang,s):
    s=ud.normalize('NFC',s)
    if lang=='la':
        return ''.join(x for x in ud.normalize('NFD',s.lower()) if not ud.combining(x)).replace('v','u').replace('j','i')
    return s
def read(path):
    with gzip.open(path) as f:return json.load(f)
def run(lang):
    folder=root/'public'/lang
    forms=collections.defaultdict(list)
    wanted={canon(lang,q) for q,_,_ in tests[lang]}
    if lang=='fr':
        wanted.add('oeil')
        for path in folder.glob('entries-*.gz'):
            for header,table in read(path).values():
                if header[0] in wanted:
                    for row in table:forms[header[0],row[0]].append(set(row[2:7]))
    else:
        db=read(folder/'paradigms.gz')
        if lang in ('de','en'):
            for r in db['records']:
                if r[0] in wanted:
                    for cell in r[-1]:forms[r[0],cell[0]].append(set(db['tags'][cell[1]].split(';')))
        else:
            for entry in db['entries']:
                lemma=canon(lang,entry.partition('|')[0])
                if lemma not in wanted:continue
                for cell in entry.split('|')[2:]:
                    form,idx=cell.split(':')
                    tags=set(db['tags'][int(idx)].split(';'))
                    if {'PST','PFV'}<=tags:tags.add('PRF')
                    forms[lemma,canon(lang,form)].append(tags)
    misses=[]
    indirect=[]
    for q,a,n in tests[lang]:
        candidates=forms[canon(lang,q),canon(lang,a)]
        if any(set(rules[lang][n].split())<=r for r in candidates):continue
        # These are independently checked correspondences, not direct tag matches.
        if lang=='fr' and n==0 and a==q and any('invariable' in r for r in candidates):
            indirect.append(q+' (invariable)')
        elif lang=='fr' and q=='œil' and any('plural' in r for r in forms['oeil',a]):
            indirect.append('œil (oeil)')
        elif lang=='grc' and n==2 and q in {'λέγω','ὁράω'}:
            alt={'λέγω':'εἶπον','ὁράω':'εἶδον'}[q]
            mapped=[e.split('|')[2:] for e in db['entries'] if e.startswith(alt+'|V@P|')]
            if any(cell.startswith(a+':') and {'AOR','IND','3','SG'}<=set(db['tags'][int(cell.split(':')[1])].split(';'))
                   for cells in mapped for cell in cells):
                indirect.append(q+' ('+alt+')')
            else:misses.append(q+'→'+a)
        else:misses.append(q+'→'+a+(' (tags)' if candidates else ''))
    print(lang,len(tests[lang])-len(misses)-len(indirect),'direct',indirect,'missing',misses)
    return misses

if __name__=='__main__':
    if any([run(lang) for lang in rules]):raise SystemExit(1)
