"""Run with python tools/room-check.py [dist] and Python Playwright installed.

Only an ephemeral browser profile on a loopback origin receives test data.
SLOVAR_BROWSER can point to an existing Chromium executable.
"""
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page):
    page.wait_for_selector('#pd-launcher[open] .pd-desk')
    page.evaluate('document.fonts.ready')

    def visible_pieces(dialog):
        return page.locator(f'#{dialog} .pd-desk [data-piece]:visible').evaluate_all(
            'groups => groups.map(g => g.dataset.piece).sort()')

    def check_layout(dialog):
        for width, height in [(320, 640), (375, 667), (390, 844), (412, 915), (667, 375), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            box = page.locator(f'#{dialog}')
            assert box.evaluate('d => d.scrollWidth <= d.clientWidth + 1')
            assert box.locator('.pd-desk').bounding_box()['height'] >= 90
            if dialog == 'pd-launcher':
                assert box.evaluate('d => d.scrollHeight <= d.clientHeight + 1')

    def check_coffee():
        launcher = page.locator('#pd-launcher[open]')
        coffee = launcher.locator('.pd-launch-main .ps-link')
        assert launcher.locator('.ps-link').count() == 1
        assert coffee.inner_text() == 'Автору на кофе'
        assert coffee.evaluate('b => b.getBoundingClientRect().bottom <= innerHeight')
        coffee.press('Enter')
        support = page.locator('#pd-support[open]')
        assert support.locator('.ps-note').inner_text() == 'Если словарь тебе нравится, то буду рад твоей поддержке!'
        support.locator('img').evaluate('img => img.decode()')
        assert support.locator('a').get_attribute('href') == support.locator('textarea').input_value()
        assert 'Сбер' in support.locator('.ps-help summary').inner_text()
        with page.expect_download() as downloading:
            support.locator('.ps-save').press('Enter')
        saved = downloading.value
        assert saved.suggested_filename == 'Platinum-SBP.png'
        assert saved.path().read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
        saved.delete()
        page.keyboard.press('Escape')
        page.wait_for_selector('#pd-support', state='detached')
        assert coffee.evaluate('b => document.activeElement === b')

    check_layout('pd-launcher')
    check_coffee()
    assert visible_pieces('pd-launcher') == []
    page.click('#pd-launcher .pd-choice button')
    check_layout('pd-launcher')
    check_coffee()
    page.click('#pd-launcher .pd-progress-button')
    check_layout('pd-collection')
    assert visible_pieces('pd-collection') == []
    assert page.locator('.pd-room-reward [data-piece]').get_attribute('data-piece') == 'quill'
    page.locator('.pd-volume').first.press('ArrowRight')
    assert page.locator('.pd-room-reward [data-piece]').get_attribute('data-piece') == 'tea'
    page.keyboard.press('Escape')

    page.set_viewport_size(dict(width=1366, height=768))
    page.click('#pd-launcher [data-pd-action=cards]')
    page.click('[data-starter="01"]')
    for _ in range(5):
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
    page.click('.pd-finished .pd-progress-button')
    assert visible_pieces('pd-collection') == ['quill', 'tea']
    assert page.locator('#pd-collection .pd-volume.earned').count() == 2
    page.click('#pd-collection header button')
    page.click('.pd-card-top button:first-child')
    page.click('#brand-home')
    page.wait_for_selector('#pd-launcher .pd-desk [data-piece=tea]')
    assert visible_pieces('pd-launcher') == ['quill', 'tea']
    page.wait_for_selector('#pd-launcher .pd-desk[data-act=welcome] .pd-cat-hearts')

    page.click('#pd-launcher .pd-preview-label .pd-back')
    animations = 'd => d.getAnimations({subtree:true}).length'
    assert page.locator('#pd-launcher .pd-desk').evaluate(animations) == 0
    page.click('#pd-launcher .pd-preview-label .pd-back')
    page.emulate_media(reduced_motion='reduce')
    page.click('#pd-launcher .pd-progress-button')
    assert page.locator('#pd-collection .pd-desk').evaluate(animations) == 0
    # Another tab drops its progress. Both open views must recompute rewards.
    other = page.context.new_page()
    other.goto(page.url, wait_until='domcontentloaded')
    other.evaluate('localStorage.clear()')
    for dialog in ['pd-collection', 'pd-launcher']:
        page.wait_for_selector(f'#{dialog} .pd-desk [data-piece=quill]', state='hidden')
        assert visible_pieces(dialog) == []
    print('PASS portrait and landscape layouts at six sizes, keyboard preview, first lesson, launcher, motion, cross-tab reset')


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist').resolve()
    assert (root / 'index.html').is_file(), 'Build the app first'
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticFiles, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'), chromium_sandbox=True)
                test_page = browser.new_context(reduced_motion='no-preference').new_page()
                test_page.set_default_timeout(10000)
                test_page.goto(f'http://127.0.0.1:{server.server_port}/?platinum=1', wait_until='domcontentloaded')
                check(test_page)
                browser.close()
        finally:
            server.shutdown()
