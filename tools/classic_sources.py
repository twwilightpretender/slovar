"""Additional pinned, offline sources. Read data only, never extract or run archives."""
import csv
from collections import Counter
import hashlib
import io
import re
import unicodedata as ud
import xml.etree.ElementTree as ET
from zipfile import ZipFile

LEX='60c6f115a354abc3ad24456a5bbba7f3b7cae8fc'
TREE='bf4334f0af5e13d16b04c1cccd6237e683ac6f5f'
def archive(folder,name,revision,expected):
    path=folder/(name+'.zip')
    if hashlib.sha256(path.read_bytes()).hexdigest()!=expected:
        raise ValueError(f'Check provenance of {path} before importing')
    z=ZipFile(path)
    if z.comment.decode()!=revision:
        raise ValueError(name)
    return z

def latinflexi(folder):
    with archive(folder,'LatInfLexi',LEX,'b11bfdf20d050c63873b10afbb300e85bc165879b8fc198ac5b92f5d07c39d9b') as z:
        def rows(table):
            with z.open('LatInfLexi-master/LatInfLexi-'+table+'.csv') as stream:
                yield from csv.DictReader(io.TextIOWrapper(stream,encoding='utf8'))
        # Prefer complete paradigms for high-frequency verbs. For less common verbs
        # only keep positive-frequency cells. Skip composite and defective labels.
        ranks=sorted((int(r['frequency_Antiquitas'] or 0),r['lexeme_id']) for r in rows('lexemes')
                     if r['POS']=='verb' and r['lexeme_id'].split('_')[0].rstrip('0123456789').isalpha())
        high={id for _,id in ranks[-700:]}
        codes=dict(iprf='IMPF',pprf='PLUP',fprf='FUTPRF',inf='NFIN',m='MASC',f='FEM',n='NEUT')
        heads={}
        for r in rows('forms'):
            id=r['lexeme']
            lemma=id.split('_')[0]
            form=r['orth_form']
            if r['cell']=='prs.act.ind.1.sg' and lemma.rstrip('0123456789').isalpha() and form.isalpha():
                heads[id]=form
            lemma=heads.get(id,lemma)
            if not lemma.isalpha() or not form.isalpha():continue
            bits=r['cell'].split('.')
            pos='V' if r['POS']=='verb' else 'N'
            if pos=='V' and id not in high and not int(r['frequency'] or 0):continue
            if 'ptcp' in bits:pos='V.PTCP';bits.remove('ptcp')
            if bits[0] in ('gdv','sup','ger'):pos=bits.pop(0).upper()
            yield lemma,form,pos+'@L',';'.join(codes.get(x,x.upper()) for x in bits)

POS=dict(n='N',a='ADJ',p='PRON',v='V',m='NUM')
CODES=[
    dict(zip('123','123')),dict(s='SG',d='DU',p='PL'),
    dict(p='PRS',i='IMPF',r='PRF',l='PLUP',t='FUTPRF',f='FUT',a='AOR'),
    dict(i='IND',s='SBJV',n='NFIN',m='IMP',o='OPT'),
    dict(a='ACT',p='PASS',m='MID',e='MP',d='DEP'),
    dict(m='MASC',f='FEM',n='NEUT'),
    dict(n='NOM',g='GEN',d='DAT',a='ACC',v='VOC',b='ABL',l='LOC'),
    dict(c='COMP',s='SUPER',p='')
]
def perseus(folder,lang,credits):
    fixed=Counter()
    closed={'r':'ADP','d':'ADV','c':'CONJ','g':'PART','i':'INTJ'}
    with archive(folder,'treebank_data',TREE,'4b16d6697de3b0ea0ce20de13a21314d8755f663edd9769e4b3f23c33ef3cd74') as z:
        prefix='treebank_data-master/v2.1/'+('Greek' if lang=='grc' else 'Latin')+'/texts/'
        for path in sorted(z.namelist()):
            if not path.startswith(prefix) or not path.endswith('.xml'):continue
            credits.add(path.split('/')[-1])
            with z.open(path) as f:
                for _,node in ET.iterparse(f):
                    if node.tag in ('persName','name') and node.text:credits.add(node.text.strip())
                    if node.tag!='word':
                        node.clear()
                        continue
                    a=node.attrib
                    tag=a.get('postag','')
                    node.clear()
                    if len(tag)!=9 or 'artificial' in a:continue
                    if tag[0] in closed:
                        lemma=re.sub(r'[0-9]+$','',a.get('lemma',''))
                        form=a.get('form','').lower()
                        if lang=='grc' and form.endswith(("'",'’','ʼ','᾽')):form=form[:-1]+'\u0313'
                        # Do not silently flatten marked comparative/superlative adverbs.
                        desc={'c':'COMP','s':'SUPER'}.get(tag[8],'INVAR')
                        fixed[lemma,form,closed[tag[0]]+'@P',desc]+=1
                        continue
                    if tag[0] not in POS:continue
                    pos=POS[tag[0]]
                    if pos=='V':
                        pos=dict(p='V.PTCP',d='GER',g='GDV').get(tag[4],pos)
                        if lang=='grc' and pos in ('GER','GDV'):continue
                        if pos=='V' and (tag[4] not in CODES[3] or tag[3]=='-'):continue
                        if pos=='V' and tag[4]!='n' and '-' in tag[1:3]:continue
                    if pos not in ('V','GER') and (tag[2]=='-' or tag[7]=='-'):continue
                    tags=[c.get(k) for c,k in zip(CODES,tag[1:])]
                    # Strip only homograph numbers. Keep the actual token spelling.
                    lemma=re.sub(r'[0-9]+$','',a.get('lemma',''))
                    form=a.get('form','').lower()
                    if lang=='grc' and lemma=='ὁ':continue
                    if not lemma or not form:continue
                    yield lemma,form,pos+'@P',';'.join(x for x in tags if x)
    for row,count in sorted(fixed.items()):
        if count>=2:yield row

def notice(lang,code,checksum,credits):
    base=('English Wiktionary contributors. Kyle Gorman, Arya McCarthy, Ryan Cotterell, Khuyagbaatar Batsuren.'
          if lang=='la' else 'Wikipedia contributors (source as credited by UniMorph grc).')
    lat=f"""
LatInfLexi 2.0, Pellegrini, M., Passarotti, M. & Beniamine, S. (2023).
https://doi.org/10.5281/zenodo.10522692
https://github.com/matteo-pellegrini/LatInfLexi/tree/{LEX}
CC BY-SA 4.0. Semi-automatically generated forms from Lemlat.
Selected by frequency and cell, excluding composite labels and nonword markers.
""" if lang=='la' else ''
    return f"""Platinum Dict · {lang} · adapted morphology data · CC BY-SA 4.0
https://creativecommons.org/licenses/by-sa/4.0/
No warranty. No endorsement. Share adaptations under the same terms with credit.

UniMorph contributors · https://github.com/unimorph/{code}
{base}
Input file {code}, SHA-256 {checksum}
CC BY-SA 3.0 · https://creativecommons.org/licenses/by-sa/3.0/
{lat}
Ancient Greek and Latin Dependency Treebank v2.1. Copyright 2014 The Perseus Digital Library, Tufts University.
https://github.com/PerseusDL/treebank_data/tree/{TREE}/v2.1
CC BY-SA 3.0 US · https://creativecommons.org/licenses/by-sa/3.0/us/
Release editor Giuseppe G. A. Celano and AGLDT annotators. Original credits in each XML header.
Only deduplicated morphological annotations, no sentences or token order.

Changes: selected single words, removed Greek article prefixes in UniMorph, normalized Unicode,
mapped tags, removed treebank homograph numbers, lowercased tokens, grouped and indexed paradigms.
Adverbs, prepositions, conjunctions, particles and interjections require two corpus occurrences.
AGLDT files and credits:
"""+'\n'.join(sorted(credits))+'\n'
