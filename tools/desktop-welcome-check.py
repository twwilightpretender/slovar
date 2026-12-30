"""Run with python3 tools/desktop-welcome-check.py [desktop/dist].

Renderer smoke test using Playwright, a loopback origin, a stub for native
commands and entirely synthetic transfer files. Set SLOVAR_BROWSER for a
system Chromium executable. Native file dialogs are tested separately.
"""
import json
import os
import struct
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def profile(page, url, lang):
    page.set_default_timeout(10000)
    page.add_init_script("""
        window.platinumDesktop = {
            openFolder: async () => { window.folderClicked=true; return null; },
            openBook: async () => null, nextBook: async () => null,
            resumeFolder: async () => null, forgetFolder: async () => false,
            listen: async callback => { window.command=callback; return 0; }
        };
        localStorage.setItem('pd-public-analytics-basic-v3','no');
        localStorage.setItem('pd-lang','""" + lang + "');")
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_selector('#desktop-welcome[open]')
    page.evaluate('document.fonts.ready')


def check_fit(page):
    assert page.locator('#desktop-welcome').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    assert page.locator('#desktop-transfer').bounding_box()['y'] + page.locator('#desktop-transfer').bounding_box()['height'] <= page.viewport_size['height']


def sample(page):
    check_fit(page)
    page.click('#desktop-example')
    page.click('[data-word=sparrow]')
    assert page.inner_text('.dw-gloss') == 'воробей'
    assert page.inner_text('.dw-detail blockquote p[lang=en]') == 'A sparrow landed on the snowy sill.'
    page.click('#desktop-make-card')
    field = page.locator('#desktop-welcome input')
    field.fill('  ')
    assert page.is_disabled('#desktop-study')
    field.fill('воробей')
    page.click('#desktop-study')
    page.wait_for_selector('.pd-flash-face')
    assert page.inner_text('.pd-flash-word') == 'sparrow'
    page.click('.pd-flash-face')
    assert page.inner_text('.pd-flash-answer') == 'воробей'
    page.click('[data-rating=good]')
    cards = page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))")
    [card] = cards
    assert card['front'] == 'sparrow' and card['reviews'] == 1
    assert card['back'] == 'воробей\n\nA sparrow landed on the snowy sill.'
    [[ident, _, reviews, memory]] = page.evaluate("JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1'))")
    assert ident == card['id'] and reviews == 1
    card['memory'] = memory
    page.reload()
    page.wait_for_selector('#pd-launcher[open] [data-pd-action=settings]')
    assert not page.locator('#desktop-welcome').is_visible()
    page.click('#pd-launcher [data-pd-action=settings]')
    page.click('#settings [data-group=help]')
    page.click('#desktop-welcome-open')
    page.click('#desktop-example')
    page.click('[data-word=sparrow]')
    assert not page.locator('#desktop-make-card').count()
    page.keyboard.press('Escape')
    page.click('#desktop-folder')
    page.wait_for_function('window.folderClicked')
    assert page.is_visible('#desktop-welcome[open]')
    print('PASS sample, editable answer, first round, persistent FSRS, restart, settings, folder cancellation')
    return json.dumps(dict(format='platinum-study', version=1, cards=cards)).encode()


def archive():
    manifest = dict(format='slovar-research', version=1, created='2026-01-01T00:00:00Z',
                    library={'active': 'legacy', 'documents': [{'id': 'legacy', 'title': 'A restored story'}]},
                    storage=[['reader-text-v1', 'A bird in winter.'], ['reader-known-v1:en', '["bird"]']],
                    sections=[], notes=[], pdfs=[])
    raw = json.dumps(manifest).encode()
    return b'SLVRAR01' + struct.pack('<I', len(raw)) + raw


def transfer(page, data):
    check_fit(page)
    assert 'Import from the website' in page.inner_text('#desktop-transfer')
    page.click('#desktop-transfer')
    panel = page.locator('#desktop-study-transfer')
    backup = dict(name='study.json', mimeType='application/json', buffer=data)
    panel.locator('input').set_input_files(backup)
    panel.get_by_role('button', name='Add missing cards').click()
    assert page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))[0].reviews") == 1
    previous = page.evaluate("localStorage.getItem('study-memory-v1:flashcards-v1')")
    assert previous
    panel.locator('input').set_input_files(backup)
    page.wait_for_function("document.querySelector('#desktop-study-transfer [role=status]').textContent.includes('Already here · 1')")
    assert not panel.get_by_role('button', name='Add missing cards').is_visible()
    assert page.evaluate("localStorage.getItem('study-memory-v1:flashcards-v1')") == previous
    for raw in [b'broken', archive()]:
        with page.expect_file_chooser() as picker:
            page.click('#desktop-reader-archive')
        picker.value.set_files(dict(name='reader.slovar-archive', mimeType='application/octet-stream', buffer=raw))
        page.wait_for_selector('#reader-archive-dialog[open]')
        if raw == b'broken':
            page.wait_for_function("document.querySelector('#reader-archive-status').textContent.includes('reject')")
            assert page.is_disabled('#reader-archive-restore')
            page.click('#reader-archive-cancel')
            assert page.is_visible('#desktop-welcome')
        else:
            page.wait_for_selector('#reader-archive-restore:enabled')
            with page.expect_navigation():
                page.click('#reader-archive-restore')
    page.wait_for_selector('#pd-launcher[open] [data-pd-action=reader]')
    assert not page.locator('#desktop-welcome').is_visible()
    assert page.evaluate("localStorage.getItem('study-memory-v1:flashcards-v1')") == previous
    page.click('#pd-launcher [data-pd-action=reader]')
    page.wait_for_function("document.querySelector('#reader-text').value==='A bird in winter.'")
    print('PASS JSON import, idempotent retry, bad archive, reader transfer and reload')


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv) > 1 else 'desktop/dist').resolve()
    assert (root / 'index.html').is_file(), 'Build the desktop renderer first'
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticFiles, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            origin = f'http://127.0.0.1:{server.server_port}/'
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'))
                errors = []
                for width, height, lang in [(1280, 860, 'ru'), (760, 560, 'en')]:
                    page = browser.new_page(viewport=dict(width=width, height=height), reduced_motion='reduce')
                    page.on('pageerror', lambda e: errors.append(str(e)))
                    page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') and not r.url.startswith(origin) else None)
                    profile(page, origin, lang)
                    if lang == 'ru':
                        data = sample(page)
                    else:
                        transfer(page, data)
                    page.close()
                    assert not errors, errors
                browser.close()
        finally:
            server.shutdown()
