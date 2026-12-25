"""Build the portable bilingual workbook and optional single-file phone edition."""
from html import escape as h
import json
from pathlib import Path
import sys
from urllib.parse import quote
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

here = Path(__file__).resolve().parent
root = here.parents[1] / 'src/editions'
langs = dict(en='Английский', fr='Французский', de='Немецкий')


def paths(item):
    stem = item['id']+' '+item['title']
    base = item['language'].upper()+'/'+stem
    return base+'.txt', 'RU/'+stem+'.txt', base+'.json'


def section(item, target, standalone):
    lang = item['language']
    parts = [f"""<article id="{item['id']}"><a class="back" href="#{lang}">‹ {langs[lang]} · Список</a><br>
<small>{item['id'].upper()} · {item['level']} · {h(item['theme'])}</small>
<h2 lang="{lang}">{h(item['title'])}</h2><p class="credit">{h(item['author'])} · {item['year']}</p><div class="story">"""]
    for original, translation in zip(item['text'].split('\n\n'), item['translation'].split('\n\n'), strict=True):
        parts.append(f'<p lang="{lang}">{h(original)}</p><details><summary>Перевод</summary><p>{h(translation)}</p></details>')
    gloss=next(card['back'].split('\n\n',1)[0] for card in item['lesson']['cards'] if card['front']==item['focus'])
    parts.append(f"""</div><div class="quiz"><b>Проверь себя</b><p>{h(item['question'])}</p>
<p>Что значит «<span lang="{lang}">{h(item['focus'])}</span>» в этом контексте?</p>
<details><summary>Пример ответа</summary><p>{h(item['answer'])}</p>
<p><span lang="{lang}">{h(item['focus'])}</span> — {h(gloss)}</p></details></div>
<h3>Слова из текста</h3><p class="hint">Вспомни перевод и нажми на выражение.</p>""")
    for card in item['lesson']['cards']:
        meaning, sentence = card['back'].split('\n\n',1)
        parts.append(f"""<details class="word"><summary lang="{lang}">{h(card['front'])}</summary>
<p>{h(meaning)}</p><blockquote lang="{lang}">{h(sentence)}</blockquote></details>""")
    source = item['source']
    credit = f'<a href="{h(source)}">Источник в интернете ↗</a>' if source.startswith('https://') else h(source)
    parts.append(f'<details class="credits"><summary>Об издании</summary><p>{h(item["rights"])}</p>{credit}</details>')
    if not standalone:
        text, translation, lesson = map(quote, paths(item))
        parts.append(f"""<div class="files"><a href="{text}">Текст TXT</a>
<a href="{translation}">Перевод TXT</a><a href="{lesson}" download>Урок JSON</a></div>""")
    label = 'Дальше →' if target != 'top' else 'К началу ↑'
    parts.append(f'<div class="foot"><a class="back" href="#top">К содержанию</a><a href="#{target}">{label}</a></div></article>')
    return '\n'.join(parts)


def workbook(entries, standalone=False):
    # CSS selectors progressively enhance the list. All stories, bilingual
    # paragraphs and card answers can be read offline without scripts.
    controls = ['<form class="controls">']
    filters = []
    for key, label in [('level','Уровень'), ('theme','Тема')]:
        controls.append(f'<label>{label}<select id="{key}"><option value="">Все</option>')
        for value in sorted({item[key] for item in entries}):
            controls.append(f'<option value="{h(value)}">{h(value)}</option>')
            filters.append(f'body:has(#{key} option[value="{value}"]:checked) .title:not([data-{key}="{value}"]){{display:none}}')
        controls.append('</select></label>')
    controls.append('<button type="reset">Сброс</button></form>')
    head = (here/'reader.html').read_text(encoding='utf-8')
    parts = [head.replace('<!--filters-->', '\n'.join(filters)), ''.join(controls),
             '<nav><a href="#en">English</a><a href="#fr">Français</a><a href="#de">Deutsch</a></nav>',
             '<p class="hint">Уровни A1–C2 приблизительные. Переводы и задания подготовлены с помощью ИИ. '
             'Перевод открывается под каждым абзацем. История повторений доступна в приложении Platinum Dict.</p>']
    if not standalone:
        parts.append('<p><a href="README.md">Как открыть урок в программе · Источники и права ↗</a></p>')
    for code, name in langs.items():
        parts.append(f'<section class="group" id="{code}"><h2>{name}</h2>')
        for item in entries:
            if item['language'] != code:
                continue
            parts.append(f"""<a class="title" href="#{item['id']}" data-no="{item['id'][-2:]}"
data-level="{item['level']}" data-theme="{h(item['theme'])}"><span><span lang="{code}">{h(item['title'])}</span>
<small>{item['level']} · {h(item['theme'])}</small></span></a>""")
        parts.append('<p class="count">Текстов в списке · </p><a class="back" href="#top">↑ К фильтрам</a></section>')
    parts.append('<main>')
    for i, item in enumerate(entries):
        target = entries[i+1]['id'] if i<len(entries)-1 else 'top'
        parts.append(section(item,target,standalone))
    return '\n'.join(parts)+'</main></body></html>\n'


def archive(destination, mobile=None):
    entries = json.loads((root/'catalogue.json').read_text(encoding='utf-8'))
    entries.sort(key=lambda e:(list(langs).index(e['language']),e['id']))
    files = {'README.md': (root/'README.md').read_text(encoding='utf-8'), 'Readers.html': workbook(entries)}
    for item in entries:
        text, translation, lesson = paths(item)
        files[text] = item['text']
        files[translation] = item['translation']
        files[lesson] = json.dumps(dict(format='platinum-lesson', version=1, **item['lesson']),
                                   ensure_ascii=False, indent=2)
    if len(files) != 302:
        raise ValueError('Expected exactly 100 books, translations and lessons')
    with ZipFile(destination, 'w') as z:
        for name, value in files.items():
            item=ZipInfo(name)
            item.create_system=3
            item.external_attr=0o100644 << 16
            z.writestr(item, value.encode('utf-8'), compress_type=ZIP_DEFLATED)
    with ZipFile(destination) as z:
        if z.testzip() is not None or any(z.read(n).decode('utf-8') != files[n] for n in files):
            raise ValueError('ZIP round-trip failed')
    print(f'{len(files)} files in {destination}')
    if mobile:
        mobile.write_text(workbook(entries, True),encoding='utf-8')
        print(f'Standalone version in {mobile}')


if __name__ == '__main__':
    archive(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv)>2 else None)
