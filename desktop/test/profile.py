"""One protected profile, restored to a fresh Electron session without a plaintext export."""
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright,expect
from smoke import launch,wait

password='Sample test only 9753'

def open_copies(page):
    page.evaluate('document.getElementById("desktop-locked").click()')
    expect(page.locator('#pd-locked')).to_be_visible()

def inspect(page,file,pwd=password):
    page.select_option('#lock-mode','open')
    page.set_input_files('#lock-file',str(file))
    page.fill('#lock-password',pwd)
    page.click('#lock-submit')

def run(pw,home):
    first=home/'original'
    second=home/'fresh'
    first.mkdir()
    second.mkdir()
    with launch(pw,first) as (page,_,_):
        page.click('#desktop-editions')
        page.click('.pt-edition[data-id=en-11]')
        page.click('#edition-pair')
        source=page.locator('#reader-page').inner_text()[:40]
        assert source.strip()
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-11'}}))")
        page.click('#edition-start')
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        page.evaluate("""() => {
          localStorage.setItem('pd-new-limit','unlimited');
          localStorage.setItem('pd-cat-name','Василий');
          localStorage.setItem('gkey','do-not-export');
          localStorage.setItem('beta-options','do-not-export');
        }""")
        expected=page.evaluate("JSON.parse(localStorage['flashcards-v1'])")
        assert len(expected)==10 and sum(c['reviews'] for c in expected)==1
        open_copies(page)
        expect(page.locator('#lock-mode')).to_have_value('profile')
        page.fill('#lock-password',password)
        page.fill('#lock-repeat',password)
        cdp=page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
        page.click('#lock-submit')
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Файл готов')
        for _ in range(80):
            if list(first.glob('*.pdbak')) and not list(first.glob('*.crdownload')):
                break
            page.wait_for_timeout(100)
        (file,)=first.glob('*.pdbak')
        assert file.read_bytes().startswith(b'PLATBAK1\x02')
        inspect(page,file)
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Данные не изменены')
        expect(page.locator('#profile-restore')).to_be_hidden()
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==expected
    with launch(pw,second) as (page,_,_):
        page.click('#desktop-skip')
        open_copies(page)
        inspect(page,file,'Incorrect password')
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Не удалось')
        inspect(page,file)
        expect(page.locator('#profile-restore')).to_be_visible()
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('карточек — 10')
        assert not page.evaluate("localStorage['flashcards-v1']")
        # Fail at the last possible write after IndexedDB and FSRS have been staged.
        page.evaluate("""() => {
          const set=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){
            if(k==='reader-archive-active-v1')throw new DOMException('Full','QuotaExceededError');
            set.call(this,k,v);
          };
          window.revert=()=>{Storage.prototype.setItem=set};
        }""")
        page.click('#profile-restore')
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('не завершено')
        page.evaluate('window.revert()')
        assert not page.evaluate("""Object.keys(localStorage).some(k=>
          /^(reader-archive-|study-memory-|flashcards-|platinum-profile-pending|pd-cat-name)/.test(k))""")
        inspect(page,file)
        with page.expect_navigation():
            page.click('#profile-restore')
        wait(page,'window.__dbg && document.querySelector("#desktop-welcome")')
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==expected
        assert page.evaluate("localStorage['pd-cat-name']==='Василий'&&localStorage['pd-new-limit']==='unlimited'")
        assert page.evaluate("!localStorage.gkey&&!localStorage['beta-options']&&!localStorage['platinum-profile-pending-v1']")
        assert page.evaluate("Object.keys(localStorage).some(k=>k.startsWith('study-memory-'))")
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-page')).to_contain_text(source)
        expect(page.locator('#reader-parallel-page')).to_be_visible()
    with launch(pw,second) as (page,_,_):
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==expected
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-page')).to_contain_text(source)
        expect(page.locator('#reader-parallel-page')).to_be_visible()
    print('PASS protected full profile, wrong password, non-empty guard, rollback, retry, FSRS, reader and restart')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        run(pw,Path(work))
