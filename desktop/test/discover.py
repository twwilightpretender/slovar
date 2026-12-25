"""Desktop start preferences, concurrent search and recommendations."""
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from smoke import launch,ready,wait

def run(pw,profile):
    def photo(name):
        if folder:=os.environ.get("PLATINUM_SHOTS"):
            page.screenshot(path=str(Path(folder)/(name+'.png')))
    with launch(pw,profile) as (page,_,_):
        page.click('#desktop-folder')
        ready(page)
        page.evaluate("window.dispatchEvent(new Event('platinum-editions'))")
        page.click('#edition-read')
        page.wait_for_selector('#reader-page .reader-word')
        page.evaluate("""() => {
          const node=[...document.querySelectorAll('.reader-word')].find(w=>w.textContent==='meat').firstChild;
          getSelection().setBaseAndExtent(node,0,node,node.length);
        }""")
        page.locator('.reader-research').get_by_text('Сохранить цитату', exact=True).click()
        page.fill('#desktop-text-value','meat — мясо')
        page.click('#desktop-text-dialog button[type=submit]')
        wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
        page.evaluate("window.dispatchEvent(new Event('platinum-editions'))")
        page.click('#edition-start')
        page.wait_for_selector('.pd-flash-face')
        page.evaluate("document.querySelector('#pd-card-workspace').close()")
    with launch(pw,profile) as (page,_,_):
        ready(page)
        page.wait_for_selector('#pd-launcher[open]')
        photo('launcher')
        page.click('[data-shortcut=everywhere]')
        page.fill('#global-query','meat')
        page.press('#global-query','Enter')
        for s in ['dictionaries','books','notes','cards']:
            page.locator(f'[data-group={s}] .pj-hit').first.wait_for()
        photo('global')
        page.fill('#global-query','([')
        page.press('#global-query','Enter')
        page.fill('#global-query','meat')
        page.press('#global-query','Enter')
        page.locator('[data-group=notes] .pj-hit').first.click()
        expect(page.locator('#reader-page')).to_contain_text('meat')
        print('PASS simultaneous lookup in all four sources, note navigation and changing query')
    with launch(pw,profile) as (page,_,_):
        ready(page)
        page.click('[data-shortcut=discover]')
        page.wait_for_selector('.pj-pick')
        photo('discover')
        page.select_option('#discover-lang','fr')
        page.wait_for_selector('.pj-pick[data-id^=fr-]')
        assert page.locator('.pj-pick:not([data-id^=fr-])').count()==0
        page.locator('.pj-pick').first.click()
        page.wait_for_selector('#pd-editions[open] [data-lang=fr][aria-pressed=true]')
        page.keyboard.press('Escape')
        page.click('#start-edit')
        page.select_option('#start-target','continueBook')
        page.uncheck('#start-discover')
        page.click('#pd-customize .pt-primary')
        assert page.locator('[data-shortcut=discover]').count()==0
        photo('custom')
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-page')).to_contain_text('meat')
    with launch(pw,profile) as (page,_,_):
        ready(page)
        expect(page.locator('#pd-launcher')).not_to_be_visible()
        expect(page.locator('#reader-page')).to_contain_text('meat')
        print('PASS browse recommendations by language, custom shortcuts and automatic resume')
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        run(pw,Path(work))
