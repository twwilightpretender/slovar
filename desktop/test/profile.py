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

def merge_cards(pw,home,file,expected,memory):
    dest=home/'existing'
    dest.mkdir()
    with launch(pw,dest) as (page,_,_):
        page.click('#desktop-skip')
        # A lesson in the built-in tutor leaves no book and no required cards.
        page.evaluate("""() => {
          localStorage.setItem('pd-tutor-v1',JSON.stringify({sessions:7}));
          localStorage.setItem('pd-cat-name','Марс');
          localStorage.setItem('pd-new-limit','20');
        }""")
        open_copies(page)
        status=page.locator('#pd-locked .pt-feedback')
        add=page.locator('#profile-add-cards')
        inspect(page,file)
        expect(status).to_contain_text('прогресс занятий')
        expect(page.locator('#profile-restore')).to_be_hidden()
        expect(add).to_be_visible()
        page.fill('#lock-password','Different password')
        expect(add).to_be_hidden()
        page.evaluate("localStorage.setItem('flashcards-v1','{')")
        inspect(page,file)
        expect(status).to_contain_text('Копия проверена. Перенос недоступен')
        expect(add).to_be_hidden()
        assert page.evaluate("localStorage['flashcards-v1']")=='{'
        local=dict(next(c for c in expected if not c['reviews']),back='Свой перевод')
        page.evaluate("c=>localStorage.setItem('flashcards-v1',JSON.stringify([c]))",local)
        inspect(page,file)
        expect(status).to_contain_text('Новых карточек — 9, уже есть — 1')
        local['back']='Последняя правка'
        page.evaluate("c=>localStorage.setItem('flashcards-v1',JSON.stringify([c]))",local)
        add.click()
        expect(status).to_contain_text('Карточки изменились')
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==[local]
        inspect(page,file)
        expect(add).to_be_visible()
        page.evaluate("""() => {
          const set=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){
            if(k==='flashcards-v1')throw new DOMException('Full','QuotaExceededError');
            set.call(this,k,v);
          };
          window.revert=()=>{Storage.prototype.setItem=set};
        }""")
        add.click()
        expect(status).to_contain_text('Не удалось добавить')
        page.evaluate('window.revert()')
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==[local]
        assert not page.evaluate("localStorage['study-memory-v1:flashcards-v1']")
        inspect(page,file)
        add.click()
        expect(status).to_contain_text('Добавлено карточек — 9')
        merged=[local]+[c for c in expected if c['id']!=local['id']]
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==merged
        assert page.evaluate("localStorage['study-memory-v1:flashcards-v1']")==memory
        assert page.evaluate("JSON.parse(localStorage['pd-tutor-v1']).sessions===7")
        assert page.evaluate("localStorage['pd-cat-name']==='Марс'&&localStorage['pd-new-limit']==='20'")
        assert not page.evaluate("localStorage['reader-archive-active-v1']")
        inspect(page,file)
        expect(status).to_contain_text('Новых карточек — 0, уже есть — 10')
        expect(add).to_be_hidden()
        assert not list(dest.glob('Platinum-*.json'))
        # A previous card transfer must not occupy the reader. A word learned
        # while the preview is open must block publication of the library.
        books=page.locator('#profile-restore-reader')
        expect(books).to_be_visible()
        page.evaluate("""localStorage.setItem('reader-known-v1:en','["saved"]')""")
        books.click()
        expect(status).to_contain_text('не завершено')
        assert page.evaluate("localStorage['reader-known-v1:en']")=='["saved"]'
        assert not page.evaluate("localStorage['reader-archive-active-v1']")
        inspect(page,file)
        expect(status).to_contain_text('Новых карточек — 0')
        expect(books).to_be_hidden()
        page.evaluate("localStorage.removeItem('reader-known-v1:en')")
        inspect(page,file)
        with page.expect_navigation():
            books.click()
        wait(page,'window.__dbg && document.querySelector("#desktop-welcome")')
        assert page.evaluate("!!localStorage['reader-archive-active-v1']")
        assert page.evaluate("JSON.parse(localStorage['pd-tutor-v1']).sessions===7")
        assert page.evaluate("localStorage['pd-cat-name']==='Марс'&&localStorage['pd-new-limit']==='20'")
        assert not list(dest.glob('Platinum-*.slovar-archive'))
    with launch(pw,dest) as (page,_,_):
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==merged
        assert page.evaluate("localStorage['study-memory-v1:flashcards-v1']")==memory
    print('PASS missing cards only, tutor guard, stale preview, quota rollback, FSRS, repeated open and restart')

def run(pw,home):
    first=home/'original'
    second=home/'fresh'
    first.mkdir()
    second.mkdir()
    with launch(pw,first) as (page,_,_):
        page.click('#desktop-editions')
        page.click('.pt-edition[data-id=en-11-c]')
        page.click('#edition-pair')
        source=page.locator('#reader-page').inner_text()[:40]
        assert source.strip()
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-11-c'}}))")
        page.click('#edition-start')
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        page.evaluate("""() => {
          localStorage.setItem('pd-new-limit','unlimited');
          localStorage.setItem('pd-cat-name','Василий');
          localStorage.setItem('pd-tutor-v1',JSON.stringify({sessions:3}));
          localStorage.setItem('gkey','do-not-export');
          localStorage.setItem('beta-options','do-not-export');
        }""")
        expected=page.evaluate("JSON.parse(localStorage['flashcards-v1'])")
        assert len(expected)==10 and sum(c['reviews'] for c in expected)==1
        memory=page.evaluate("localStorage['study-memory-v1:flashcards-v1']")
        assert memory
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
    merge_cards(pw,home,file,expected,memory)
    with launch(pw,second) as (page,_,_):
        page.click('#desktop-skip')
        open_copies(page)
        inspect(page,file,'Incorrect password')
        expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Не удалось')
        inspect(page,file)
        expect(page.locator('#profile-restore')).to_be_visible()
        expect(page.locator('#profile-add-cards')).to_be_visible()
        expect(page.locator('#profile-restore-reader')).to_be_visible()
        expect(page.locator('#lock-download')).to_be_hidden()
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
        assert page.evaluate("JSON.parse(localStorage['pd-tutor-v1']).sessions===3")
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
