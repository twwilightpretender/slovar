"""Run in a disposable Xvfb display only, on Linux.

xvfb-run -a python3 -u desktop/test/quick.py /path/to/Platinum-Start
"""
import ctypes
import os
from pathlib import Path
import signal
import tempfile
import time
from unicodedata import normalize

from playwright.sync_api import Error, sync_playwright, expect
from smoke import launch, ready, cmd

cmd[1] = str(Path(__file__).with_name('quick-boot.cjs'))


def hotkey():
    # CDP input only reaches the renderer. Exercise the real Electron global
    # shortcut by dispatching one chord to the isolated Xvfb display.
    x11 = ctypes.CDLL('libX11.so.6')
    xtest = ctypes.CDLL('libXtst.so.6')
    x11.XOpenDisplay.restype = ctypes.c_void_p
    display = ctypes.c_void_p(x11.XOpenDisplay(None))
    assert display
    keys = [x11.XKeysymToKeycode(display, key) for key in [0xFFE3, 0xFFE9, ord('k')]]
    for key in keys:
        assert xtest.XTestFakeKeyEvent(display, key, True, 0)
    for key in reversed(keys):
        assert xtest.XTestFakeKeyEvent(display, key, False, 0)
    x11.XFlush(display)
    x11.XCloseDisplay(display)


def popup(page):
    for _ in range(60):
        for context in page.context.browser.contexts:
            for candidate in context.pages:
                if candidate.url.endswith('quick.html'):
                    candidate.set_default_timeout(5000)
                    candidate.wait_for_selector('#word')
                    return candidate
        page.wait_for_timeout(100)
    raise AssertionError('No mini window')


def translated(mini):
    mini.wait_for_selector('article')
    body = normalize('NFD', mini.locator('main').inner_text()).replace('\u0301','')
    assert 'книга' in body and 'a written work' in body, body[:260]
    assert not mini.evaluate('!!window.platinumDesktop || !!window.platinumQuick || typeof require !== "undefined"')


def close(mini):
    with mini.expect_event('close',timeout=2000):
        try:
            mini.keyboard.press('Escape')
        except Error:
            # The keydown can close the native window before CDP sends keyup.
            if not mini.is_closed():
                raise


def exercise(pw,profile):
    with launch(pw,profile) as (page,_,process):
        assert not page.evaluate('window.platinumQuick.state().then(s=>s.hotkey||s.doubleCopy)')
        page.click('#desktop-folder')
        ready(page)
        page.fill('#q','unchanged')
        page.evaluate("document.querySelector('#settingsbtn').click()")
        page.click('#quick-open')
        mini=popup(page)
        expect(mini.locator('#pin')).to_have_attribute('aria-pressed','true')
        mini.click('#pin')
        expect(mini.locator('#pin')).to_have_attribute('aria-pressed','false')
        mini.fill('#word','book')
        mini.press('#word','Enter')
        translated(mini)
        if os.environ.get('PLATINUM_SCREENSHOTS'):
            mini.screenshot(path='/tmp/platinum-mini.png')
        mini.fill('#word','123-456')
        mini.press('#word','Enter')
        expect(mini.locator('main')).to_contain_text('Проверьте запрос')
        close(mini)
        print('Manual lookup, pin, validation, Escape, separate renderer, two dictionary answers')
        page.bring_to_front()
        page.click('#quick-double-copy')
        expect(page.locator('#quick-double-copy')).to_have_attribute('aria-pressed','true')
        process.send_signal(signal.SIGWINCH)
        page.wait_for_timeout(300)
        assert not any(p.url.endswith('quick.html') for c in page.context.browser.contexts for p in c.pages)
        process.send_signal(signal.SIGWINCH)
        mini=popup(page)
        translated(mini)
        close(mini)
        page.bring_to_front()
        page.click('#quick-double-copy')
        expect(page.locator('#quick-double-copy')).to_have_attribute('aria-pressed','false')
        print('Double copy reads from X11 clipboard, only change counter simulated')
        page.click('#quick-hotkey')
        expect(page.locator('#quick-hotkey')).to_have_attribute('aria-pressed','true')
        page.click('#setclose')
        assert page.input_value('#q')=='unchanged'
        assert not page.evaluate("Object.entries(localStorage).some(([k,v])=>k.includes('recent')&&v.includes('book'))")
        page.fill('#q','book')
        page.click('#q',click_count=2)
        page.wait_for_timeout(200)
        hotkey()
        mini=popup(page)
        translated(mini)
        page.evaluate('window.close()')
        deadline=time.monotonic()+4
        while not (profile/'safe-close').exists() and time.monotonic()<deadline:
            time.sleep(.05)
        assert (profile/'safe-close').read_text()=='OK'
        print('Selection via registered global shortcut, menu after main window closed')
    with launch(pw,profile) as (page,_,process):
        assert not page.evaluate('window.platinumQuick.state().then(s=>s.hotkey||s.doubleCopy)')
        print('Clipboard and hotkey off on restart')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as name, sync_playwright() as pw:
        exercise(pw,Path(name))
