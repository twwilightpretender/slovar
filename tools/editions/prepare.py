"""Reproduce the offline reader catalogue with Python 3.10+ and local source text files."""
from pathlib import Path
import hashlib
import json
import re
import sys
import unicodedata

here = Path(__file__).resolve().parent
destination = here.parents[1] / 'src/editions/catalogue.json'
# The bounds select individual pieces, excluding chapter titles, tables, editorial matter and images.
books = {
    'en': dict(filename='pg28.txt',
               sha='cb57aa3fea06bdf10239e6f29c313c83f18c007fde05e53ff726d422fdc3a8b1',
               bounds=[(45,48),(61,64),(74,77),(99,104),(145,148),(168,173),(173,177),(213,217),(221,224),(292,299)],
               author='Aesop · Joseph Jacobs',year=1894,
               source='https://en.wikisource.org/wiki/The_Fables_of_%C3%86sop_(Jacobs)',
               rights='Общественное достояние. Эзоп в пересказе Джозефа Джейкобса (1854–1916). The Fables of Aesop, Macmillan, 1894.'),
    'fr': dict(filename='pg44255.txt',
               sha='83551a9935cf4e82d1878ab62ddb21e56574d22efb4e7943835ddb4a1394bc9a',
               bounds=[(11,19),(19,28),(28,40),(40,56),(195,204),(309,319),(319,327),(342,356),(396,409),(418,429)],
               author='Jules Renard',year=1896,
               source='https://archive.org/details/histoiresnaturel44255gut',
               rights='Общественное достояние. Жюль Ренар (1864–1910). Histoires naturelles, Ernest Flammarion, Париж. 1896 — принятая датировка сборника.'),
    'de': dict(filename='pg9375.txt',
               sha='b9063985b8f322ee0b8b6eb2eb197e4a48c70e252d21400cfcddec4851bcdcee',
               bounds=[(14,17),(20,23),(30,34),(36,40),(57,61),(68,70),(117,121),(186,189),(194,198),(210,218)],
               author='Gotthold Ephraim Lessing',year=1759,
               source='https://archive.org/details/ausgewhltefabeln09375gut',
               rights='Общественное достояние. Готхольд Эфраим Лессинг (1729–1781). Ausgewählte Fabeln. Басни из сборника Fabeln, Берлин, 1759.'),
}


def pieces(root, lang):
    book = books[lang]
    path = root / book['filename']
    if hashlib.sha256(path.read_bytes()).hexdigest() != book['sha']:
        raise ValueError(f'Unverified source version: {path.name}. Check the edition and paragraph breaks.')
    body = path.read_text(encoding='utf-8').split('*** START OF THE PROJECT GUTENBERG EBOOK')[1].split('*** END')[0]
    paragraphs = [' '.join(p.split()) for p in re.split(r'\n{2,}', body)]
    for number, (i,j) in enumerate(book['bounds'],1):
        title = paragraphs[i]
        if lang == 'fr':
            title = title.capitalize().replace("'", "’")
        content = '\n\n'.join(paragraphs[i+1:j])
        # These typographical substitutions do not change words or punctuation within words.
        content = re.sub(r' *-- *', ' — ', content).strip()
        if lang == 'fr':
            content = content.replace("'", '’').replace('oeil','œil').replace('coeur','cœur').replace('oeufs','œufs')
        if lang == 'de':
            content = re.sub(r'"([^"]+)"', r'„\1“', content)
        yield dict(id=f'{lang}-{number:02}',title=title,language=lang,
                   **{k:book[k] for k in ('author','year','source','rights')},
                   text=unicodedata.normalize('NFC',content))


def snippet(text, term):
    # Keep speech attributions such as “Safe!” sneered the Tree together.
    hit = re.search(r'(?<!\w)'+re.escape(term)+r'(?!\w)', text)
    if not hit:
        raise ValueError('Term not in work: '+term)
    boundaries = r'[.!?][“”]?\s+(?=[A-ZÀ-Þ„“])|\n\n'
    left=0
    stop=len(text)
    for m in re.finditer(boundaries, text):
        # Do not cut off the remainder of an open quotation in dialogue.
        if len(re.findall('[“”„]', text[:m.end()])) % 2:
            continue
        if m.end() <= hit.start():
            left=m.end()
        elif hit.end() <= m.end():
            stop=m.end()
            break
    return text[left:stop].strip()


def catalogue(works):
    terms = {}
    for block in (here/'lessons.txt').read_text(encoding='utf-8').strip().split('\n\n'):
        name,*rows=block.splitlines()
        if name in terms or len(rows)!=10:
            raise ValueError('Each story needs ten cards: '+name)
        terms[name]=rows
    questions={}
    for line in (here/'reading.txt').read_text(encoding='utf-8').splitlines():
        name,question,answer,focus=line.split(' | ')
        if name in questions:
            raise ValueError('Duplicate question '+name)
        questions[name]=dict(question=question,answer=answer,focus=focus)
    items=[]
    for work in works:
        cards=[]
        for row in terms.pop(work['id']):
            front,gloss=row.split(' = ')
            quote=snippet(work['text'],front)
            cards.append(dict(language=work['language'],front=front,back=gloss+'\n\n'+quote))
        work.update(questions.pop(work['id']))
        if not any(card['front']==work['focus'] for card in cards):
            raise ValueError('Missing focus word in '+work['id'])
        work['lesson']=dict(title=work['title'],cards=cards)
        items.append(work)
    if terms or questions:
        raise ValueError('Unmatched lessons')
    return items



levels = {
    'en': 'B1 B2 B1 B2 B1 B1 B1 B2 B1 B1',
    'fr': 'C1 B2 B2 C1 B2 C1 B2 C1 C1 C1',
    'de': 'B2 B2 B2 B2 C1 B2 B2 C1 C1 C1',
}


def added_works():
    # The editor chooses the term that supports the comprehension question.
    for block in (here/'originals.txt').read_text(encoding='utf-8').strip().split('\n\n'):
        heading,text,translation,words,quiz=block.splitlines()
        id,level,theme,title=heading.split(' ',3)
        lang=id[:2]
        text=text.replace(' / ','\n')
        question,answer,focus=quiz.split('|')
        cards=[]
        for row in words.split('|'):
            front,gloss=row.split('=')
            quote=snippet(text,front)
            cards.append(dict(language=lang,front=front,back=gloss+'\n\n'+quote))
        if len(cards)!=10:
            raise ValueError(f'Ten cards expected in {id}')
        if not any(card['front']==focus for card in cards):
            raise ValueError('Missing focus word in '+id)
        yield dict(id=id,title=title,language=lang,author='Platinum Readers',year=2026,
                   source=f'Platinum Readers · {id.upper()}',
                   rights='Учебная миниатюра, созданная для Platinum Readers с помощью ИИ. Русский перевод и задания подготовлены для этого сборника.',
                   level=level,theme=theme,text=text,translation=translation.replace(' / ','\n'),
                   question=question,answer=answer,focus=focus,lesson=dict(title=title,cards=cards))


def extend(items):
    translations={}
    for block in (here/'translations.txt').read_text(encoding='utf-8').strip().split('\n\n'):
        if not block:continue
        id,*paragraphs=block.splitlines()
        if id in translations:raise ValueError('Duplicate translation '+id)
        translations[id]='\n\n'.join(paragraphs)
    for work in items:
        lang=work['language']
        index=int(work['id'][3:])-1
        work.update(level=levels[lang].split()[index],theme='Природа' if lang=='fr' else 'Басни')
        work.update(translation=translations.pop(work['id']))
    if translations:raise ValueError('Unmatched translations')
    return items+list(added_works())


def check_sources():
    # Keep only the packaged public-domain texts and attribution, independently
    # pinned by check.mjs. Rebuild all teaching material from the four TXT files.
    packaged = json.loads(destination.read_text(encoding='utf-8'))
    keys = ('id', 'title', 'language', 'author', 'year', 'source', 'rights', 'text')
    classics = ({k: work[k] for k in keys} for work in packaged[:30])
    rebuilt = extend(catalogue(classics))
    for work, expected in zip(rebuilt, packaged, strict=True):
        if work != expected:
            raise ValueError('Teaching material differs from catalogue.json in '+work['id'])
    print(f'Checked all {len(rebuilt)} lessons against local TXT sources.')


if __name__ == '__main__':
    if sys.argv[1:] == ['--check']:
        check_sources()
    else:
        root = Path(sys.argv[1])
        data=extend(catalogue(work for lang in books for work in pieces(root, lang)))
        destination.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(f'{len(data)} stories written to {destination.name}')
