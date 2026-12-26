"""Linux Electron closed beta acceptance. Two clean profiles, one local relay.
Set PLATINUM_BETA_STAGE to the folder produced by desktop/beta/prepare.mjs.
"""
from pathlib import Path
import tempfile, os, subprocess, time
from playwright.sync_api import sync_playwright,expect
from smoke import launch,desktop,wait,cmd
from automatic import finish_approval

password='Sample test only 9753'
def run(pw,root,owner,relay):
    first=root/'first'
    second=root/'second'
    first.mkdir()
    second.mkdir()
    def photo(page, name):
        folder=os.getenv('PLATINUM_SHOTS')
        if folder:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=str(Path(folder)/(name+'.png')))
    def click(page,key):
        page.click('#pbs-'+key,timeout=6000)
        wait(page,"!document.querySelector('#pt-beta').hasAttribute('aria-busy')",12000)
    def enter(page,name,code=None,image=None):
        click(page,'open')
        page.fill('#pbs-name',name)
        if code:page.fill('#pbs-code',code)
        else:
            page.locator('#pbs-png').set_input_files(image)
            wait(page,"document.querySelector('#pbs-code').value.startsWith('PL5-')")
        page.fill('#pbs-pass',password)
        page.fill('#pbs-again',password)
        click(page,'enroll')
    def send(page):
        for kind in ['cards','reading','notes']:
            page.check('#pbs-'+kind)
        click(page,'sync')
        print('Preview',page.inner_text('#pt-beta')[:150],flush=True)
    for folder in [first,second]:
        with launch(pw,folder) as (page,_,_):
            page.click('#desktop-editions')
            page.click('.pt-edition[data-id=en-01]')
            page.click('#edition-read')
            page.wait_for_selector('#reader-page .reader-word')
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
            else:
                local=page.evaluate("JSON.parse(localStorage['reader-library-v1']).active")
    with launch(pw,first) as (a,_,_):
        enter(a,'Cabinet',owner)
        photo(a,'beta')
        # A failed manual exchange queues only the selected categories.
        # Closing the panel while opted in must not require a second send.
        relay('stop')
        send(a)
        click(a,'retry')
        click(a,'stop')
        assert not a.locator('#pbs-open.pbs-notice').count()
        click(a,'retry')
        click(a,'lock')
        a.fill('#pbs-pass',password)
        click(a,'unlock')
        assert not a.locator('#pbs-open.pbs-notice').count()
        click(a,'retry')
        a.evaluate("document.querySelector('#pt-beta').close()")
        relay('start')
        a.evaluate("window.dispatchEvent(new Event('online'))")
        click(a,'open')
        expect(a.locator('#pt-beta')).to_contain_text('Очередь отправлена')
        assert not a.locator('#pbs-apply').count()
        click(a,'home')
        assert not a.locator('#pbs-retry').count()
        print('PASS saved outbox retry after reconnect, stop and lock, no automatic import')
        click(a,'devices')
        click(a,'invite')
        qr=first/'Platinum-Invite.png'
        a.context.browser.new_browser_cdp_session().send('Browser.setDownloadBehavior',{'behavior':'default'})
        a.click('#pt-beta a[download]')
        for _ in range(60):
            if qr.is_file() and qr.stat().st_size>0:break
            time.sleep(.1)
        assert qr.read_bytes().startswith(b'\x89PNG')
        with launch(pw,second) as (b,_,_):
            enter(b,'Reading',image=qr)
            wait(b,"!!document.querySelector('#pbs-check')")
            click(a,'refresh')
            a.fill('#pbs-match',b.locator('#pt-beta h3').inner_text()[-8:])
            click(a,'approve')
            photo(a,'devices')
            finish_approval(b)
            # Even a cards-only restart must stop when the open reader
            # cannot save to disk. Restore storage and retry the same plan.
            b.check('#pbs-cards')
            click(b,'sync')
            b.evaluate('''() => {
              const save=Storage.prototype.setItem;
              window.restoreWrites=()=>Storage.prototype.setItem=save;
              Storage.prototype.setItem=function(k,v){
                if(k.startsWith('reader-view-v1'))throw new DOMException('Full','QuotaExceededError');
                return save.call(this,k,v);
              };
            }''')
            click(b,'apply')
            expect(b.locator('.pbs-status')).to_contain_text('Повторите')
            assert not b.evaluate("localStorage['flashcards-v1']")
            b.evaluate('() => { restoreWrites() }')
            click(b,'home')
            print('PASS cards-only reload blocked if reader cannot save')
            send(b)
            if b.locator('#pbs-keep').count():
                photo(b,'conflict')
            for _ in range(6):
                if not b.locator('#pbs-keep').count():break
                click(b,'keep')
            photo(b,'incoming')
            with b.expect_navigation(wait_until='load'):
                b.click('#pbs-apply')
            b.wait_for_selector('#pbs-open')
            assert b.evaluate("JSON.parse(localStorage['flashcards-v1'])")==cards
            assert b.evaluate("JSON.parse(localStorage['study-memory-v1:flashcards-v1'])")==trace
            assert b.evaluate("JSON.parse(localStorage['reader-known-v1:en'])")==['bridge','dog']
            assert b.evaluate("JSON.parse(localStorage['reader-library-v1']).active")==local
    with launch(pw,second) as (page,_,_):
        click(page,'open')
        page.fill('#pbs-pass',password)
        click(page,'unlock')
        send(page)
        assert not page.locator('#pbs-keep').count()
        # Stage two competing edits through the same beta IPC as the UI,
        # without touching the actual cards in the test profiles.
        def revision(tab,n):
            return tab.evaluate("""card=>window.platinumBeta.call('exchange',
              {entries:[['card/'+card.id,card]]}).then(r=>r.value)""",{**cards[0],'reviews':n})
        with launch(pw,first) as (peer,_,_):
            click(peer,'open')
            peer.fill('#pbs-pass',password)
            click(peer,'unlock')
            assert not revision(peer,13)['conflicts']
        relay('stop')
        assert revision(page,18)['pending']==1
        click(page,'home')
        click(page,'retry')
        relay('start')
        page.evaluate("window.dispatchEvent(new Event('online'))")
        page.wait_for_selector('#pbs-preview')
        relay('stop')
        click(page,'preview')
        for reviews in (13,18):
            expect(page.locator('#pt-beta')).to_contain_text('Оценок '+str(reviews))
        assert not page.locator('#pbs-apply').count()
        assert page.evaluate("JSON.parse(localStorage['flashcards-v1'])")==cards
        print('PASS offline preview of both competing reviews without overwriting local cards')
        page.evaluate("document.querySelector('#pt-beta').close()")
        page.click('[data-shortcut=everywhere]')
        page.fill('#global-query','мясо')
        page.press('#global-query','Enter')
        page.locator('[data-group=notes] .pj-hit').first.click()
        expect(page.locator('#reader-page')).to_contain_text('meat')
        print('PASS paired by QR PNG, owner confirmation, transfer into existing library, FSRS, note, word marks, independent restart')
    for folder in (first,second):
        assert not (folder/'external.log').exists()

if __name__=='__main__':
    stage=Path(os.environ['PLATINUM_BETA_STAGE'])
    cmd[1]=str(stage/'desktop/test/boot.cjs')
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        js="""import {relay} from './sync/relay.mjs';
        import {createInterface} from 'node:readline';
        const file=process.argv[1];
        let api=await relay(file,[],{beta:true});
        const port=Number(new URL(api.url).port);
        console.log(port+' PL5-'+api.bootstrap().secret);
        for await(const command of createInterface({input:process.stdin})){
          if(command==='stop')await api.close();
          else if(command==='start')api=await relay(file,[],{beta:true,port});
          else throw Error('Unknown test command');
          console.log(command);
        }"""
        process=subprocess.Popen(['node','--input-type=module','-e',js,str(Path(work)/'relay.sqlite')],
                                 cwd=desktop.parent,stdout=subprocess.PIPE,stdin=subprocess.PIPE,text=True)
        def relay(command):
            process.stdin.write(command+'\n')
            process.stdin.flush()
            assert process.stdout.readline().strip()==command
        try:
            port,owner=process.stdout.readline().strip().split()
            os.environ['PLATINUM_BETA_PORT']=port
            run(pw,Path(work),owner,relay)
        finally:
            process.terminate();process.wait(timeout=10)
