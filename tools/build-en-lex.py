from pathlib import Path
import collections, gzip, hashlib, json, re, sys, unicodedata, xml.etree.ElementTree as ET, shutil

OUT=Path(__file__).resolve().parents[1]/'public/en-lex'
HASHES={'wordnet.xml.gz':'9ca6d1dcb75f822fdd66617f7d9da48142ace38dd544d6ad5e2feca1674ad3fe','roget.txt':'20de698e5db9d5c8e9dc9a50e0c8be53483b14f4cb3d0c879bf85c6d17d32a12','en_ewt-ud-test.conllu':'fa024f43dc5da3c5ac02563bc9bd0e974f46cbb1560823976a8f342a37dc494a','en_ewt-ud-dev.conllu':'39239e0a60db3ae68f4b7036189f11b6692741d10ff8240dd91f74f2760d90f8','en_ewt-ud-train.conllu':'d68e06122a702464c613076523d56740f047e5bbe89dd90ec32737e04d952143','LICENSE.txt':'b3d1b0f4c6ae151f7eb78738f46ebd5ee140f8a7f76501ba26af123140d35ae7','README.md':'c2dc7edaf5937d18cb3ff142410fde7460e32faa69b2bd0a041abc3f957da281'}
def norm(s):return unicodedata.normalize('NFC',s).strip()
def fold(s):return norm(s).casefold()
def write(name,data):
 b=gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0)
 b=b[:9]+b'\xff'+b[10:]
 (OUT/name).write_bytes(b)
 print(name,len(b),hashlib.sha256(b).hexdigest(),flush=True)
 return hashlib.sha256(b).hexdigest()

def wordnet(p):
 # Only exact source sense/synset relations, not inferred semantic similarity.
 entries=[]; synsets=[]; senses={}; members=collections.defaultdict(list)
 with gzip.open(p/'wordnet.xml.gz','rb') as f:
  for _,e in ET.iterparse(f,events=('end',)):
   if e.tag=='LexicalEntry':
    l=e.find('Lemma')
    if l is not None:
     w=norm(l.get('writtenForm',''));pos=l.get('partOfSpeech','')
     es=[]
     for s in e.findall('Sense'):
      sid=s.get('id');ss=s.get('synset')
      if sid and ss and w:
       senses[sid]=(w,pos,ss);members[ss].append(w)
       es.append((ss,[(r.get('relType'),r.get('target')) for r in s.findall('SenseRelation') if r.get('relType') in ('antonym','derivation','pertainym','also')]))
     if es:entries.append((w,pos,es))
    e.clear()
   elif e.tag=='Synset':
    defs=[norm(''.join(n.itertext())) for n in e.findall('Definition')]
    synsets.append((e.get('id'),e.get('partOfSpeech',''),defs,[(r.get('relType'),r.get('target')) for r in e.findall('SynsetRelation') if r.get('relType') in ('hypernym','hyponym','instance_hypernym','instance_hyponym','similar','antonym','mero_part','holo_part','entails','causes')]))
    e.clear()
 ids={s[0]:i for i,s in enumerate(synsets)}
 groups=[[i,pos,defs,list(dict.fromkeys(members[i])),[[r,ids[t]] for r,t in rel if t in ids]] for i,pos,defs,rel in synsets]
 words=collections.defaultdict(list)
 for w,pos,es in entries:
  for ss,rel in es:
   if ss not in ids:continue
   links=[[r,senses[t][0],senses[t][1],ids[senses[t][2]]] for r,t in rel if t in senses and senses[t][2] in ids]
   words[fold(w)].append([w,pos,ids[ss],links])
 # Multiword verb headwords only, not inferred separability or phrasal-verb status.
 multi=collections.defaultdict(set)
 for w,pos,_ in entries:
  if pos=='v' and ' ' in w:
   first=w.split()[0].casefold()
   multi[first].add(w)
 print('WordNet',len(words),'keys',len(groups),'synsets',len(senses),'senses',sum(map(len,multi.values())),'multiword verbs',flush=True)
 return {'version':1,'words':dict(words),'groups':groups,'multi':{k:sorted(v) for k,v in multi.items()}}

def roget(p):
 s=(p/'roget.txt').read_text(encoding='utf-8')
 s=s.split('*** START OF THE PROJECT GUTENBERG EBOOK',1)[1].split('\n',1)[1].split('*** END OF THE PROJECT GUTENBERG EBOOK',1)[0]
 # #10681 has explicit numbered headings; preserve complete topic text and
 # source numbering rather than treating semicolon-separated terms as synonyms.
 matches=list(re.finditer(r'(?m)^(\d{1,4}[a-z]?)\. ([^\n]{1,140}?) — ',s))
 assert len(matches)>850,len(matches)
 topics=[]
 for n,m in enumerate(matches):
  end=matches[n+1].start() if n+1<len(matches) else len(s)
  body=s[m.end():end].strip()
  # Cut trailing next classification headings, not article content.
  body=re.split(r'\n(?:CLASS [IVXLCDM]+|SECTION [IVXLCDM]+\.?)\s*\n',body,maxsplit=1)[0].strip()
  topics.append([m.group(1),m.group(2),body])
 print('Roget topics',len(topics),'unique numbers',len(set(t[0] for t in topics)),flush=True)
 return {'version':1,'topics':topics}

def corpus(p):
 data=collections.defaultdict(dict)
 relations={'obj','iobj','amod','advmod','nmod','obl','xcomp','ccomp','compound:prt'}
 def add(w,pos,kind,other,opos,prep,sid):
  if not w or w=='_' or not other or other=='_' or len(w)>80 or len(other)>80:return
  key=(pos,kind,other,opos,prep)
  a=data[fold(w)].setdefault(key,[0,[]]);a[0]+=1
  if len(a[1])<3 and sid and sid not in a[1]:a[1].append(sid)
 def sentence(lines,sid):
  rows={}
  for l in lines:
   a=l.split('\t')
   if len(a)==10 and a[0].isdigit():rows[int(a[0])]=a
  for i,a in rows.items():
   if not a[6].isdigit():continue
   h=rows.get(int(a[6]));r=a[7];base=r.split(':')[0]
   if not h or (r not in relations and base not in relations):continue
   if h[3] not in ('VERB','NOUN','ADJ','ADV','PROPN','AUX'):continue
   if a[3] not in ('VERB','NOUN','ADJ','ADV','PROPN','PRON','PART','ADP','AUX','SCONJ'):continue
   prep=' '.join(b[2] for j,b in sorted(rows.items()) if b[6]==str(i) and b[7] in ('case','mark') and b[2]!='_')
   tag=r if r=='compound:prt' else base
   add(h[2],h[3],tag,a[2],a[3],prep,sid)
   if tag in ('obj','amod','advmod','nmod','obl','compound:prt'):
    add(a[2],a[3],'rev:'+tag,h[2],h[3],prep,sid)
 sentences=0
 for name in ('train','dev','test'):
  for block in (p/('en_ewt-ud-'+name+'.conllu')).read_text(encoding='utf-8').split('\n\n'):
   if not block.strip():continue
   lines=block.splitlines();sid=next((x[12:] for x in lines if x.startswith('# sent_id = ')),'')
   sentence(lines,sid);sentences+=1
 out={}
 for w,vals in data.items():
  out[w]=[[*key,count,refs] for key,(count,refs) in sorted(vals.items(),key=lambda x:(-x[1][0],x[0]))]
 print('UD',sentences,'sentences',len(out),'keys',sum(map(len,out.values())),'association rows',flush=True)
 return {'version':1,'words':out}

def main(p):
 for n,h in HASHES.items():assert hashlib.sha256((p/n).read_bytes()).hexdigest()==h,n
 OUT.mkdir(exist_ok=True)
 files={}
 for name,builder in [('wordnet.gz',wordnet),('roget.gz',roget),('corpus.gz',corpus)]:files[name]=write(name,builder(p))
 shutil.copyfile(p/'LICENSE.txt',OUT/'UD-LICENSE.txt')
 shutil.copyfile(p/'README.md',OUT/'UD-README.txt')
 for name in ('NOTICE.txt','UD-LICENSE.txt','UD-README.txt','WORDNET-LICENSE.txt','ROGET-NOTICE.txt'):
  files[name]=hashlib.sha256((OUT/name).read_bytes()).hexdigest()
 (OUT/'manifest.json').write_text(json.dumps(files,indent=2)+'\n',encoding='utf-8')
if __name__=='__main__':main(Path(sys.argv[1]))
