"""Run with python3 tools/launcher-settings-check.py [dist].
Exercise the public production UI on loopback. No payment links are followed.
"""
import os
import sys
import threading
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check_page(browser, url, lang):
    phone = lang == 'ru'
    p = browser.new_page(viewport=dict(width=390 if phone else 1280, height=844),
                         is_mobile=phone, has_touch=phone, reduced_motion='reduce',
                         service_workers='block', locale='ru-RU' if phone else 'en-US')
    p.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url)
            and route.request.method == 'GET' else route.abort())
    p.add_init_script(f"""localStorage.setItem('pd-lang','{lang}');
        localStorage.setItem('theme','dark');
        localStorage.setItem('pd-public-analytics-basic-v3','no');""")
    p.goto(url+'?platinum=1', wait_until='domcontentloaded')
    menu = p.locator('#pd-launcher[open]')
    menu.wait_for()
    p.evaluate('document.fonts.ready')
    assert menu.locator('#pd-readers-open').is_visible()
    assert menu.locator('.ps-link').is_visible()
    assert menu.locator('.pd-choice button').count() == 2
    menu.locator('.pd-choice button').nth(int(phone)).click()
    assert menu.locator('.pd-menu #pd-readers-open').is_visible()
    assert not menu.locator('.pd-resume').count()
    for w, h in [(320,568),(390,844),(844,390),(1024,630),(1366,820)]:
        p.set_viewport_size(dict(width=w, height=h))
        assert menu.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        for action in ['.ps-link','#pd-readers-open']:
            rect = menu.locator(action).bounding_box()
            assert rect and rect['y'] + rect['height'] <= h, (action, lang, w, rect)
    p.set_viewport_size(dict(width=390 if phone else 1280, height=844))
    menu.locator('.ps-link').click()
    code = p.locator('#pd-support img')
    code.wait_for()
    assert (p.locator('#pd-support a').bounding_box()['y'] < code.bounding_box()['y']) == phone
    p.keyboard.press('Escape')
    menu.locator('[data-pd-action=settings]').click()
    dialog = p.locator('#settings')
    for section, control in [('dictionaries','#starter-guide'),('reading','#article-density'),
                             ('appearance','#theme'),('data','#diag'),('help','#helplink')]:
        dialog.locator('[data-group='+section+']').click()
        assert dialog.locator(control).is_visible(), (section, control)
        assert dialog.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    assert dialog.locator('#starter-guide').get_attribute('href') == 'help.html#starter'
    dialog.locator('#setclose').click()
    p.locator('.pd-mobile-home' if phone else 'aside [data-pd-action=home]').click()
    menu.locator('[data-pd-action=search]').click()
    p.wait_for_selector('#web-starter')
    if phone:
        assert not p.locator('.folder-drag-hint').is_visible()
    assert p.locator('#web-starter').evaluate("e=>getComputedStyle(e).color")=='rgb(16, 37, 28)'
    p.locator('#web-textbook').click()
    p.wait_for_selector('#pd-readers[open] .wr-item')
    p.evaluate("""localStorage.setItem('reader-text-v1','A saved paragraph about the moon.');
        localStorage.setItem('reader-library-v1',JSON.stringify({active:'legacy',documents:[{id:'legacy',title:'Moon'}]}));""")
    p.reload(wait_until='domcontentloaded')
    menu.locator('.pd-choice button').nth(int(phone)).click()
    resume = menu.locator('.pd-resume')
    assert 'Moon' in resume.inner_text()
    resume.click()
    p.wait_for_selector('#reader-panel:visible')
    assert not menu.count()
    assert 'saved paragraph' in p.locator('#reader-text').input_value()
    assert not p.page_errors(),p.page_errors()
    print('Launcher, support, settings, resume OK',lang)
    p.close()


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv)>1 else 'dist').resolve()
    assert (root/'index.html').is_file()
    with sync_playwright() as pw, ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root))) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.environ.get('SLOVAR_BROWSER') or None)
        try:
            for language in ('ru','en'):
                check_page(browser, f'http://127.0.0.1:{server.server_port}/', language)
        finally:
            browser.close()
            server.shutdown()
