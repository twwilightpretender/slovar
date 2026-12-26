"""0.9 auto exchange of reading data on separately imported copies of a book."""
import secrets
from playwright.sync_api import expect
from automatic import session, menu, pair, enable, synced, wake, click, main
from smoke import wait

def stored(page,key):
    return page.evaluate("key=>JSON.parse(localStorage.getItem(key))",key)

def next_cycle(page):
    # Wait for the real exchange timestamp rather than a stale status label.
    last=page.evaluate("async ()=>(await window.platinumBeta.call('status')).value.last")
    wake(page)
    page.wait_for_function("async last=>(await window.platinumBeta.call('status')).value.last>last",
                           arg=last, polling=300, timeout=12000)
    synced(page)

def run(pw,root,owner,relay):
    first,second=root/'first',root/'second'
    ids=[]
    for folder in [first,second]:
        with session(pw,folder) as page:
            page.click('#desktop-editions')
            page.click('.pt-edition[data-id=en-01]')
            page.click('#edition-read')
            page.wait_for_selector('#reader-page .reader-word')
            ids.append(stored(page,"reader-library-v1")["active"])
            if folder==first:
                page.evaluate("""() => {
                  const node=[...document.querySelectorAll('.reader-word')].find(w=>w.textContent==='meat').firstChild;
                  getSelection().setBaseAndExtent(node,0,node,node.length);
                }""")
                page.locator('.reader-research').get_by_text('Сохранить цитату',exact=True).click()
                page.fill('#desktop-text-value','meat — мясо')
                page.click('#desktop-text-dialog button[type=submit]')
                wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
                page.evaluate("localStorage.setItem('reader-known-v1:en', JSON.stringify(['dog','bridge']))")
                page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-01'}}))")
                page.click('#edition-start')
                page.wait_for_selector('.pd-flash-face')
                page.click('.pd-flash-face')
                page.click('[data-rating=good]')
                cards=page.evaluate("JSON.parse(localStorage['flashcards-v1'])")
                trace=page.evaluate("JSON.parse(localStorage['study-memory-v1:flashcards-v1'])")
                assert sum(c['reviews'] for c in cards)==1
    assert ids[0]!=ids[1]
    with session(pw,first) as a,session(pw,second) as b:
        menu(a)
        menu(b)
        pair(a,b,owner,secrets.token_hex(18))
        groups=('cards','reading','notes')
        enable(a,groups)
        synced(a)
        loads=[]
        b.on('load',lambda _:loads.append(1))
        # Interrupt cleanup in the gap between a committed IndexedDB batch
        # and deleting the localStorage journal. Reload must keep both.
        b.evaluate("""() => {
          const remove=Storage.prototype.removeItem;
          Storage.prototype.removeItem=function(key){
            if(key==='platinum-sync-undo-v1'&&JSON.parse(this.getItem(key))?.version===2){
              sessionStorage.mixedInterruption='yes';
              throw Error('Simulated interruption after notes');
            }
            return remove.call(this,key);
          };
        }""")
        enable(b,groups)
        # Wait for the settled status after reload. Local storage can update
        # while the old document is still alive and about to unload.
        conflict=b.wait_for_function("""() => {
            const title=document.querySelector('#pbs-open.pbs-auto')?.title;
            if (/Нужно выбрать версию|Choose between edits/.test(title)) return 'conflict';
            if (/Данные синхронизированы|Up to date/.test(title)) return 'synced';
        }""",timeout=17000).json_value()
        if conflict=='conflict':
            click(b,'open')
            click(b,'sync')
            click(b,'keep')
            with b.expect_navigation(wait_until='load'):
                b.click('#pbs-apply')
        synced(b)
        assert b.evaluate("sessionStorage.mixedInterruption==='yes'&&!localStorage['platinum-sync-undo-v1']")
        assert stored(b,'flashcards-v1')==cards
        assert stored(b,'study-memory-v1:flashcards-v1')==trace
        assert stored(b,'reader-known-v1:en')==['bridge','dog']
        assert stored(b,'reader-library-v1')['active']==ids[1]
        assert len(loads)==1
        a.click('#pd-launcher [data-pd-action=reader]')
        words=a.locator('#reader-page .reader-word')
        words.nth(7).click()
        offset=int(words.nth(7).get_attribute('data-offset'))
        assert offset>0
        a.wait_for_function("([id,w])=>JSON.parse(localStorage['reader-view-v1:'+id]).wordOffset===w",arg=[ids[0],offset],timeout=4000)
        a.locator('#brand-home').evaluate('el=>el.click()')
        menu(a)
        a.evaluate("localStorage.setItem('reader-known-v1:en', JSON.stringify(['bridge','dog','house']))")
        next_cycle(a)
        assert stored(a,'reader-view-v1:'+ids[0])['wordOffset']==offset
        with b.expect_navigation(wait_until='load',timeout=15000):
            wake(b)
        synced(b)
        assert stored(b,'reader-known-v1:en')==['bridge','dog','house']
        next_cycle(a)
        next_cycle(b)
        assert len(loads)==2
        assert stored(b,'reader-view-v1:'+ids[1])['wordOffset']==offset
        assert stored(b,'flashcards-v1')==cards
        b.click('[data-shortcut=everywhere]')
        b.fill('#global-query','мясо')
        b.press('#global-query','Enter')
        b.locator('[data-group=notes] .pj-hit').first.click()
        expect(b.locator('#reader-page')).to_contain_text('meat')
    print('PASS 0.9 auto exchange with independent editions, FSRS, notes, known marks, reading position and no reload loop')

if __name__=='__main__':
    main(run)
