"""Extend the pinned German package with licensed lexical evidence, no corpus text."""
import collections as C,gzip,hashlib,json,pathlib,re,sys,unicodedata,zipfile
from fr_data import verify
OUT=pathlib.Path(__file__).resolve().parents[1]/'public/de'
HASH='021b435b40ea68db8ee4a4235af12c734e256dcb787f02220de8104361672576'
HASHES=['6cb1b600029292fb7bf60531a1d6d7824544791d732c0f7abae8102a2ac337bf','01e8e674973592747ffe9a8c77fcf9d2f5936a8484e731ad4f76254318a8952c','595070aa50b706a91dc66f17c296f7a9a25cbc75269f177c27680fb1c21528ab']
def norm(s):return unicodedata.normalize('NFC',s.strip())
def word(s):return len(s)<100 and any(c.isalpha() for c in s) and all(c.isalpha() or c in "-’' " for c in s)
def build(archive,corpus):
    verify(archive,HASH)
    with zipfile.ZipFile(archive) as z:
        raw=z.read('openthesaurus.txt').decode('utf8')
        license=z.read('LICENSE.txt')
    groups=[]
    for line in raw.splitlines():
        if line.startswith('#'):continue
        row=list(dict.fromkeys(norm(x) for x in line.split(';') if norm(x)))
        if len(row)>1:groups.append(row)
    counts=C.defaultdict(C.Counter);passive=C.defaultdict(C.Counter);total=0
    for split,h in zip(('train','dev','test'),HASHES):
        file=corpus/f'de_gsd-ud-{split}.conllu';verify(file,h)
        for sentence in file.read_text(encoding='utf8').split('\n\n'):
            tokens={int(r[0]):r for line in sentence.splitlines() if not line.startswith('#') and len(r:=line.split('\t'))==10 and r[0].isdigit()}
            if not tokens:continue
            total+=1
            children=C.defaultdict(list)
            for t in tokens.values():
                if t[6].isdigit():children[int(t[6])].append(t)
            for i,t in tokens.items():
                lemma,pos=t[2:4];f=t[5]
                if pos=='VERB' and 'VerbForm=Part' in f and word(lemma) and word(t[1]) and any(c[7]=='aux:pass' and c[2]=='werden' for c in children[i]) and any(c[7] in ('nsubj:pass','csubj:pass') for c in children[i]):
                    passive[lemma][t[1].lower()]+=1
                if not t[6].isdigit():continue
                head=tokens.get(int(t[6]))
                if not head:continue
                hlemma,hpos=head[2:4];rel=t[7].split(':')[0]
                if not word(lemma) or not word(hlemma):continue
                if (hpos,pos,rel) not in {('VERB','NOUN','obj'),('VERB','NOUN','nsubj'),('VERB','NOUN','obl'),('NOUN','ADJ','amod'),('NOUN','NOUN','nmod'),('VERB','ADV','advmod'),('ADJ','ADV','advmod')}:continue
                prep=' '.join(c[2].lower() for c in children[i] if c[7]=='case' and c[3]=='ADP' and word(c[2]))
                counts[(hlemma,hpos)][('head',rel,lemma,pos,prep)]+=1
                counts[(lemma,pos)][('dep',rel,hlemma,hpos,prep)]+=1
    file=OUT/'paradigms.gz';payload=json.loads(gzip.decompress(file.read_bytes()))
    payload['lexicon']={'source':'OpenThesaurus 2026-12-02; UD German GSD r2.18','groups':groups,'collocations':{l+'|'+p:[[*row,n] for row,n in sorted(c.items(),key=lambda x:(-x[1],x[0]))] for (l,p),c in sorted(counts.items())},'passive':{l:dict(c) for l,c in sorted(passive.items())},'sentences':total}
    data=gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0);data=data[:9]+b'\xff'+data[10:]
    file.write_bytes(data);(OUT/'manifest.json').write_text(json.dumps({'paradigms.gz':hashlib.sha256(data).hexdigest()},indent=2),encoding='utf8')
    (OUT/'OpenThesaurus-LICENSE.txt').write_bytes(license)
    print('groups',len(groups),'members',sum(map(len,groups)),'collocation keys',len(counts),'patterns',sum(map(len,counts.values())),'passive lemmas',len(passive),'bytes',len(data))
if __name__=='__main__':build(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
