"""Collect explicit Wiktionnaire conjugation-page evidence, with revision IDs.
Only a single ordinary fr-conj-1 template without auxiliary/pronominal/defective
overrides qualifies. The template's documented default is avoir.
"""
import concurrent.futures as cf,gzip,json,pathlib,re,subprocess,sys,time,urllib.parse
from fr_data import OUT,write_parts
API='https://fr.wiktionary.org/w/api.php'
PREFIX='Conjugaison:français/'
AGENT='Slovar/0.1 (https://github.com/twwilightpretender/slovar; lexical research)'
def query(titles):
    url=API+'?'+urllib.parse.urlencode({'action':'query','prop':'revisions','rvprop':'content|ids','rvslots':'main','titles':'|'.join(titles),'format':'json','formatversion':'2','maxlag':'5'})
    for attempt in range(3):
        try:
            raw=subprocess.check_output(['curl.exe','-fsSL','--max-time','20','-A',AGENT,url])
            result=json.loads(raw)
            if 'query' not in result:raise RuntimeError(result.get('error'))
            return result['query']['pages']
        except Exception:
            if attempt==2:raise
            time.sleep(2**attempt)
def candidates():
    tags=json.loads((OUT/'frames.json').read_text(encoding='utf8'));old=json.loads((OUT/'lefff.json').read_text(encoding='utf8'))['records']
    frames=json.load(gzip.open(OUT/'lefff-frames.gz'))['records'];wiki=json.loads((OUT/'wiktionary-aux.json').read_text(encoding='utf8'))['records']
    out=set()
    for f in OUT.glob('entries-*.gz'):
        for l,r in json.load(gzip.open(f)).values():
            w=l[0]
            if l[2]!='Verbe' or not w.endswith('er') or not w.isalpha() or w in tags or w in old or 'v:'+w in frames or w in wiki or l[3] in ('impersonnel','défectif'):continue
            if any(f[3]=='participle' and f[5]=='past' and f[4] in ('masculine','invariable') and f[2] in ('singular','invariable') for f in r) and any(f[3]=='indicative' for f in r):out.add(w)
    return sorted(out)
def accepted(page):
    title=page['title']
    if not title.startswith(PREFIX) or not page.get('revisions'):return
    rev=page['revisions'][0];content=rev['slots']['main']['content'].strip()
    match=re.fullmatch(r'\{\{fr-conj-1\|([^{}]+)\}\}',content)
    if not match:return
    params=match[1].split('|')
    w=title[len(PREFIX):]
    if params[0].strip()+'er'!=w:return
    # Only ordinary template with positional phonetics or explicitly known
    # non-grammatical keys. No flags that affect conjugation or auxiliary.
    allowed={'pron','clé','pc','p.v1','p.v2','cat'}
    if any('=' in x and x.split('=',1)[0].strip() not in allowed for x in params[1:]):return
    if len(params)>12 or any(x.strip().startswith(('<!--','[[')) for x in params):return
    return (w,{'pageid':page['pageid'],'revid':rev['revid']})
def fetch():
    words=candidates();print('Candidates',len(words),flush=True)
    records={}; scanned=0
    template=query(['Modèle:fr-conj-1','Modèle:fr-conj'])
    ids={p['title']:p['revisions'][0]['revid'] for p in template if p.get('revisions')}
    assert len(ids)==2
    batches=[words[i:i+45] for i in range(0,len(words),45)]
    for batch in batches:
        pages=query([PREFIX+w for w in batch])
        for page in pages:
            row=accepted(page)
            if row and row[0] in batch:records[row[0]]=row[1]
        scanned+=len(batch)
        if scanned%225==0:print('Scanned',scanned,'accepted',len(records),flush=True)
        time.sleep(.25)
    payload={'source':'https://fr.wiktionary.org/','license':'CC BY-SA 4.0','retrieved':'2026-12-03','template_revisions':ids,'candidates':len(words),'records':dict(sorted(records.items()))}
    write_parts({'wiki-conjugation-aux.json':payload})
    print('Accepted',len(records),flush=True)
if __name__=='__main__':fetch()
