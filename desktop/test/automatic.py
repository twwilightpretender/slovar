"""0.9 opt-in sync and one-time recovery. Run like beta_sync.py with an isolated beta stage."""
from contextlib import contextmanager, redirect_stdout
from pathlib import Path
import io
import os
import secrets
import subprocess
import tempfile
import traceback

from playwright.sync_api import sync_playwright
from smoke import launch, desktop, cmd

class ScenarioFailure(AssertionError):
    """Report only the test location, including failures from nested profiles."""


@contextmanager
def session(pw, folder):
    # The standard smoke helper dumps the DOM on failures. Do not allow
    # credentials, pairing information or recovery forms into CI output.
    folder.mkdir(exist_ok=True)
    failed = None
    with redirect_stdout(io.StringIO()), launch(pw, folder) as (page, _, _):
        try:
            yield page
        except ScenarioFailure as failure:
            failed = failure
        except Exception as error:
            lines = [(Path(f.filename).name,f.lineno) for f in traceback.extract_tb(error.__traceback__) if Path(f.filename).parent==Path(__file__).parent]
            failed = ScenarioFailure((folder.name, type(error).__name__, lines))
    if failed:
        raise failed from None

def click(page, key):
    page.click('#pbs-'+key, timeout=6000)
    page.wait_for_selector('#pt-beta[open]:not([aria-busy])', timeout=12000)

def close_panel(page):
    page.click('#pt-beta header button')
    page.wait_for_selector('#pt-beta', state='hidden')

def menu(page):
    page.wait_for_selector('#pd-launcher[open][data-screen=menu] #pbs-open')

def enroll(page, name, ticket, password):
    click(page,'open')
    for key,value in [('code',ticket),('name',name),('pass',password),('again',password)]:
        page.fill('#pbs-'+key, value)
    click(page,'enroll')

def finish_approval(page):
    # A background poll can replace the pending view between locating the
    # button and clicking it. Wait for an idle panel, check in that same
    # renderer task only if necessary, then require a connected dashboard.
    page.bring_to_front()
    page.wait_for_function("""() => {
        const panel = document.querySelector('#pt-beta[open]:not([aria-busy])')
        if (!panel) return false
        if (panel.querySelector('#pbs-connection')) return true
        const button = panel.querySelector('#pbs-check')
        if (!button) return false
        button.click()
        return true
    }""", timeout=14000)
    page.wait_for_selector('#pt-beta[open]:not([aria-busy]) #pbs-connection', timeout=14000)

def pair(a,b,owner,password):
    enroll(a,'Studio',owner,password)
    click(a,'devices')
    click(a,'invite')
    invite=a.input_value('#pbs-invite-code')
    enroll(b,'Library',invite,password)
    click(a,'refresh')
    a.fill('#pbs-match',b.locator('#pt-beta h3').inner_text()[-8:])
    click(a,'approve')
    finish_approval(b)
    click(a,'home')

def enable(page, categories=('room','tutor')):
    for category in categories:
        page.check('#pbs-'+category)
    click(page,'auto')
    click(page,'enable')
    assert page.locator('#pbs-'+categories[0]).is_disabled()
    assert page.locator('.pbs-mode.active').is_visible()
    close_panel(page)
    page.wait_for_selector('#pbs-open.pbs-auto')

def coat(page, name):
    page.click('#pd-studio-open')
    page.click('#pd-studio [data-option=coat][data-value='+name+']')
    page.click('#pd-studio .std-apply')
    page.wait_for_selector('#pd-studio', state='detached')
    assert page.locator('#pd-launcher .pd-desk').get_attribute('data-coat') == name

def lesson(page):
    page.click('#pd-tutor-open')
    page.click('#pd-tutor [data-minutes="5"]')
    page.click('#tutor-read')
    page.click('#tutor-finish-reading')
    page.click('#tutor-exam')
    for _ in range(4):
        page.click('#tutor-skip')
        page.click('#tutor-next')
    page.wait_for_selector('#tutor-results')
    page.click('#pd-tutor .tt-close')
    page.wait_for_selector('#pd-tutor',state='detached')
    return page.evaluate("JSON.parse(localStorage['pd-tutor-v1'])")

def wake(page):
    # Exercise the normal reconnect trigger instead of waiting a minute
    # for the next polling interval. The relay and IPC are real.
    page.evaluate("window.dispatchEvent(new Event('online'))")

def synced(page):
    page.wait_for_function("""() => {
        const button=document.querySelector('#pbs-open.pbs-auto');
        return button && /Данные синхронизированы|Up to date/.test(button.title);
    }""", timeout=14000)

def applied(page, color, minutes):
    page.wait_for_function("""([color,minutes]) => {
        const desk=document.querySelector('#pd-launcher[open][data-screen=menu] .pd-desk');
        const tutor=JSON.parse(localStorage.getItem('pd-tutor-v1')||'{}');
        return desk?.dataset.coat===color && tutor.minutes===minutes &&
            !!document.querySelector('#pbs-open.pbs-auto');
    }""", arg=[color, minutes], timeout=16000)

def recover(page, password):
    alternate = secrets.token_hex(18)
    click(page,'open')
    click(page,'backup-code')
    page.fill('#pbs-confirm-password', password)
    click(page,'generate')
    code=page.input_value('#pbs-save-code')
    assert code.startswith('PL9-')
    click(page,'home')
    click(page,'lock')
    click(page,'forgot')
    for key,value in [('recovery',code),('new-pass',alternate),('repeat',alternate)]:
        page.fill('#pbs-'+key,value)
    click(page,'reset')
    assert page.locator('#pbs-auto').is_visible()
    assert not page.locator('.pbs-mode.active').count()
    assert page.locator('#pbs-tutor').is_enabled()
    click(page,'lock')
    assert not page.locator('#pbs-forgot').count()
    page.fill('#pbs-pass',password)
    click(page,'unlock')
    assert page.locator('#pbs-unlock').is_visible()
    page.fill('#pbs-pass',alternate)
    click(page,'unlock')
    assert page.locator('#pbs-auto').is_visible()
    assert not page.locator('.pbs-mode.active').count()
    close_panel(page)
    assert not page.locator('#pbs-open.pbs-auto').count()

def run(pw, root, owner, relay):
    password=secrets.token_hex(18)
    with session(pw,root/'first') as a,session(pw,root/'second') as b:
        for page in [a,b]:
            page.click('#desktop-skip')
            menu(page)
        coat(a,'calico')
        saved=lesson(a)
        assert saved['sessions']==1 and saved['misses']
        a.evaluate("localStorage.setItem('reader-known-v1:en', JSON.stringify(['private']))")
        pair(a,b,owner,password)
        enable(a)
        synced(a)
        enable(b)
        # A foreground modal must hold the pending transfer without reloading.
        b.click('#pd-studio-open')
        b.wait_for_function("""() => /после паузы|after a pause/.test(document.querySelector('#pbs-open').title)""",timeout=12000)
        assert not b.evaluate("localStorage.getItem('pd-tutor-v1')")
        b.click('#pd-studio .std-close')
        wake(b)
        applied(b,'calico',5)
        received=b.evaluate("JSON.parse(localStorage['pd-tutor-v1'])")
        for key in ['sessions','courses','misses','minutes']:
            assert received[key]==saved[key]
        assert 'private' not in b.evaluate("JSON.parse(localStorage.getItem('reader-known-v1:en')||'[]')")
        # Real offline edit, no use of manual Send/Apply or an IPC test shim.
        relay('stop')
        coat(b,'silver')
        b.click('#pd-tutor-open')
        b.click('#pd-tutor [data-minutes="30"]')
        b.click('#pd-tutor .tt-close')
        wake(b)
        b.wait_for_function("""() => /Нет связи|Offline/.test(document.querySelector('#pbs-open').title)""",timeout=14000)
        relay('start')
        wake(b)
        synced(b)
        wake(a)
        applied(a,'silver',30)
        assert a.evaluate("JSON.parse(localStorage['pd-tutor-v1']).sessions") == 1
        recover(b,password)
        assert b.evaluate("JSON.parse(localStorage['pd-tutor-v1']).minutes") == 30
    print('PASS 0.9 consent, paired auto exchange, idle guard, room, lessons, selective privacy, offline retry in reverse and recovery')

def main(scenario=run):
    cmd[1]=str(Path(os.environ['PLATINUM_BETA_STAGE'])/'desktop/test/boot.cjs')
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
            scenario(pw,Path(work),owner,relay)
        finally:
            process.terminate();process.wait(timeout=10)

if __name__=='__main__':
    main()
