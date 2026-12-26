"""Offline regression check. Usage: python3 desktop/showcase/check.py [--release] FILE"""
import argparse
import json
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright
from build import build, repo

files = {
    'Platinum-Readers-Mobile.html', 'Platinum-Readers-230.zip', 'Platinum-Readers-Review.md',
    'Platinum-Downloads-1.0.0-rc.3.html', 'Checks.md'
}
catalogue = {e['language']:e for e in json.loads((repo/'src/editions/catalogue.json').read_text(encoding='utf-8'))
             if e['id'] in {'en-01', 'fr-04', 'de-01'}}


def check(browser, path, width, js=True):
    touch = width < 780
    p = browser.new_page(viewport={'width': width, 'height': 820}, has_touch=touch,
                         is_mobile=touch, offline=True, java_script_enabled=js,
                         color_scheme='dark' if width in [390, 900] else 'light',
                         reduced_motion='reduce' if touch else 'no-preference')
    p.set_default_timeout(3000)
    faults = []
    p.on('console', lambda m: faults.append(m.text[:300]) if m.type == 'error' else None)
    p.on('pageerror', lambda e: faults.append(str(e)))
    p.on('request', lambda r: faults.append(r.url[:150]))
    html = path.read_text(encoding='utf-8')
    p.set_content(html)
    p.evaluate('document.fonts.ready')
    q = p.locator

    def press(target):
        el = q(target) if isinstance(target, str) else target
        if touch:
            el.tap()
        else:
            el.click()

    def fits():
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        assert not faults, faults

    fits()
    links = q('a').evaluate_all("aa => aa.map(a => a.getAttribute('href'))")
    assert set(a for a in links if not a.startswith('#')) == files
    assert all(q(a).count() == 1 for a in links if a.startswith('#'))
    if js:
        assert q('#lesson').is_visible(), faults
        press('#cat')
        assert q('.room').get_attribute('data-pet') == 'lean'
        press('#cat')
        assert q('.room').get_attribute('data-pet') == 'flick'
        press('.intro a')
        languages = q('#languages button')
        assert languages.count() == 3
        for i, lang in enumerate(['en', 'fr', 'de']):
            press(languages.nth(i))
            entry = catalogue[lang]
            terms = q('#story button')
            assert terms.count() == 10 and q('#story').text_content() == entry['text']
            assert q('#title').text_content() == entry['title']
            assert q('#ru p').text_content() == entry['translation']
            assert q('#quiz > p').text_content() == entry['question'], (lang,q('#quiz > p').text_content(),entry['question'])
            assert q('#quiz details p').text_content() == entry['answer']
            p.evaluate("document.querySelectorAll('details').forEach(el => el.open = true)")
            fits()
            p.evaluate("document.querySelectorAll('details').forEach(el => el.open = false)")
            press(terms.last)
            assert q('#front').text_content() == terms.last.text_content()
            press('#flip')
            assert q('#meaning').is_visible() and q('#grade').is_visible()
            fits()
            press('#again')
            assert q('#front').text_content() == terms.first.text_content()
            count = 10 if width in (320, 1280) else 1
            for card in entry['lesson']['cards'][:count]:
                assert q('#front').text_content() == card['front']
                assert q('#meaning').is_hidden()
                press('#flip')
                assert q('#meaning').text_content()+'\n\n'+q('#quote').text_content() == card['back']
                fits()
                press('#known')
            assert q('#counter').text_content() == f'Знаю {count} из 10'
            if count == 10:
                assert q('#front').text_content() == 'Готово!'
                press('#flip')
                assert languages.nth((i+1)%3).get_attribute('aria-pressed') == 'true'
        press(languages.first)
        assert q('#counter').text_content() == f'Знаю {count} из 10'
        press('#reset')
        assert q('#counter').text_content() == 'Знаю 0 из 10'
        press(languages.last)
        assert q('#counter').text_content() == f'Знаю {count} из 10'
        p.set_content(html)
        press(languages.last)
        assert q('#counter').text_content() == 'Знаю 0 из 10'
    else:
        assert q('#lesson').is_hidden() and q('noscript article').count() == 3
        press(q('noscript summary').first)
        assert q('noscript details p').first.is_visible()
    for img in q('figure img').all():
        img.evaluate('el => {el.loading = "eager"; el.closest("details").open = true;}')
        img.evaluate('el => el.decode()')
        assert img.evaluate('el => el.naturalWidth === Number(el.getAttribute("width")) && el.naturalHeight === Number(el.getAttribute("height"))')
    fits()
    p.close()
    print(width, 'touch' if touch else 'pointer', 'interactive' if js else 'without JavaScript', 'OK')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('file', type=Path)
    args.add_argument('--release', action='store_true', help='Require all five sibling files.')
    opts = args.parse_args()
    path = opts.file.resolve()
    assert path.read_bytes() == build().encode('utf-8'), 'Rebuild the preview first'
    if opts.release:
        for name in sorted(files):
            assert (path.parent/name).is_file() and (path.parent/name).stat().st_size, name
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER') or shutil.which('chromium'))
        for width in [320, 360, 390, 768, 900, 1280]:
            check(browser, path, width)
        check(browser, path, 320, False)
        browser.close()
