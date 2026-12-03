"""Derived dependency counts, not copied corpus sentences or asserted valency.
UD German/French GSD r2.18: CC BY-SA 4.0 annotations, see notices.
"""
import collections as C, gzip, hashlib, json, pathlib, sys
from fr_data import verify, write_parts
BASE=pathlib.Path(__file__).resolve().parents[1]/'public'
HASHES={'de':['6cb1b600029292fb7bf60531a1d6d7824544791d732c0f7abAE8102A2AC337BF','01e8e674973592747ffe9a8c77fcf9d2f5936a8484e731ad4f76254318a8952c','595070aa50b706a91dc66f17c296f7a9a25cbc75269f177c27680fb1c21528ab'],'fr':['4b9a87b1b7e6e7003219df1d3ccca87ffaca0f00a6055b12b1857df5373589d2','9221e5084cc6a1b1540671cfbd2fc0456efc223b2fe8dd2146c2bad921be02d4','eee5a599b429658b6ee8582fae9993eb07161247fc64bad57d16b2050ed4eb1a']}
def sentences(root,lang):
    for split,digest in zip(('train','dev','test'),HASHES[lang]):
        path=root/f'{lang}_gsd-ud-{split}.conllu';verify(path,digest.lower())
        for s in path.read_text(encoding='utf8').split('\n\n'):
            rows=[l.split('\t') for l in s.splitlines() if l and not l.startswith('#')]
            rows={int(r[0]):r for r in rows if len(r)==10 and r[0].isdigit()}
            if rows:yield rows
def feats(r):return dict(x.split('=',1) for x in r[5].split('|') if '=' in x)
def good(w):return len(w)<100 and any(c.isalpha() for c in w) and all(c.isalpha() or c in "-’' " for c in w)
def collect(root,lang):
    auxiliary=C.defaultdict(C.Counter); government=C.defaultdict(C.Counter); total=0
    for tokens in sentences(root,lang):
        total+=1
        children=C.defaultdict(list)
        for t in tokens.values():
            if t[6].isdigit():children[int(t[6])].append(t)
        for i,v in tokens.items():
            lemma=v[2]; deps=children[i]
            if v[3] not in ('VERB','AUX') or not good(lemma):continue
            if feats(v).get('VerbForm')=='Part' and not any(t[7].startswith('aux:pass') or t[7]=='cop' for t in deps) and feats(v).get('Voice')!='Pass':
                for t in deps:
                    if t[7] not in ('aux','aux:tense') or t[3]!='AUX':continue
                    if lang=='fr' and t[2]=='avoir':auxiliary[lemma]['avoir']+=1
                    if lang=='de' and t[2] in ('haben','sein'):auxiliary[lemma][t[2]]+=1
            if lang!='de' or v[3]!='VERB':continue
            for t in deps:
                rel=t[7];case=feats(t).get('Case','')
                if rel in ('obj','iobj','obl:arg') and case in ('Acc','Dat','Gen'):
                    ps=[x[2].lower() for x in children[int(t[0])] if x[7]=='case' and x[3]=='ADP' and good(x[2])]
                    if len(ps)==1:government[lemma][(ps[0],case,'argument')]+=1
                    elif not ps:government[lemma][('',case,'argument')]+=1
                elif rel=='obl' and case in ('Acc','Dat','Gen'):
                    ps=[x[2].lower() for x in children[int(t[0])] if x[7]=='case' and x[3]=='ADP' and good(x[2])]
                    if len(ps)==1:government[lemma][(ps[0],case,'oblique')]+=1
                elif rel in ('ccomp','xcomp'):
                    mark=[x[2].lower() for x in children[int(t[0])] if x[7]=='mark' and good(x[2])]
                    if len(mark)==1 and mark[0] in ('zu','dass','ob'):government[lemma][(mark[0],'','clause')]+=1
    print(lang,total,'sentences;',len(auxiliary),'auxiliary lemmas;',len(government),'construction lemmas')
    return auxiliary,government,total
def build(root):
    de,gov,n=collect(root,'de');fr,_,m=collect(root,'fr')
    p=BASE/'de/paradigms.gz';payload=json.loads(gzip.decompress(p.read_bytes()))
    verbs={r[0] for r in payload['records'] if r[1]=='V'}
    # Preserve only exact lemmas in the local database. No raw text.
    payload['grammar']={'source':'UD German GSD r2.18','sentences':n,'aux':{k:dict(v) for k,v in sorted(de.items()) if k in verbs},
      'government':{k:[[*key,count] for key,count in sorted(v.items(),key=lambda x:(-x[1],x[0]))] for k,v in sorted(gov.items()) if k in verbs}}
    raw=gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0);raw=raw[:9]+b'\xff'+raw[10:]
    p.write_bytes(raw);(p.parent/'manifest.json').write_text(json.dumps({'paradigms.gz':hashlib.sha256(raw).hexdigest()},indent=2),encoding='utf8')
    print('DE',len(payload['grammar']['aux']),len(payload['grammar']['government']),sum(len(v) for v in payload['grammar']['government'].values()),'patterns;',len(raw),'bytes')
    # Only affirmative avoir evidence; no passive/etre inference in French.
    write_parts({'corpus-aux.json':{'source':'UD French GSD r2.18','sentences':m,'records':{k:v['avoir'] for k,v in sorted(fr.items()) if v['avoir']}}})
if __name__=='__main__':build(pathlib.Path(sys.argv[1]))
