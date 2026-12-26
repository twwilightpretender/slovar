"""Linux Electron smoke check with an isolated userData directory and local book fixtures."""
import contextlib
import signal
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

desktop = Path(__file__).resolve().parents[1]
electron = desktop / 'node_modules/electron/dist/electron'
cmd = [str(electron), str(desktop/'test/boot.cjs')]
pdf = runpy.run_path(str(desktop.parent/'tools/reader-pdf-annotations-check.py'))
folder = Path(sys.argv[1]).resolve()
assert folder.is_dir()


def wait(page,expression,timeout=10000):
    deadline = time.monotonic()+timeout/1000
    while time.monotonic()<deadline:
        if page.evaluate('!!('+expression+')'):
            return
        page.wait_for_timeout(100)
    raise AssertionError(expression)


@contextlib.contextmanager
def launch(pw, profile, *paths):
    port = profile/'DevToolsActivePort'
    port.unlink(missing_ok=True)
    env = dict(os.environ, PLATINUM_TEST_PROFILE=str(profile), PLATINUM_TEST_FOLDER=str(folder))
    log = profile/'test.log'
    start = time.monotonic()
    with log.open('w') as stream:
        process = subprocess.Popen([*cmd, *paths], env=env, stdout=stream, stderr=stream)
        page = None
        try:
            while process.poll() is None and time.monotonic()-start < 15:
                if port.exists() and len(port.read_text().splitlines()) >= 2:
                    break
                time.sleep(.05)
            browser = pw.chromium.connect_over_cdp('http://127.0.0.1:'+port.read_text().splitlines()[0])
            context = browser.contexts[0]
            page = context.pages[0] if context.pages else context.wait_for_event('page',timeout=8000)
            page.set_default_timeout(10000)
            page.on('pageerror', lambda e: print('Page error', str(e)[:160]))
            page.on('dialog', lambda d: (print('dialog', d.message),d.dismiss()))
            wait(page,'window.__dbg && document.querySelector("#desktop-welcome")')
            print('Desktop ready, %.2fs'%(time.monotonic()-start))
            assert page.evaluate('typeof require==="undefined" && typeof process==="undefined" && isSecureContext')
            assert page.evaluate('(async()=>!(await navigator.serviceWorker.getRegistrations()).length)()')
            yield page, env, process
            assert not (profile/'external.log').exists()
        except BaseException:
            if page and not page.is_closed():
                print(page.url, page.evaluate('document.body.innerText.slice(0,320)'))
                print(page.evaluate('window.__dbg?.state.status.slice(0,9)'))
                page.screenshot(path='/tmp/platinum-failure.png',timeout=2000)
            print('\n'.join(s[:350] for s in log.read_text().splitlines() if 'dbus/' not in s)[-1800:])
            raise
        finally:
            process.terminate()
            process.wait(10)


def ready(page):
    wait(page,'window.__dbg.state.status.filter(s=>s.s==="ready").length===8',timeout=120000)
    print('All eight dictionaries ready, cached',page.evaluate('__dbg.state.status.filter(s=>s.fromCache).length'))


def run(pw,profile):
    text = profile/'отрывок été.txt'
    text.write_text('The sparrow opened a book. Привет!',encoding='utf-8')
    source = profile/'Книга été.pdf'
    pdf['fixture'](source)
    original = source.read_bytes()
    with launch(pw,profile) as (page,env,process):
        page.wait_for_selector('#desktop-welcome[open]')
        if os.environ.get('PLATINUM_SCREENSHOTS'):
            page.evaluate('document.fonts.ready')
            page.screenshot(path='/tmp/platinum-desktop.png')
        start=time.monotonic()
        page.click('#desktop-folder')
        ready(page)
        print('Folder indexing and setup, %.2fs'%(time.monotonic()-start))
        page.fill('#q','book')
        start=time.monotonic()
        page.press('#q','Enter')
        page.wait_for_selector('#out .card .body')
        wait(page,'[...document.querySelectorAll("#out .card .body")].some(n=>n.shadowRoot?.textContent.normalize("NFD").replaceAll("́","").includes("книг"))')
        print('book → кни́га, %.0fms'%(1000*(time.monotonic()-start)))
        process.send_signal(signal.SIGUSR2)
        wait(page,'localStorage.getItem("reader-library-v1")?.includes("отрывок")')
        print('TXT from native menu')
        print('Aggregate Electron working sets before opening TXT: %.0f MiB (includes shared memory)'%
              (int((profile/'working-set-kib').read_text())/1024))
        subprocess.run([*cmd,str(source)],env=env,timeout=10,check=True,stderr=subprocess.DEVNULL)
        page.wait_for_selector('.reader-pdf-pin[data-kind=Text]')
        print('PDF opened in same instance')
        pdf['annotate'](page,'pensée')
        page.click('.reader-pdf-pin[data-kind=Underline]')
        draft = page.locator('.reader-pdf-comment textarea')
        draft.fill('Русский комментарий')
        previous_width = page.locator('#reader-pdf-original').evaluate('e=>e.clientWidth')
        page.set_viewport_size({'width': 1060, 'height': 720})
        wait(page, f'document.querySelector("#reader-pdf-original").clientWidth!={previous_width}')
        # Allow the debounced ResizeObserver to run before submitting.
        page.wait_for_timeout(350)
        assert draft.is_visible() and draft.input_value() == 'Русский комментарий'
        page.locator('.reader-pdf-comment button').last.click()
        page.wait_for_selector('.reader-pdf-pin[data-kind=Underline][title="Русский комментарий"]')
        print('PDF draft survived resizing the window')
        page.click('#reader-pdf-save')
        for _ in range(120):
            if list(profile.glob('*-annotated.pdf')) and page.is_enabled('#reader-pdf-save'):
                break
            page.wait_for_timeout(100)
        page.wait_for_selector('#reader-pdf-save:enabled')
        [copy] = list(profile.glob('*-annotated.pdf'))
        assert source.read_bytes()==original and copy.read_bytes()!=original
        with pdf['fitz'].open(copy) as doc:
            assert doc[1].rotation==90
            assert ('Underline','Русский комментарий') in [(a.type[1],a.info['content']) for a in doc[0].annots()]
        print('PDF saved, original unchanged, comment verified independently')
        if os.environ.get('PLATINUM_SCREENSHOTS'):
            page.screenshot(path='/tmp/platinum-pdf.png')
    with launch(pw,profile) as (page,env,process):
        ready(page)
        assert page.evaluate('localStorage.getItem("reader-library-v1").includes("отрывок")')
        page.click('#pd-launcher [data-pd-action=reader]')
        mark = page.locator('.reader-pdf-marks path[data-mark=Underline]')
        page.wait_for_selector('.reader-pdf-pin[data-kind=Underline]')
        assert mark.evaluate('el=>el.getTotalLength()>1 && parseFloat(getComputedStyle(el).strokeWidth)>0')
        assert page.locator('.reader-pdf-pin[data-kind=Underline]').get_attribute('title')=='Русский комментарий'
        print('Library, folder, and annotations after restart')
        start=time.monotonic()
        page.locator('.reader-book-nav > button').last.click()
        page.locator('[data-pdf-item]').filter(has_text='tournée').first.wait_for()
        print('Rotated PDF page, %.0fms'%(1000*(time.monotonic()-start)))
        page.locator('.reader-book-nav > button').first.click()
        page.wait_for_selector('.reader-pdf-pin[data-kind=Underline]')
        cdp=page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
        page.click('#reader-settings-toggle')
        page.click('#reader-archive-export')
        for _ in range(100):
            if list(profile.glob('*.slovar-archive')): break
            page.wait_for_timeout(100)
        [archive]=list(profile.glob('*.slovar-archive'))
        assert archive.read_bytes().startswith(b'SLVRAR01')
        print('Personal archive exported to disk')

    new=profile/'second-profile'
    new.mkdir()
    with launch(pw,new) as (page,env,process):
        page.click('#desktop-transfer')
        with page.expect_file_chooser() as picker:
            page.click('#desktop-reader-archive')
        picker.value.set_files(archive)
        page.click('#reader-archive-restore')
        page.wait_for_event('load')
        if page.locator('#desktop-welcome[open]').count():
            page.click('#desktop-skip')
        page.click('#pd-launcher [data-pd-action=reader]')
        page.wait_for_selector('.reader-pdf-pin[data-kind=Underline]')
        assert page.locator('.reader-pdf-pin[data-kind=Underline]').get_attribute('title')=='Русский комментарий'
        print('PDF and comment restored to empty profile')
        page.evaluate('''() => {
            const dt=new DataTransfer();
            dt.items.add(new File(['A small story.'],'История.txt'));
            window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
        }''')
        wait(page,'Object.entries(localStorage).some(([k,v])=>k.endsWith("reader-library-v1")&&v.includes("История"))')
        print('Drag and drop accepted')
    epub=profile/'histoire.epub'
    epub.write_bytes(subprocess.check_output(['node','--input-type=module','-e',
        "import {fixture} from './tools/reader-epub-check.js';process.stdout.write(fixture())"],cwd=desktop.parent))
    with launch(pw,new,epub) as (page,env,process):
        wait(page,'Object.entries(localStorage).some(([k,v])=>k.endsWith("reader-library-v1")&&v.includes("Essai fictif"))')
        assert not page.locator('#pd-launcher[open],#desktop-welcome[open]').count()
        print('EPUB passed as startup argument opened')
        page.click('#reader-book-tools')
        page.click('.reader-book-tabs button:nth-child(2)')
        search=page.locator('#reader-book-dialog input[type=search]')
        result=page.locator('#reader-book-dialog .reader-book-result')
        search.fill('pensée')
        search.press('Enter')
        result.first.click()
        page.click('#reader-book-tools')
        page.click('.reader-book-tabs button:nth-child(2)')
        result.first.wait_for()
        assert search.input_value()=='pensée'
        search.press('Escape')
        assert search.is_visible() and not search.input_value() and not result.count()
        print('EPUB search restored and stale hits removed')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw,Path(name))
