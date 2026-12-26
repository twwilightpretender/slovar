"""Use only synthetic profiles. No server, personal directory or account required."""
import tempfile, subprocess, json, os, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from smoke import launch,desktop,wait
from portable import run as source

def run(root,pw):
    for name in ['from','to','review']:
        (root/name).mkdir()
    source(pw,root/'from')
    for ext in ['json','slovar-archive']:
        files=sorted((root/'from').glob('Platinum-*.'+ext))
        assert files
        shutil.copyfile(files[-1],root/'from'/('roundtrip.'+ext))
    cards=json.loads((root/'from/roundtrip.json').read_text())['cards']
    # Independently install the same work, yielding different local IDs.
    with launch(pw,root/'to') as (page,_,_):
        page.click('#desktop-editions')
        page.click('.pt-edition[data-id=en-11-c]')
        page.click('#edition-pair')
        page.wait_for_selector('#reader-parallel-page')
        current=page.evaluate("JSON.parse(localStorage.getItem('reader-library-v1')).active")
        cdp=page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
        page.click('#reader-settings-toggle')
        page.click('#reader-archive-export')
        for _ in range(120):
            result=list((root/'to').glob('*.slovar-archive'))
            if result and result[0].stat().st_size>12 and not list((root/'to').glob('*.crdownload')):
                shutil.copyfile(result[0],root/'to.slovar-archive')
                break
            page.wait_for_timeout(100)
        else:
            raise AssertionError('Missing local library')
    subprocess.run(['node','sync/fixture-transfer.mjs',root],cwd=desktop.parent,
                   env={**os.environ,'PLATINUM_LAB_FIXTURE':'1'},check=True,timeout=60)
    with launch(pw,root/'review') as (page,_,_):
        page.click('#desktop-transfer')
        transfer=page.locator('#desktop-study-transfer')
        transfer.locator('input[type=file]').set_input_files(root/'preview.json')
        transfer.get_by_role('button',name='Добавить новые').click()
        with page.expect_file_chooser() as picker:
            page.click('#desktop-reader-archive')
        picker.value.set_files(root/'preview.slovar-archive')
        with page.expect_navigation(wait_until='load'):
            page.click('#reader-archive-restore')
        if page.locator('#desktop-welcome[open]').count():
            page.click('#desktop-skip')
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-page')).to_be_visible()
        assert 'en-11-c' in page.evaluate("JSON.stringify(localStorage)")
    with launch(pw,root/'review') as (page,_,_):
        wait(page,"Object.entries(localStorage).some(([k,v])=>k.endsWith('reader-library-v1')&&JSON.parse(v).active==='"+current+"')")
        saved=page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))")
        assert saved==[{k:v for k,v in c.items() if k!='memory'} for c in cards]
        trace=page.evaluate("JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1'))")
        assert trace[0][3]==next(c['memory'] for c in cards if 'memory' in c)
        print('PASS 0.5 lab exports -> loopback relay -> import and restart in Electron with same FSRS and local book ID')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        run(Path(work),pw)
