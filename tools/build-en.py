"""Reproducible English morphology data. No guessed unknown-word inflections.
Sources: AGID (2016.01.19) and UniMorph eng; see public/en/NOTICE.txt.
Run: python tools/build-en.py PATH_TO_SOURCE_DIRECTORY
"""
from pathlib import Path
from collections import defaultdict, Counter
import gzip, hashlib, json, re, sys, unicodedata, shutil

OUT=Path(__file__).resolve().parents[1]/'public/en'
SOURCES={
 'eng':'20a191cefdc7cad6fa74b00f49d6f658684f17b14541aae372e5a3d5a8c15c67',
 'infl.txt':'df0c8f6edd4193d823abfad9e4ff6f42b4526211516649e1c73d4533aef749fa',
 'README':'57cadafd8f11481454a5e269a04ffde7951cc72845643613ca4235a84b10db32',
}
def clean(s):return unicodedata.normalize('NFC',' '.join(s.split()))
def valid(s):return 0<len(s)<=100 and any(c.isalpha() for c in s) and all(c.isalpha() or c in " -'’‐" or unicodedata.category(c).startswith('M') for c in s)
def build(folder):
 for name,digest in SOURCES.items():
  assert hashlib.sha256((folder/name).read_bytes()).hexdigest()==digest,name
 # Keys include POS. Each form retains slot, source and optional qualification.
 entries=defaultdict(set)
 def add(l,p,f,t,s,n=''):
  l,f=clean(l),clean(f)
  if valid(l) and valid(f):entries[l,p].add((f,t,s,n))
 counts=Counter()
 # AGID explicitly documents noun/verb/A (= adjective or adverb) slots.
 # Reject '?' POS, uncertain spellings, level >=2 and malformed groups.
 def candidates(group):
  for part in group.split(', '):
   m=re.fullmatch(r"([A-Za-z']+)(?: ([01](?:\.\d+)?))?(?: \{([^{}]{1,100})\})?",part)
   if m:
    f,level,note=m.groups()
    extra='; '.join(x for x in [note.replace('_',' ') if note else '', 'variant '+level if level else ''] if x)
    yield f,extra
 for line in (folder/'infl.txt').read_text(encoding='utf-8').splitlines():
  m=re.fullmatch(r"([A-Za-z']+) ([VNA]): (.+)",line)
  if not m:continue
  l,p,raw=m.groups()
  if p=='V' and l in ('be','wit','can','may','shall','will','must','ought'):continue # exceptional paradigms below
  slots=raw.split(' | ')
  if p=='N' and len(slots)==1:tags=['PL']
  elif p=='A' and len(slots)==2:tags=['CMPR','SPRL'];p='ADJ/ADV'
  elif p=='V' and len(slots)==3:tags=['PST+PP','ING','3SG']
  elif p=='V' and len(slots)==4:tags=['PST','PP','ING','3SG']
  else:continue
  forms=[]
  for t,g in zip(tags,slots):
   for f,n in candidates(g):
    for tag in t.split('+'):forms.append((f,tag,n))
  if not forms:continue
  add(l,p,l,{'V':'BASE','N':'SG','ADJ/ADV':'POS'}[p],'A')
  for f,t,n in forms:add(l,p,f,t,'A',n)
 # UniMorph is supplementary; prefer an existing AGID paradigm as a whole,
 # not an unreviewed amalgam of potentially conflicting forms.
 um=defaultdict(set)
 mapping={'N;SG':('N','SG'),'N;PL':('N','PL'),'ADJ':('ADJ','POS'),
  'ADJ;CMPR':('ADJ','CMPR'),'ADJ;SPRL':('ADJ','SPRL'),
  'V;NFIN;IMP+SBJV':('V','BASE'),'V;PRS;3;SG':('V','3SG'),
  'V;V.PTCP;PRS':('V','ING'),'V;PST':('V','PST'),'V;V.PTCP;PST':('V','PP')}
 for line in (folder/'eng').read_text(encoding='utf-8').splitlines():
  if not line.strip():continue
  l,f,tag=line.split('\t');l,f=clean(l),clean(f)
  if tag not in mapping or not valid(l) or not valid(f):continue
  p,t=mapping[tag]
  if t=='PL' and f.casefold() in ('countable','uncountable'):counts['bad_countability']+=1;continue
  if t in ('SG','POS','BASE') and f!=l:counts['bad_base']+=1;continue
  # The source contains many one-row, uninflected verbs and adjective labels.
  # Only import verbs with actual conjugation evidence; do not generate forms.
  um[l,p].add((f,t,'U',''))
 for (l,p),rows in um.items():
  if (l,p) in entries or (p=='ADJ' and (l,'ADJ/ADV') in entries):continue
  if p=='V' and not {'3SG','ING','PST','PP'}.issubset({r[1] for r in rows}):continue
  # Avoid pseudo-verb paradigms for modal auxiliaries, whose separate usage is handled below.
  if p=='V' and l in ('be','wit','can','may','shall','will','must','ought'):continue
  for f,t,s,n in rows:add(l,p,f,t,s,n)
 # Independently authored, small standard-English corrections and function-word
 # paradigms, clearly marked C (not attributed to AGID or UniMorph).
 def replace(l,p,forms):
  entries.pop((l,p),None)
  for t,fs in forms.items():
   for f in fs.split('|'):add(l,p,f,t,'C')
 def verb(l,third,ing,past,pp):
  replace(l,'V',{'BASE':l,'3SG':third,'ING':ing,'PST':past,'PP':pp})
 verb('be','is','being','was|were','been')
 entries['be','V'].discard(('is','3SG','C',''))
 entries['be','V'].discard(('was','PST','C',''))
 entries['be','V'].discard(('were','PST','C',''))
 for f,t in [('am','PRS1'),('is','3SG'),('are','PRSOTHER'),('was','PST13'),('were','PSTOTHER'),('were','IRREALIS')]:add('be','V',f,t,'C')
 verb('lie','lies','lying','lay|lied','lain|lied')
 # Keep distinct senses for lay/lain vs lied.
 entries['lie','V']={r for r in entries['lie','V'] if r[1] not in ('PST','PP')}
 for f,t,n in [('lay','PST','recline'),('lain','PP','recline'),('lied','PST','tell an untruth'),('lied','PP','tell an untruth')]:add('lie','V',f,t,'C',n)
 verb('can','cans','canning','canned','canned')
 verb('will','wills','willing','willed','willed')
 # 'must' as a verb is obscure; don't present it as inflected modal.
 for l,other in [('can','could'),('may','might'),('shall','should'),('will','would')]:
  replace(l,'MODAL',{'MODAL':l,'MODAL_ALT':other})
 for l in ['must','ought','could','might','should','would']:
  if l in ('could','might','should','would'):replace(l,'MODAL',{'MODAL':l})
  else:replace(l,'MODAL',{'MODAL':l})
 for l,forms in {
  'I':{'SUBJ':'I','OBJ':'me','POSSDET':'my','POSS':'mine','REFL':'myself'},
  'you':{'SUBJ':'you','OBJ':'you','POSSDET':'your','POSS':'yours','REFL':'yourself|yourselves'},
  'he':{'SUBJ':'he','OBJ':'him','POSSDET':'his','POSS':'his','REFL':'himself'},
  'she':{'SUBJ':'she','OBJ':'her','POSSDET':'her','POSS':'hers','REFL':'herself'},
  'it':{'SUBJ':'it','OBJ':'it','POSSDET':'its','REFL':'itself'},
  'we':{'SUBJ':'we','OBJ':'us','POSSDET':'our','POSS':'ours','REFL':'ourselves'},
  'they':{'SUBJ':'they','OBJ':'them','POSSDET':'their','POSS':'theirs','REFL':'themselves|themself'},
  'who':{'SUBJ':'who','OBJ':'whom|who','POSSDET':'whose','POSS':'whose'},
  'this':{'SG':'this','PL':'these'},'that':{'SG':'that','PL':'those'}
 }.items():replace(l,'PRON',forms)
 for l in ('a','an','the'):replace(l,'DET',{'BASE':l})
 # An attested comparison may have both adjective and adverb uses, not necessarily
 # the same sense. Preserve AGID's ambiguity except for these common examples.
 for l,p,cmpr,sprl in [('good','ADJ','better','best'),('well','ADV','better','best'),('bad','ADJ','worse','worst'),('badly','ADV','worse','worst')]:
  entries.pop((l,'ADJ/ADV'),None)
  replace(l,p,{'POS':l,'CMPR':cmpr,'SPRL':sprl})
 # Preserve distinct well adjective (healthy); irregular comparative too.
 replace('well','ADJ',{'POS':'well','CMPR':'better','SPRL':'best'})
 # Compact storage: only one string table for slot/source metadata; each form
 # retains optional variant/meaning qualification. No definitions in dataset.
 tags=sorted({r[1] for rows in entries.values() for r in rows});tid={t:i for i,t in enumerate(tags)}
 sources=['A','U','C'];sid={s:i for i,s in enumerate(sources)}
 records=[[l,p,[[f,tid[t],sid[s],*([n] if n else [])] for f,t,s,n in sorted(rows)]] for (l,p),rows in sorted(entries.items())]
 data={'version':1,'tags':tags,'sources':sources,'records':records}
 raw=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode('utf-8')
 packed=gzip.compress(raw,compresslevel=9,mtime=0);packed=packed[:9]+b'\xff'+packed[10:]
 OUT.mkdir(exist_ok=True)
 (OUT/'paradigms.gz').write_bytes(packed)
 (OUT/'manifest.json').write_text(json.dumps({'paradigms.gz':hashlib.sha256(packed).hexdigest()},indent=2)+'\n',encoding='utf-8')
 shutil.copyfile(folder/'README',OUT/'AGID-README.txt')
 print('records',len(records),'form rows',sum(len(r[-1]) for r in records),'bytes',len(packed),'POS',Counter(r[1] for r in records),'source rows',Counter(sources[f[2]] for r in records for f in r[-1]),'filtered',counts)
if __name__=='__main__':build(Path(sys.argv[1]))
