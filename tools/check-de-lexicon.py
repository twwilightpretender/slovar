import gzip,json,pathlib
root=pathlib.Path(__file__).resolve().parents[1]/'public/de'
payload=json.loads(gzip.decompress((root/'paradigms.gz').read_bytes()))
lex=payload['lexicon']
assert len(lex['groups'])==48613
assert sum(map(len,lex['groups']))==202241
assert len(lex['collocations'])==21972
assert sum(map(len,lex['collocations'].values()))==106902
assert len(lex['passive'])==933
assert lex['sentences']==15589
assert all(len(g)>1 and len(g)==len(set(g)) for g in lex['groups'])
assert any('Geist' in g and 'Vernunft' in g for g in lex['groups'])
assert ['dep','obj','treffen','VERB','',2] in lex['collocations']['Entscheidung|NOUN']
assert lex['passive']['bauen']['gebaut']>=2 and 'gehen' not in lex['passive']
assert all(n>0 and direction in ('head','dep') for rows in lex['collocations'].values() for direction,rel,w,pos,prep,n in rows)
print('OpenThesaurus groups, UD dependency counts and subject-bearing passive evidence OK')
