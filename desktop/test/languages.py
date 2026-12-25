"""xvfb-run -a python3 desktop/test/languages.py /path/to/Platinum-Start

Install the bundled language modules through the Electron UI, then repeat
lookups with the same profile. No external dictionary folder is connected.
"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from smoke import desktop, launch, wait


def query(page, word):
    page.fill('#fr-panel form input', word)
    page.press('#fr-panel form input', 'Enter')


def english_cache(page):
    pack = desktop / 'dist' / 'en'
    release = json.loads((pack / 'manifest.json').read_text())['paradigms.gz']
    cached = page.evaluate("""async () => {
        const c = await caches.open('slovar-en-pack-v1');
        const hash = await (await c.match('/en/.active')).text();
        const r = await c.match('/en/.data/' + hash + '/paradigms.gz');
        const data = new Uint8Array(await r.arrayBuffer());
        return [hash, data.length, data[0], data[1]];
    }""")
    assert cached == [release, (pack / 'paradigms.gz').stat().st_size, 31, 139]


def english_extras(page, install):
    query(page, 'knowledge')
    page.wait_for_selector('.en-entry[data-lemma=knowledge]')
    page.click('[data-section=synonyms]')
    if install:
        page.click('[data-profile-section=synonyms] .en-lex-install button')
    wait(page, "document.querySelector('.en-wordnet')?.textContent.includes('cognition')", 30000)
    page.click('[data-section=phonetics]')
    query(page, 'record')
    if install:
        page.click('[data-profile-section=phonetics] .en-plus-install button')
    wait(page, "document.querySelectorAll('.en-phonetic-row').length >= 2", 30000)
    print('English lexical and phonetic data ready')


def check(page, install):
    if install:
        page.click('#desktop-skip')
    page.click('#pd-launcher [data-pd-action=linguistics]')
    for language, word, selector, expected in [
        ('en', 'understood', '.en-entry[data-lemma=understand] .fr-morph', 'Past Participle'),
        ('de', 'Häusern', '.de-entry[data-lemma=Haus] .fr-morph', 'Dativ'),
        ('la', 'puellae', '.classical-forms h3', 'puella'),
        ('grc', 'λόγου', '.classical-forms h3', 'λόγος'),
        ('fr', 'résolvions', '.fr-result h3', 'résoudre'),
    ]:
        page.click('[data-profile-language=' + language + ']')
        query(page, word)
        if install:
            page.click('.fr-install button')
        wait(page, f"document.querySelector('{selector}')?.textContent.includes('{expected}')", 45000)
        print(language, word, '→', expected)
        if language == 'en':
            english_cache(page)
            english_extras(page, install)


if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        for install in (True, False):
            with launch(pw, Path(name)) as (page, _, _):
                compressed = []
                page.on('request', lambda r: compressed.append(r.url) if r.url.endswith('.gz') else None)
                check(page, install)
                if install:
                    assert any(url.endswith('/en/paradigms.gz') for url in compressed)
                else:
                    assert not compressed, 'Language files were fetched again: ' + str(compressed[:3])
                print('Offline packs installed' if install else 'Offline packs survived restart')
