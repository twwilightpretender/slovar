"""Run python3 tools/search-suggestions-check.py [dist] against a local web build."""
import os
import runpy
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


fixtures = runpy.run_path(str(Path(__file__).with_name('search-library-check.py')))


def check_suggestions(page, n, mobile):
    page.locator('#pd-launcher[open] .pd-choice button').nth(int(mobile)).click()
    page.click('#pd-launcher [data-pd-action=search]')
    page.wait_for_selector('#drop')
    fixtures['dictionaries'](page, n)
    q = page.locator('#q')
    q.fill('boo')
    page.wait_for_selector('#sug-list .row')
    assert q.get_attribute('role') == 'combobox'
    assert q.get_attribute('aria-expanded') == 'true'
    assert q.get_attribute('aria-controls') == 'sug-list'
    assert page.get_attribute('#sug-list', 'role') == 'listbox'
    assert '2' in page.text_content('.sug-announcement')
    options = page.locator('#sug [role=option]')
    assert options.count() == 2

    def active(i):
        assert q.get_attribute('aria-activedescendant') == options.nth(i).get_attribute('id')
        assert options.nth(i).get_attribute('aria-selected') == 'true'
        assert page.locator('#sug-list [aria-selected=true]').count() == 1

    def fits():
        assert page.evaluate("""['#sug','#sug-list','#sug-names'].every(s=>{
          const el=document.querySelector(s); return el.scrollWidth<=el.clientWidth+1;
        })""")

    active(0)
    assert options.first.locator('.dots i').count() == 3
    assert str(n) in options.first.locator('.sug-count').inner_text()
    fits()
    q.press('ArrowDown')
    active(1)
    q.press('ArrowUp')
    active(0)
    reveal = page.locator('#sug [aria-controls=sug-names]')
    if mobile:
        reveal.tap()
    else:
        for _ in range(4):
            page.keyboard.press('Tab')
            if reveal.evaluate('e=>document.activeElement===e'):
                break
        assert reveal.evaluate('e=>document.activeElement===e')
        page.keyboard.press('Enter')
    assert page.locator('#sug-names li').count() == n
    assert reveal.get_attribute('aria-expanded') == 'true'
    assert 'Alpha' in page.inner_text('#sug-names')
    fits()
    if os.getenv('SLOVAR_SUG_SCREENSHOTS'):
        page.screenshot(path=str(Path(os.environ['SLOVAR_SUG_SCREENSHOTS']) / f'sug-{n}.png'))
    if mobile:
        options.nth(1).locator('.sug-count').tap()
        active(1)
        assert page.locator('#sug-names li').count() == n
        assert 'booking' in reveal.get_attribute('aria-label')
        assert page.locator('#sug-list').is_visible()
        fits()
    page.locator('#sug-names').press('Escape')
    assert q.evaluate('e=>document.activeElement===e')
    assert q.get_attribute('aria-expanded') == 'false'
    assert q.get_attribute('aria-activedescendant') is None
    assert not page.locator('#sug').is_visible()
    q.press('ArrowDown')
    page.wait_for_selector('#sug-list .row')
    active(0)
    q.press('ArrowDown')
    q.press('Enter')
    page.wait_for_function("document.querySelector('#out h1')?.textContent==='booking'")
    assert not page.locator('#sug').is_visible()
    q.fill('newterm')
    page.wait_for_selector('#sug-list .row')
    assert options.first.locator('.dots i').count() == 1
    assert options.first.locator('.sug-count').inner_text() in ['В 1 словаре', 'In 1 dictionary']
    if mobile:
        options.first.tap()
    else:
        options.first.click()
    page.wait_for_function("document.querySelector('#out h1')?.textContent==='newterm'")
    q.fill('unknownliterarytitle')
    page.wait_for_selector('#sug.open .hint')
    assert not page.locator('#sug-list').is_visible()
    assert not reveal.is_visible()
    q.press('Escape')
    assert not page.locator('#sug').is_visible()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'))
        for width, n in [(320, 88), (1280, 8)]:
            extra = "localStorage.setItem('pd-lang','en')" if width > 820 else ''
            with fixtures['local_page'](browser, sys.argv[1] if len(sys.argv)>1 else 'dist', width, extra) as page:
                check_suggestions(page, n, width < 820)
                print(f'Suggestions OK ({width} px, {n} sources)')
        browser.close()
