from pathlib import Path
import collections, gzip, hashlib, json, re, sys, unicodedata, xml.etree.ElementTree as ET, zipfile, shutil
from html.parser import HTMLParser
OUT=Path(__file__).resolve().parents[1]/'public/en-plus'
HASHES={'cmudict.dict':'81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22','CMU-LICENSE.txt':'bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a','morphy-readme.md':'7287329f87a75140cfcd829a0cf13509243388a997621184dffccee1c40640fa','derivation.tsv':'5920edacc1888b14464fc5cd96beea0a721221d56d1dc0e49de22f4c7c537c50','inflection.tsv':'6295cd9a0e72e260298d8d80dc1e512e5d37ea44617dd2df6fbeef02f50bcc3f','vn.zip':'e8e57ffa21189ed7e114a15c1c42a2103d577d5d710d7f065216d9269b1bad26','VN-LICENSE.txt':'6a28570a960b693eb96800264ff1379eb374436dec6211b23b516e54b6e2f13f','akl.html':'23eb22288d6200b2c2ecfcaa9f4399f3433200f710600fc0102b52a338ff39be'}
def fold(s):return unicodedata.normalize('NFC',s).strip().lower().replace('’',"'")
def compact(name,data):
 b=gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0)
 b=b[:9]+b'\xff'+b[10:];(OUT/name).write_bytes(b);print(name,len(b),flush=True);return hashlib.sha256(b).hexdigest()
def pronunciation(p):
 out=collections.defaultdict(list)
 for l in (p/'cmudict.dict').read_text(encoding='utf-8').splitlines():
  if not l or l.startswith(';;;'):continue
  w,_,phones=l.partition(' ');w=re.sub(r'\(\d+\)$','',w)
  phones=phones.split('#')[0].strip()
  if not phones or not re.fullmatch(r'(?:[A-Z]+[012]? ?)+',phones):continue
  if phones not in out[fold(w)]:out[fold(w)].append(phones)
 print('CMU',len(out),sum(map(len,out.values())),flush=True)
 return {'version':1,'words':out}
def derivation(p):
 edges=[];index=collections.defaultdict(list);seen=set()
 for line in (p/'derivation.tsv').read_text(encoding='utf-8').splitlines():
  row=tuple(line.split('\t'))
  if len(row)!=6 or row in seen or not all(row):continue
  seen.add(row);i=len(edges);edges.append(row)
  for w in sorted(set(map(fold,row[:2]))):index[w].append(i)
 seg=collections.defaultdict(list);bad=0
 for line in (p/'inflection.tsv').read_text(encoding='utf-8').splitlines():
  l,w,tag,parts=line.split('\t')
  # Only surface-exact segmentations; do not pretend stem alternations concatenate.
  if '|' not in parts or parts.replace('|','')!=w:bad+=1;continue
  row=[l,w,tag,parts]
  if row not in seg[fold(w)]:seg[fold(w)].append(row)
 print('MorphyNet',len(edges),len(index),sum(map(len,seg.values())),'exact segmentation rows; excluded',bad,flush=True)
 return {'version':1,'edges':edges,'index':index,'segments':seg}
def verbnet(p):
 classes={};words=collections.defaultdict(list)
 def tree(e):
  return [e.tag,dict(e.attrib),[tree(c) for c in e]]
 def visit(e,parent=None):
  id=e.attrib['ID'];assert id not in classes,id
  members=[m.attrib for m in e.findall('MEMBERS/MEMBER')]
  roles=[tree(r) for r in e.findall('THEMROLES/THEMROLE')]
  frames=[]
  for f in e.findall('FRAMES/FRAME'):
   desc=f.find('DESCRIPTION')
   frames.append({'description':dict(desc.attrib) if desc is not None else {},'examples':[' '.join(x.itertext()).strip() for x in f.findall('EXAMPLES/EXAMPLE')],'syntax':[tree(x) for x in f.findall('SYNTAX/*')],'semantics':[tree(x) for x in f.findall('SEMANTICS/PRED')]})
  classes[id]={'id':id,'parent':parent,'members':members,'roles':roles,'frames':frames}
  for m in members:
   key=fold(m.get('name','').replace('_',' '))
   if key and id not in words[key]:words[key].append(id)
  for child in e.findall('SUBCLASSES/VNSUBCLASS'):visit(child,id)
 with zipfile.ZipFile(p/'vn.zip') as z:
  for n in sorted(z.namelist()):
   if '/verbnet3.4/' in n and n.endswith('.xml'):visit(ET.fromstring(z.read(n)))
 print('VerbNet',len(classes),len(words),sum(len(c['frames']) for c in classes.values()),flush=True)
 return {'version':1,'classes':classes,'words':words}
class Cells(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.cell=False;self.text='';self.cells=[]
 def handle_starttag(self,t,a):
  if t=='td':self.cell=True;self.text=''
 def handle_data(self,d):
  if self.cell:self.text+=d
 def handle_endtag(self,t):
  if t=='td' and self.cell:self.cells.append(' '.join(self.text.split()));self.cell=False
def academic(p):
 s=(p/'akl.html').read_text(encoding='utf-8')
 assert 'Creative Commons Attribution 4.0' in s
 parser=Cells();parser.feed(s);out=collections.defaultdict(list);counts={}
 for i,c in enumerate(parser.cells[:-1]):
  m=re.fullmatch(r'(\d+) (nouns|verbs|adjectives|adverbs|other words|others)',c,re.I)
  if not m:continue
  count,pos=m.groups();rows=[x.strip() for x in parser.cells[i+1].split(',') if x.strip()]
  print('AKL',pos,count,len(rows),flush=True)
  counts[pos]=len(rows)
  for w in rows:
   out[fold(w)].append([w,pos])
   if w=='account (for)':out['account'].append([w,pos]);out['account for'].append([w,pos])
 assert counts=={'nouns':353,'verbs':233,'adjectives':180,'adverbs':86,'others':75},counts
 return {'version':1,'words':out,'counts':counts}
def main(p):
 for n,h in HASHES.items():assert hashlib.sha256((p/n).read_bytes()).hexdigest()==h,n
 OUT.mkdir(exist_ok=True)
 files={}
 for n,fn in [('phonetics.gz',pronunciation),('morphy.gz',derivation),('verbnet.gz',verbnet),('academic.gz',academic)]:files[n]=compact(n,fn(p))
 for n in ['CMU-LICENSE.txt','VN-LICENSE.txt']:shutil.copyfile(p/n,OUT/n)
 shutil.copyfile(p/'morphy-readme.md',OUT/'MORPHYNET-README.txt')
 for n in ['CMU-LICENSE.txt','VN-LICENSE.txt','MORPHYNET-README.txt','NOTICE.txt']:
  files[n]=hashlib.sha256((OUT/n).read_bytes()).hexdigest()
 (OUT/'manifest.json').write_text(json.dumps(files,indent=2)+'\n',encoding='utf-8')
if __name__=='__main__':main(Path(sys.argv[1]))
