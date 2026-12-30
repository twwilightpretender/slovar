"""python3 tools/book-cards-check.py [dist], with Python Playwright and Chromium.

The browser runs against an ephemeral loopback origin with synthetic books and
GLS dictionaries. SLOVAR_BROWSER may point to a system Chromium executable.
"""
import csv
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def cards(page):
    return page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1')||'[]')")


def traces(page):
    return page.evaluate("JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1')||'[]')")


def fit(page, selector='#book-cards'):
    node = page.locator(selector)
    node.wait_for()
    assert node.evaluate('n => n.clientWidth && n.scrollWidth <= n.clientWidth + 1'), selector


def upload(page, text):
    page.locator('#coverage-file').set_input_files(
        dict(name='Novel.txt', mimeType='text/plain', buffer=text.encode('utf-8')))
    page.wait_for_selector('#coverage-language:enabled')
    page.locator('#coverage-language').select_option('en')


def dictionaries(page, folder):
    (folder / 'Test-en-ru.gls').write_text(
        '### Glossary section:\ncastle\n<b>замок</b><script>window.unsafe=1</script>\n\n'
        'bridge\n<b>мост</b><img src="https://example.invalid/a" onerror="window.unsafe=1">\n\n',
        encoding='utf-8')
    (folder / 'Test-en-en.gls').write_text(
        '### Glossary section:\ncastle\nA fortified building.\n\nbridge\nA crossing over a river.\n\n',
        encoding='utf-8')
    page.locator('#fallback').set_input_files(str(folder))
    page.wait_for_function("window.releaseIndex && window.__dbg.state.status.filter(s=>s.s==='ready').length===2")


def start(page, url, lang):
    page.set_default_timeout(10000)
    page.add_init_script("localStorage.setItem('pd-lang','" + lang + "');"
                         "localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.goto(url, wait_until='domcontentloaded')
    page.locator('#pd-launcher .pd-choice button').last.click()


def csv_words(page, selector):
    with page.expect_download() as save:
        page.click(selector)
    with save.value.path().open(encoding='utf-8-sig', newline='') as rows:
        return [r['word_form'] for r in csv.DictReader(rows)]


def combined(page):
    page.click('#pd-launcher [data-pd-action=coverage]')
    upload(page, 'The castle and the bridge. The castle by the bridge. Beyond the bridge.')
    page.click('#coverage-picks')
    page.click('.study-create-set')
    assert page.inner_text('#book-submit') == 'Создать и учить'
    page.fill('#book-count', '2')
    assert page.locator('#book-translation').is_disabled()
    assert not page.locator('#book-submit').is_disabled()
    page.evaluate('window.releaseIndex()')
    page.locator('#book-translation').check()
    page.locator('#book-definition').check()
    fit(page)
    page.click('#book-preview')
    answers = page.locator('#book-cards textarea')
    answers.first.wait_for()
    fit(page)
    values = answers.evaluate_all('rows=>rows.map(x=>x.value)')
    assert len(values) == 2, values
    for primary, definition in [('мост', 'A crossing'), ('замок', 'A fortified')]:
        assert any(v.startswith(primary + '\n\n') and definition in v and 'The castle' in v for v in values), values
    assert all('unsafe' not in v and '<b>' not in v and '<img' not in v for v in values)
    page.click('#book-submit')
    page.wait_for_selector('.pd-flash-face')
    assert page.inner_text('.pd-flash-word') == 'bridge'
    assert len(cards(page)) == 2
    page.click('.pd-flash-face')
    assert page.inner_text('.pd-flash-answer') == 'мост'
    page.click('[data-rating=good]')
    trace = traces(page)
    assert len(trace) == 1
    assert sum(c['reviews'] for c in cards(page)) == 1
    original = cards(page)
    # Start another set from the filtered matrix. Existing words and schedules
    # must stay intact. The original, ungraded castle is due at this point.
    page.evaluate("document.querySelector('.pd-nav [data-pd-action=coverage]').click()")
    page.click('#coverage-run')
    page.wait_for_selector('#coverage-matrix')
    assert page.locator('#coverage-controls').is_hidden()
    assert page.locator('#coverage-results>h3').first.evaluate('e=>e===document.activeElement')
    assert page.locator('.coverage-list').is_visible()
    page.click('#coverage-show-missing')
    assert page.input_value('#coverage-kind') == 'none'
    assert set(csv_words(page, '#coverage-export')) == {'the', 'and', 'by', 'beyond'}
    assert len(csv_words(page, '#coverage-export-all')) == 6
    page.select_option('#coverage-kind', 'all')
    page.fill('#coverage-filter', 'nonexistent')
    assert page.is_disabled('#coverage-export') and page.is_disabled('#coverage-create-set')
    page.click('#coverage-view')
    assert page.is_visible('#coverage-matrix') and not page.is_visible('.coverage-list')
    fit(page, '#coverage-workspace')
    page.fill('#coverage-filter', 'bridge')
    assert csv_words(page, '#coverage-export') == ['bridge']
    page.click('#coverage-create-set')
    page.wait_for_selector('#book-cards')
    assert 'Новых слов нет' in page.inner_text('#book-cards')
    assert cards(page) == original
    page.keyboard.press('Escape')
    page.fill('#coverage-filter', 'beyond')
    page.click('#coverage-create-set')
    assert page.input_value('#book-count') == '1'
    assert page.input_value('#book-deck') != original[0]['deck']
    page.fill('#book-deck', original[0]['deck'])
    assert page.locator('#book-submit').is_disabled()
    page.fill('#book-deck', 'Beyond')
    page.locator('#book-translation').check()
    page.locator('#book-example').uncheck()
    page.click('#book-submit')
    page.wait_for_selector('#book-cards textarea')
    assert page.locator('#book-submit').is_disabled() and cards(page) == original
    page.fill('#book-cards textarea', 'за пределами')
    page.click('#book-submit')
    page.wait_for_selector('.pd-flash-face')
    assert page.inner_text('.pd-flash-word') == 'beyond'
    assert cards(page)[:2] == original and len(cards(page)) == 3
    assert traces(page) == trace
    assert not page.evaluate('window.unsafe')
    page.reload()
    assert len(cards(page)) == 3 and traces(page) == trace
    print('PASS RU, late index completion, GLS lookup, safe text, missing entries, matrix filters, duplicates, FSRS, immediate study')


def standalone(page):
    page.click('#pd-launcher [data-pd-action=cards]')
    page.click('.pd-study-nav [data-page=sets]')
    page.click('.pd-from-book')
    upload(page, 'A raven flies over a castle. A raven watches the castle.')
    page.click('#coverage-picks')
    page.fill('#study-words input', 'raven')
    page.click('.study-create-set')
    fit(page)
    assert page.inner_text('#book-submit') == 'Create and study'
    assert page.input_value('#book-count') == '1'
    assert page.locator('#book-definition').is_disabled()
    assert page.locator('#book-translation').is_disabled()
    page.locator('#book-example').uncheck()
    assert page.locator('#book-submit').is_disabled()
    page.locator('#book-example').check()
    page.click('#book-preview')
    page.wait_for_selector('#book-cards textarea')
    fit(page)
    page.keyboard.press('Escape')
    assert cards(page) == []
    page.click('.study-create-set')
    page.click('#book-submit')
    page.wait_for_selector('.pd-flash-face')
    assert page.inner_text('.pd-flash-word') == 'raven'
    assert len(cards(page)) == 1 and cards(page)[0]['back'] == 'A raven flies over a castle.'
    assert cards(page)[0]['sourceId'] == 'slovar:manual:en'
    fit(page, '#pd-card-workspace')
    print('PASS EN, card sets entry, no dictionaries, search, cancellation, 320px layout')


def reading(page):
    page.click('#pd-launcher [data-pd-action=reader]')
    page.wait_for_selector('.workspace[data-reader=reading]')
    text = 'La conscience du temps. La conscience du monde.'
    page.fill('#reader-text', text)
    page.evaluate("document.querySelector('#reader-coverage').click()")
    page.wait_for_selector('#coverage-language:enabled')
    page.locator('#coverage-language').select_option('fr')
    page.click('#coverage-picks')
    page.fill('#study-words input', 'conscience')
    page.click('.study-create-set')
    page.click('#book-submit')
    page.wait_for_selector('.pd-flash-face')
    [card] = cards(page)
    assert card['sourceId'].startswith('slovar:reader:fr:')
    assert card['entryId'] == text.index('conscience')
    assert card['heading'] == 'conscience' and card['back'] == 'La conscience du temps.'
    page.click('.pd-card-footer button')
    page.wait_for_function("getSelection().toString()==='conscience'")
    print('PASS FR, saved document, offset and navigation back to the original quote')


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist').resolve()
    assert (root / 'index.html').is_file(), 'Build the app first'
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticFiles, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f'http://127.0.0.1:{server.server_port}/?platinum=1'
            with sync_playwright() as pw, TemporaryDirectory() as tmp:
                browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'))
                errors = []
                for scenario, width, lang in [(combined, 390, 'ru'), (standalone, 320, 'en'), (reading, 1280, 'ru')]:
                    page = browser.new_page(viewport=dict(width=width, height=800), reduced_motion='reduce')
                    page.on('pageerror', lambda e: errors.append(str(e)))
                    page.on('request', lambda r: errors.append(r.url) if 'example.invalid' in r.url else None)
                    if scenario == combined:
                        # Delay only the final index notification until the wizard
                        # opens. Tiny fixtures otherwise finish too quickly.
                        page.add_init_script("""
                            window.Worker = class extends Worker {
                              constructor(...args) {
                                super(...args);
                                this.addEventListener('message', e => {
                                  if (e.data?.t !== 'loaded' || !e.data.total || window.releaseIndex) return;
                                  e.stopImmediatePropagation();
                                  window.releaseIndex = () => this.dispatchEvent(new MessageEvent('message', {data:e.data}));
                                }, true);
                              }
                            };
                        """)
                    start(page, url, lang)
                    if scenario == combined:
                        dictionaries(page, Path(tmp))
                    scenario(page)
                    assert not errors, errors
                    page.close()
                browser.close()
        finally:
            server.shutdown()
