"""Collect explicit German Wiktionary auxiliary+participle pairs, retaining revisions.
Only forms also present in the pinned UniMorph/MucLex package qualify.
Data CC BY-SA 4.0; no definitions or example sentences copied.
"""
import concurrent.futures as cf,gzip,hashlib,json,pathlib,re,subprocess,time,urllib.parse
from collections import defaultdict
OUT=pathlib.Path(__file__).resolve().parents[1]/'public/de'
API='https://de.wiktionary.org/w/api.php'
AGENT='Slovar/0.1 (https://github.com/twwilightpretender/slovar; lexical research)'
def query(titles):
    url=API+'?'+urllib.parse.urlencode({'action':'query','prop':'revisions','rvprop':'content|ids','rvslots':'main','titles':'|'.join(titles),'format':'json','formatversion':'2','maxlag':'5'})
    for attempt in range(3):
        try:
            raw=subprocess.check_output(['curl.exe','-fsSL','--max-time','35','-A',AGENT,url])
            result=json.loads(raw)
            if 'query' not in result:raise RuntimeError(result.get('error'))
            return result['query']['pages']
        except Exception:
            if attempt==2:raise
            time.sleep(2**attempt)
def pairs(page,parts):
    if not page.get('revisions') or page['title'] not in parts:return []
    rev=page['revisions'][0]; s=rev['slots']['main']['content']
    out=set()
    # Restrict to the German language section. Extract the fields within one
    # table (not across homonymous or separable/inseparable senses).
    for section in re.split(r'(?m)^==(?!=).*?==\s*$',s)[1:]:
        # German Verb Übersicht itself is language-specific; no other language
        # can legitimately use this template.
        for m in re.finditer(r'\{\{Deutsch Verb Übersicht\s*\n(.*?)(?m:^\}\})',section,re.S):
            fields={}
            for line in m[1].splitlines():
                q=re.fullmatch(r'\s*\|\s*([^=]+?)\s*=\s*(.*?)\s*',line)
                if q:fields[q[1]]=q[2]
            aux={v for k,v in fields.items() if re.fullmatch(r'Hilfsverb(?:\*+|\d+)?',k) and v in ('haben','sein')}
            pp={v for k,v in fields.items() if re.fullmatch(r'Partizip II(?:\*+|\d+)?',k) and v in parts[page['title']]}
            # If multiple participles and auxiliaries are present, cannot infer pairing.
            if len(aux)>1 and len(pp)>1:continue
            for a in aux:
                for p in pp:
                    if page['title']=='werden' and p=='worden':continue
                    out.add((a,p,page['pageid'],rev['revid']))
    return sorted(out)
def fetch():
    file=OUT/'paradigms.gz';payload=json.loads(gzip.decompress(file.read_bytes()));tags=payload['tags']
    parts=defaultdict(set)
    for l,pos,g,s,rows in payload['records']:
        if pos=='V' and l.isalpha():
            parts[l].update(f for f,i in rows if 'PTCP' in tags[i].split(';') and 'PST' in tags[i].split(';'))
    parts={l:p for l,p in parts.items() if p}
    words=sorted(parts);print('Candidates',len(words),flush=True)
    records={}; scanned=0;failed=[]
    batches=[words[i:i+45] for i in range(0,len(words),45)]
    def one(batch):
        time.sleep(.25)
        try:return batch,query(batch),None
        except Exception as e:return batch,[],str(e)
    with cf.ThreadPoolExecutor(max_workers=2) as pool:
        for batch,pages,error in pool.map(one,batches):
            if error:failed.extend(batch);print('Failed batch',batch[0],error,flush=True)
            for page in pages:
                accepted=pairs(page,parts)
                if accepted and page['title'] in batch:records[page['title']]=accepted
            scanned+=len(batch)
            if scanned%450==0:print('Scanned',scanned,'accepted',len(records),flush=True)
    payload['grammar']['wikiAux']={k:v for k,v in sorted(records.items())}
    payload['grammar']['wikiAuxMeta']={'source':API,'license':'CC BY-SA 4.0','retrieved':'2026-12-03','candidates':len(words),'failed':failed}
    raw=gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0);raw=raw[:9]+b'\xff'+raw[10:]
    file.write_bytes(raw);(OUT/'manifest.json').write_text(json.dumps({'paradigms.gz':hashlib.sha256(raw).hexdigest()},indent=2),encoding='utf8')
    print('Accepted',len(records),'failed',len(failed),'pairs',sum(len(r) for r in records.values()),flush=True)
if __name__=='__main__':fetch()
