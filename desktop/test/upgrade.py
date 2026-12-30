"""Profile compatibility, bundled starter kit, watcher and automatic backups.

Set PLATINUM_PREVIOUS to an earlier desktop/ directory with dist/ and
test/boot.cjs to create a genuine prior-version profile.
"""
import json
import os
from pathlib import Path
import tempfile

from playwright.sync_api import sync_playwright
from smoke import desktop, launch, cmd, ready, wait
from lesson import reviewed_card, first_lesson, open_from_native_menu


def run(pw, profile):
    previous = os.environ.get('PLATINUM_PREVIOUS')
    original = cmd[1]
    if previous:
        cmd[1] = str(Path(previous).resolve() / 'test/boot.cjs')
    with launch(pw,profile) as (page,_,process):
        card = first_lesson(page)
        open_from_native_menu(page,process,profile)
        label = 'previous' if previous else 'current'
        print('Saved lesson and book with',label,'application')
    cmd[1] = original
    with launch(pw,profile) as (page,_,process):
        assert reviewed_card(page) == card
        wait(page, 'localStorage.getItem("reader-library-v1")?.includes("отрывок")')
        page.click('#pd-launcher [data-pd-action=settings]')
        assert page.is_visible('#desktop-pack')
        page.click('#settings [data-group=data]')
        assert page.locator('#desktop-update-auto').get_attribute('aria-pressed') == 'false'
        assert page.is_visible('#desktop-locked')
        page.click('#desktop-installer')
        assert page.input_value('#desktop-download-url')=='https://twwilightpretender.github.io/slovar/desktop/'
        page.click('#settings [data-group=dictionaries]')
        assert page.evaluate("window.platinumDesktop.updateInfo()")["version"]==json.loads((desktop/'package.json').read_text())['version']
        for _ in range(60):
            copies = list((profile/'Study Backups').glob('*.json'))
            if copies: break
            page.wait_for_timeout(100)
        assert len(copies)==1
        assert json.loads(copies[0].read_text())['cards']==[card]
        print('Exact automatic JSON backup and migrated reader data verified')
        page.click('#desktop-pack')
        ready(page)
        root = profile / 'Dictionaries/Platinum-Start'
        assert len([p for p in root.rglob('*') if p.is_file()])==55
        assert any(p.name=='LICENSE.txt' for p in root.rglob('*'))
        print('Bundled starter installed with licenses')
        if page.is_visible('#reader-close'):
            page.click('#reader-close')
        sub = root / 'Éditions privées'
        sub.mkdir()
        (sub/'Пополнение.gls').write_text('### Glossary title: Launch test\n### Glossary section:\n\nplatinaaa\nNinth entry\n\n')
        wait(page, '!document.querySelector("#desktop-dict-change").hidden')
        page.click('#desktop-dict-change')
        wait(page,'__dbg.state.ready&&__dbg.state.status.filter(s=>s.s==="ready").length===9',timeout=20000)
        page.fill('#q','platinaaa')
        page.press('#q','Enter')
        wait(page,'[...document.querySelectorAll("#out .card .body")].some(n=>n.shadowRoot?.textContent.includes("Ninth entry"))')
        print('Detected a new file in a nested directory and read its entry')
        assert reviewed_card(page) == card
    with launch(pw,profile) as (page,_,_process):
        wait(page,'__dbg.state.ready&&__dbg.state.status.length===9',timeout=20000)
        wait(page,'[...document.querySelectorAll("#out .card .body")].some(n=>n.shadowRoot?.textContent.includes("Ninth entry"))')
        assert reviewed_card(page) == card
        assert len(list((profile/'Study Backups').glob('*.json')))==1
        print('Folder, article and progress restored. No duplicate backup')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw,Path(name))
