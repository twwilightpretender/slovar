"""Deterministic German paradigm package; pinned source hashes, no invented rows."""
import collections, gzip, hashlib, json, pathlib, sys, unicodedata, xml.etree.ElementTree as ET
from fr_data import verify
OUT=pathlib.Path(__file__).resolve().parents[1]/'public/de'
UM='d226d2112d3490d8f04ece10d4538123d4297a39'
MUC='bbb184412804b7502c227d5c5d734033c07f9125'
def clean(s): return unicodedata.normalize('NFC',' '.join(s.split()))
def valid(s): return bool(s) and len(s)<160 and any(c.isalpha() for c in s) and all(c.isalpha() or c in " -’'‐" for c in s)
def build(folder):
    um=folder/'deu.tsv'; muc=folder/'MucLex.xml'
    verify(um,'8bc98487e3caf86188e2c072ebf2dc734f2ca35afef016bb399eb5a43e69d7c0')
    verify(muc,'0d8ef29b07e6093f70aa2267db08a599683f014c68baacAAF2421ced3498bf23'.lower())
    entries=collections.defaultdict(set)
    def add(lemma,pos,gender,source,form,tags):
        if valid(lemma) and valid(form):
            entries[(lemma,pos,gender,source)].add((form,';'.join(tags)))
    for line in um.read_text(encoding='utf8').splitlines():
        if not line.strip():continue
        lemma,form,features=line.split('\t');lemma=clean(lemma);form=clean(form)
        tags=features.split(';'); pos=tags.pop(0)
        if pos=='V.PTCP':pos='V';tags.insert(0,'PTCP')
        gender=next((x for x in tags if x in ('MASC','FEM','NEUT') or '+' in x),'') if pos=='N' else ''
        if lemma=='Band' and pos=='N':continue # known mis-tagged homonyms; curated below
        add(lemma,pos,gender,'U',form,tags)
    known={l for l,p,g,s in entries if p=='N'}
    fields=[('plural','NOM','PL'),('genitive_sin','GEN','SG'),('genitive_pl','GEN','PL'),('dative_sin','DAT','SG'),('dative_pl','DAT','PL'),('akkusative_sin','ACC','SG'),('akkusative_pl','ACC','PL')]
    # Additional nouns only. Do not mix paradigms from conflicting sources.
    for e in ET.parse(muc).getroot():
        if e.findtext('category')!='noun':continue
        lemma=clean(e.findtext('base') or ''); gender={'m':'MASC','f':'FEM','n':'NEUT'}.get(e.findtext('genus'))
        if not gender or lemma in known or lemma=='Band' or not valid(lemma):continue
        for field,case,number in fields:
            form=clean(e.findtext(field) or '')
            if valid(form):add(lemma,'N',gender,'M',form,[case,gender,number])
        # Only explicit singular evidence licenses a nominative singular.
        if any(valid(clean(e.findtext(f) or '')) for f in ('genitive_sin','dative_sin','akkusative_sin')):
            add(lemma,'N',gender,'M',lemma,['NOM',gender,'SG'])
    for gender,sg,pl in [('MASC',['Band','Bandes|Bands','Band|Bande','Band'],['Bände','Bände','Bänden','Bände']),('NEUT',['Band','Bandes|Bands','Band|Bande','Band'],['Bänder|Bande','Bänder|Bande','Bändern|Banden','Bänder|Bande']),('FEM',['Band','Band','Band','Band'],['Bands','Bands','Bands','Bands'])]:
        for number,forms in [('SG',sg),('PL',pl)]:
            for case,variants in zip(['NOM','GEN','DAT','ACC'],forms):
                for form in variants.split('|'):add('Band','N',gender,'W',form,[case,gender,number])
    for mood,tense,forms in [('IND','PRS','bin bist ist sind seid sind'),('IND','PST','war warst war waren wart waren'),('SBJV','PRS','sei seist sei seien seiet seien'),('SBJV','PST','wäre wärest wäre wären wäret wären')]:
        for i,form in enumerate(forms.split()):add('sein','V','','W',form,[mood,'SG' if i<3 else 'PL',str(i%3+1),tense])
    for form,tags in [('sein',['NFIN']),('zu sein',['NFIN','LGSPEC01']),('sei',['IMP','SG','2']),('seid',['IMP','PL','2']),('seiend',['PTCP','PRS']),('gewesen',['PTCP','PST'])]:
        add('sein','V','','W',form,tags)
    # A separate tag table avoids repeating long UniMorph strings.
    tags=sorted({t for forms in entries.values() for _,t in forms}); tids={t:i for i,t in enumerate(tags)}
    records=[[l,p,g,s,[[f,tids[t]] for f,t in sorted(forms)]] for (l,p,g,s),forms in sorted(entries.items())]
    payload={'version':1,'tags':tags,'records':records}
    raw=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()
    data=gzip.compress(raw,compresslevel=9,mtime=0);data=data[:9]+b'\xff'+data[10:]
    OUT.mkdir(exist_ok=True)
    (OUT/'paradigms.gz').write_bytes(data)
    (OUT/'manifest.json').write_text(json.dumps({'paradigms.gz':hashlib.sha256(data).hexdigest()},indent=2),encoding='utf8')
    print('records',len(records),'forms',sum(len(r[-1]) for r in records),'bytes',len(data),'sources',collections.Counter(r[3] for r in records),'POS',collections.Counter(r[1] for r in records))
if __name__=='__main__':build(pathlib.Path(sys.argv[1]))
