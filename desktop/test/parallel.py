"""Desktop parallel reading. Run like smoke.py with the unpacked Platinum-Start."""
import os
import signal
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from playwright.sync_api import expect, sync_playwright
from smoke import launch, ready, wait

active = '#reader-desktop-tabs [role=tab][aria-selected=true]'
source = '#reader-page'
translation = '#reader-parallel-page'


def add_translation(page, path):
    page.click('#reader-parallel')
    with page.expect_file_chooser() as picker:
        page.click('#reader-parallel-add')
    picker.value.set_files(path)
    page.wait_for_selector('#reader-parallel-page:visible:not([aria-busy])')


def scroll(page, selector, fraction):
    page.locator(selector).evaluate('(el,f)=>el.scrollTop=f*(el.scrollHeight-el.clientHeight)', fraction)


def progress(page, selector, expected):
    wait(page, f'''(()=>{{
        const el=document.querySelector("{selector}");
        return Math.abs(el.scrollTop/(el.scrollHeight-el.clientHeight)-{expected})<.005;
    }})()''', 3500)


def run(pw, profile):
    text = profile / 'отрывок été.txt'
    text.write_text('Утром я нашёл книгу на подоконнике.\n' * 170, encoding='utf-8')
    version = profile / 'The window.txt'
    version.write_text('A book lay on the windowsill that morning.\n' * 240, encoding='utf-8')
    chapters = profile / 'Windows.pdf'
    with fitz.open() as pdf:
        for i in range(3):
            pdf.new_page().insert_text((50, 90), 'Chapter %d. A book and a window.' % (i+1))
        pdf.save(chapters)
    with launch(pw, profile) as (page, _, process):
        page.click('#desktop-folder')
        ready(page)
        wait(page, '!document.querySelector("#q").disabled')
        process.send_signal(signal.SIGUSR2)
        expect(page.locator(active)).to_have_text('отрывок été')
        add_translation(page, version)
        expect(page.locator(translation)).to_have_text(version.read_text(encoding='utf-8'))
        expect(page.locator(active)).to_have_text('отрывок été')
        # Click a piece of the plain text layer rather than a synthetic button.
        point = page.locator(translation).evaluate('''el=>{
          const r=document.createRange();r.setStart(el.firstChild,2);r.setEnd(el.firstChild,6);
          const box=r.getBoundingClientRect();return [box.x+box.width/2,box.y+box.height/2];
        }''')
        page.mouse.click(*point)
        page.wait_for_selector('#out .card .body')
        page.locator('[data-pd-action=reader]:visible').first.click()
        expect(page.locator(translation)).to_be_visible()
        print('Imported translation, word lookup, return to both texts')
        scroll(page, source, .30)
        progress(page, translation, .30)
        scroll(page, translation, .41)
        page.wait_for_timeout(220)
        scroll(page, source, .45)
        progress(page, translation, .56)
        page.click('#reader-parallel-reset')
        progress(page, translation, .45)
        page.click('#reader-parallel-link')
        scroll(page, source, .62)
        progress(page, source, .62)
        progress(page, translation, .45)
        page.wait_for_timeout(380)
        print('Relative scrolling, manual correction, reset, independent positions')
    with launch(pw, profile) as (page, _, _):
        ready(page)
        page.click('#pd-launcher [data-pd-action=reader]')
        expect(page.locator(active)).to_have_text('отрывок été')
        expect(page.locator('#reader-parallel-link')).to_have_attribute('aria-pressed', 'false')
        progress(page, source, .62)
        progress(page, translation, .45)
        page.keyboard.press('Control+Tab')
        expect(page.locator(active)).to_have_text('The window')
        expect(page.locator(translation)).not_to_be_visible()
        page.keyboard.press('Control+Tab')
        expect(page.locator(translation)).to_be_visible()
        progress(page, source, .62)
        progress(page, translation, .45)
        page.click('#reader-parallel-close')
        expect(page.locator(translation)).not_to_be_visible()
        page.click('#reader-parallel')
        expect(page.locator('#reader-parallel-choices button')).to_have_count(1)
        page.click('#reader-parallel-choices button')
        expect(page.locator(translation)).to_be_visible()
        print('Pair and independent positions restored after relaunch and tab switch')
        page.click('#reader-parallel-close')
        scroll(page, source, 0)
        add_translation(page, chapters)
        expect(page.locator(translation)).to_contain_text('Chapter 1')
        scroll(page, source, .71)
        expect(page.locator(translation)).to_contain_text('Chapter 3')
        page.click('#reader-parallel-prev')
        expect(page.locator(translation)).to_contain_text('Chapter 2')
        page.click('#reader-parallel-next')
        expect(page.locator(translation)).to_contain_text('Chapter 3')
        page.select_option('#reader-parallel-section','0')
        expect(page.locator(translation)).to_contain_text('Chapter 1')
        page.click('#reader-parallel-reset')
        expect(page.locator(translation)).to_contain_text('Chapter 3')
        for width in (1280, 770, 390):
            page.set_viewport_size(dict(width=width, height=800))
            page.wait_for_timeout(150)
            left, right = [page.locator(s).bounding_box() for s in (source, translation)]
            assert left['height'] > 90 and right['height'] > 90
            if width > 850:
                assert right['x'] >= left['x'] + left['width'] - 1
            else:
                assert right['y'] >= left['y'] + left['height'] - 1
            assert page.locator('#reader-parallel-tools').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            if os.environ.get('PLATINUM_SCREENSHOTS'):
                page.screenshot(path='/tmp/platinum-parallel-%s.png' % width)
        page.set_viewport_size(dict(width=1280, height=800))
        page.click('#reader-parallel-close')
        page.keyboard.press('Control+Shift+Tab')
        expect(page.locator(active)).to_have_text('Windows')
        page.wait_for_selector('#reader-pdf-original canvas')
        page.click('#reader-parallel')
        page.locator('#reader-parallel-choices button').filter(has_text='The window').click()
        progress(page, translation, 0)
        page.locator('.reader-book-nav > button').last.click()
        expect(page.locator('.reader-book-nav > span')).to_have_text('2 / 3')
        progress(page, translation, 1/3)
        print('Text and original PDF modes, manual section navigation and responsive panes')
        page.set_viewport_size(dict(width=390, height=800))
        page.locator('[role=tab]').filter(has_text='отрывок').first.click()
        page.click('#reader-parallel')
        page.locator('#reader-parallel-choices button').filter(has_text='The window').click()
        expect(page.locator(translation)).to_be_visible()
        broken = profile / 'broken.txt'
        broken.write_bytes(b'%PDF-do-not-open-as-text')
        page.click('#reader-parallel')
        page.set_input_files('#reader-parallel-dialog input[type=file]', broken)
        expect(page.locator('#reader-error')).to_be_visible()
        with broken.open('wb') as out:
            out.truncate(100 * 1024 * 1024 + 1)
        page.click('#reader-parallel')
        # Playwright's CDP transport limits file transfers to 50 MB. Point
        # the file input directly to this sparse, local, oversized fixture.
        cdp = page.context.new_cdp_session(page)
        root = cdp.send('DOM.getDocument')['root']['nodeId']
        picker = cdp.send('DOM.querySelector', dict(nodeId=root, selector='#reader-parallel-dialog input[type=file]'))
        cdp.send('DOM.setFileInputFiles', dict(nodeId=picker['nodeId'], files=[str(broken)]))
        cdp.detach()
        expect(page.locator('#reader-error')).to_contain_text('100 МиБ')
        expect(page.locator(active)).to_have_text('отрывок été')
        expect(page.locator(translation)).to_have_text(version.read_text(encoding='utf-8'))
        page.click('#reader-edit')
        expect(page.locator(translation)).not_to_be_visible()
        expect(page.locator('#reader-parallel')).not_to_be_visible()
        page.fill('#reader-text', 'Отредактированный отрывок')
        page.click('#reader-edit')
        expect(page.locator(source)).to_have_text('Отредактированный отрывок')
        expect(page.locator(translation)).to_have_text(version.read_text(encoding='utf-8'))
        page.keyboard.press('Control+Tab')
        expect(page.locator(active)).to_have_text('The window')
        page.click('#reader-edit')
        page.fill('#reader-text', 'An edited book')
        page.click('#reader-edit')
        page.keyboard.press('Control+Shift+Tab')
        expect(page.locator(translation)).to_have_text('An edited book')
        page.keyboard.press('Control+Tab')
        page.click('#reader-settings-toggle')
        page.evaluate('''() => {
            const confirm=window.confirm;
            window.confirm=message=>{window.confirm=confirm;return message.includes('The window')};
        }''')
        page.click('#reader-delete')
        page.keyboard.press('Escape')
        expect(page.locator(active)).to_have_text('отрывок été')
        expect(page.locator(translation)).not_to_be_visible()
        expect(page.locator(source)).to_have_text('Отредактированный отрывок')
        assert not page.evaluate('''() => Object.keys(localStorage)
           .some(key=>key.startsWith('reader-parallel-v1:'))''')
        # A stale pairing with an unavailable translation must not hide a book.
        page.evaluate('''() => {
          const key='reader-parallel-v1:'+JSON.parse(localStorage['reader-library-v1']).active;
          localStorage[key]=JSON.stringify({target:'missing',linked:true,position:0,shift:0});
        }''')
        page.keyboard.press('Control+Tab')
        expect(page.locator(active)).to_have_text('Windows')
        page.keyboard.press('Control+Tab')
        expect(page.locator(active)).to_have_text('отрывок été')
        expect(page.locator(translation)).not_to_be_visible()
        expect(page.locator(source)).to_have_text('Отредактированный отрывок')
        print('Narrow view preserved the pair after a failed import, refreshed edited TXT, handled deletion and stale pairing')



if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw, Path(name))
