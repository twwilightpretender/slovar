"""Build the portable offline reader from exactly the same data as Desktop."""
from html import escape
import json
from pathlib import Path
import sys
from urllib.parse import quote
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2] / 'src/editions'
langs = dict(en='Английский', fr='Французский', de='Немецкий')
header = """<!doctype html>
<html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Platinum Readers · 30 текстов</title>
<style>
:root{color-scheme:light dark;--paper:#fbf9f4;--ink:#242d2b;--green:#00675c;--rule:#ccc9bd}
@media (prefers-color-scheme:dark){:root{--paper:#162220;--ink:#f6f1dc;--green:#80d2bb;--rule:#49645f}}
body{background:var(--paper);color:var(--ink);font:1.04rem/1.6 system-ui,sans-serif;max-width:45rem;padding:1.4rem;margin:auto}
h1,h2,.story{font:1.23rem/1.7 Georgia,serif}h1{font-size:clamp(2rem,7vw,3rem)}h2{font-size:2rem;margin:.5rem 0}article{padding:2rem 0;border-top:1px solid var(--rule)}
a,summary,b,dt{color:var(--green)}a,summary{text-underline-offset:.2em}summary{cursor:pointer;font-weight:600}details{margin:.75rem 0}dt{font-weight:bold}dd{margin:0 0 .65rem}
nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1rem;margin:2rem 0}nav a{display:block;padding:.3rem 0}p{margin:.75rem 0}
@media print{body{padding:0}article{break-before:page}footer{display:none}}
</style>
<body id="top"><h1>Platinum Readers</h1>
<p>Прочитайте текст и попробуйте ответить на вопрос. Затем откройте словарь и сверьтесь с примером ответа. Инструкции для импорта в Platinum и сведения о правах собраны в <a href="README.md">README.md</a>.</p>
<nav aria-label="Содержание">"""


def section(e, base):
    lang = e['language']
    text = ''.join(f'<p>{escape(p)}</p>' for p in e['text'].split('\n\n'))
    cards = ''.join(
        f'<dt lang="{lang}">{escape(c["front"])}</dt><dd>{escape(c["back"].splitlines()[0])}</dd>'
        for c in e['lesson']['cards'])
    return f"""
<article id="{e['id']}"><b>{e['id'].upper()} · {escape(e['author'])} · {e['year']}</b>
<h2 lang="{lang}">{escape(e['title'])}</h2>
<div class="story" lang="{lang}">{text}</div>
<h3>Проверьте себя</h3>
<p>{escape(e['question'])}</p>
<p>Найдите в тексте <b lang="{lang}">{escape(e['focus'])}</b> и объясните смысл выражения своими словами.</p>
<details><summary>Пример ответа</summary><p>{escape(e['answer'])}</p></details>
<details><summary>Слова и выражения</summary><dl>{cards}</dl></details>
<footer><a href="#top">К содержанию</a> · <a href="{quote(base)}.txt">Текст TXT</a> ·
<a href="{quote(base)}.json" download>Урок JSON</a> · <a href="{escape(e['source'])}">Источник онлайн</a></footer>
</article>"""


def archive(destination):
    entries = json.loads((root/'catalogue.json').read_text(encoding='utf-8'))
    files = {'README.md': (root/'README.md').read_text(encoding='utf-8')}
    page = header
    for lang, name in langs.items():
        page += f'<div><b>{name}</b>'
        for e in entries:
            if e['language'] == lang:
                page += f'<a lang="{lang}" href="#{e["id"]}">{escape(e["title"])}</a>'
        page += '</div>'
    page += '</nav><main>'
    for e in entries:
        base = f'{e["language"].upper()}/{e["id"]} {e["title"]}'
        files[base+'.txt'] = e['text']
        files[base+'.json'] = json.dumps(dict(format='platinum-lesson', version=1, **e['lesson']),
                                         ensure_ascii=False, indent=2)
        page += section(e, base)
    files['Readers.html'] = page + '</main></body></html>\n'
    if len(files) != 62:
        raise ValueError('Expected exactly 30 books and 30 lessons')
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


if __name__ == '__main__':
    archive(Path(sys.argv[1]))
