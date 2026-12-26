"""Encrypted copies, bilingual catalogue and reading position on a real profile."""
import json, tempfile, os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from smoke import launch,desktop,wait

def run(pw, root):
    book=next(e for e in json.loads((desktop.parent/'src/editions/catalogue.json').read_text()) if e['id']=='en-11-c')
    with launch(pw,root) as (page,_,_):
        page.click('#desktop-editions')
        page.select_option('#edition-level',book['level'])
        page.select_option('#edition-theme',book['theme'])
        page.click('.pt-edition[data-id=en-11-c]')
        page.click('#edition-pair')
        source=page.locator('#reader-page')
        translation=page.locator('#reader-parallel-page')
        expect(source).to_contain_text(book['text'][:16])
        expect(translation).to_contain_text(book['translation'][:18])
        if folder:=os.getenv('PLATINUM_SHOTS'):
            page.screenshot(path=str(Path(folder)/'pair.png'))
        before=page.evaluate("localStorage.getItem('reader-library-v1')")
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-11-c'}}))")
        page.click('#edition-pair')
        page.wait_for_selector('#pd-editions',state='hidden')
        assert page.evaluate("localStorage.getItem('reader-library-v1')")==before
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-11-c'}}))")
        page.click('#edition-start')
        page.wait_for_selector('.pd-flash-face')
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        cards=page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))")
        assert sum(c['reviews'] for c in cards)==1
        page.evaluate('document.getElementById("desktop-locked").click()')
        pwrd='Sample test only 9753'
        cdp=page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
        backups={}
        def save(suffix,button='#lock-submit'):
            previous=set(root.glob('Platinum-*'+suffix))
            page.click(button)
            for _ in range(120):
                files=set(root.glob('Platinum-*'+suffix))-previous
                if len(files)==1:
                    file=files.pop()
                    if file.stat().st_size>0 and not list(root.glob('*.crdownload')):
                        return file
                page.wait_for_timeout(100)
            raise AssertionError('No saved file '+suffix)
        for kind,suffix in [('study','.json'),('reader','.slovar-archive')]:
            page.select_option('#lock-mode',kind)
            page.fill('#lock-password',pwrd)
            page.fill('#lock-repeat',pwrd)
            locked=save('.pdbak')
            assert locked.read_bytes().startswith(b'PLATBAK1')
            page.select_option('#lock-mode','open')
            page.set_input_files('#lock-file',str(locked))
            page.fill('#lock-password','Other password')
            page.click('#lock-submit')
            expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Не удалось')
            page.set_input_files('#lock-file',str(locked))
            page.fill('#lock-password',pwrd)
            backups[kind]=locked
            page.click('#lock-submit')
            expect(page.locator('#lock-download')).to_be_visible()
            expect(page.locator('#profile-add-cards')).to_be_hidden()
            expect(page.locator('#profile-restore-reader')).to_be_hidden()
            assert not list(root.glob('Platinum-*'+suffix))
            recovered=save(suffix,'#lock-download')
            if kind=='reader':
                assert recovered.read_bytes().startswith(b'SLVRAR01')
                assert book['translation'][:18].encode('utf-8') in recovered.read_bytes()
            else:
                result=json.loads(recovered.read_text())['cards']
                assert len(result)==10 and sum(c['reviews'] for c in result)==1 and any(c.get('memory') for c in result)
        assert page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))")==cards
        print('PASS translated edition, duplicate prevention, encrypted FSRS and reader round trips')
    fresh=root/'fresh'
    fresh.mkdir()
    with launch(pw,fresh) as (page,_,_):
        page.click('#desktop-skip')
        page.evaluate('document.getElementById("desktop-locked").click()')
        page.select_option('#lock-mode','open')
        page.evaluate("localStorage.setItem('pd-new-limit','40')")
        def inspect(kind):
            page.set_input_files('#lock-file',str(backups[kind]))
            page.fill('#lock-password',pwrd)
            page.click('#lock-submit')
            expect(page.locator('#lock-download')).to_be_visible()
            expect(page.locator('#profile-restore')).to_be_hidden()
        inspect('study')
        assert not page.evaluate("localStorage['flashcards-v1']")
        page.click('#profile-add-cards')
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==cards
        trace=page.evaluate("localStorage['study-memory-v1:flashcards-v1']")
        assert trace
        inspect('reader')
        expect(page.locator('#profile-add-cards')).to_be_hidden()
        assert not page.evaluate("localStorage['reader-archive-active-v1']")
        with page.expect_navigation():
            page.click('#profile-restore-reader')
        wait(page,'window.__dbg && document.querySelector("#desktop-welcome")')
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==cards
        assert page.evaluate("localStorage['study-memory-v1:flashcards-v1']")==trace
        assert page.evaluate("localStorage['pd-new-limit']")== '40'
        assert not list(fresh.glob('Platinum-*.json')) and not list(fresh.glob('*.slovar-archive'))
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-parallel-page')).to_contain_text(book['translation'][:18])
        print('PASS separate protected transfers without plaintext, FSRS, settings and parallel reading')
    with launch(pw,root) as (page,_,_):
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-parallel-page')).to_contain_text(book['translation'][:18])
        print('PASS parallel translation restored after restart')
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        run(pw,Path(work))
