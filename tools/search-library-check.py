"""python3 tools/search-library-check.py [dist] [desktop/dist]

Exercise the actual UI with local GLS fixtures. Pass a desktop build as the
second argument to exercise the renderer with a simulated Electron bridge.
Requires Python Playwright, SLOVAR_BROWSER may point to a system Chromium.
"""
import os
import sys
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextmanager
def local_page(browser, directory, width, script=''):
    assert (Path(directory) / 'index.html').is_file(), directory
    mobile = width < 820
    page = browser.new_page(viewport={'width': width, 'height': 800}, is_mobile=mobile,
                            has_touch=mobile, service_workers='block', locale='ru-RU',
                            reduced_motion='reduce', color_scheme='light' if mobile else 'dark')
    page.set_default_timeout(60000)
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no');" + script)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticFiles, directory=directory)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}/'
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
        try:
            page.goto(origin + '?platinum=1', wait_until='domcontentloaded')
            yield page
            assert not errors, errors
        finally:
            page.close()
            server.shutdown()


def dictionaries(page, n):
    page.evaluate(r"""n=>{
      const transfer=new DataTransfer();
      for(let i=0;i<n;i++){
        const name=(i?'Academic dictionary — edition '+String(i+1).padStart(2,'0'):'Alpha')+'.gls';
        const text='### Glossary section:\nbook\nBook number '+i+'\n\nbooking\nReservation '+i+'\n';
        const file=new File([text+(i?'':'\nnewterm\nnew term\n')],name);
        const folder=i<n/2?'English':'German';
        Object.defineProperty(file,'webkitRelativePath',{value:'Library/'+folder+'/'+name});
        transfer.items.add(file);
      }
      const input=document.querySelector('#fallback');
      input.files=transfer.files;input.dispatchEvent(new Event('change'));
    }""", n)
    page.wait_for_function('n=>window.__dbg?.state.ready && window.__dbg.state.sources.length===n', arg=n)


def check_web(page, n, mobile):
    def result(total):
        page.wait_for_function('n=>document.querySelectorAll(".result>.card").length===n', arg=total)

    def enabled():
        return page.evaluate('window.__dbg.state.enabled.filter(Boolean).length')

    def lookup(word):
        page.fill('#q', word)
        page.wait_for_selector('#sug .row')
        page.press('#q', 'Enter')

    page.locator('#pd-launcher[open] .pd-choice button').nth(int(mobile)).click()
    page.click('#pd-launcher [data-pd-action=search]')
    page.wait_for_selector('#drop')
    dictionaries(page, n)
    lookup('book')
    result(n)
    scope = page.locator('.pd-scope')
    assert scope.get_attribute('aria-expanded') == 'false'
    assert f'Все языки · {n} словарей' in scope.inner_text()
    assert page.locator('#recent [data-w=book]').is_visible()
    assert not page.locator('#scope').is_visible()
    scope.click()
    group = page.locator('#scope [data-scope="auto:de"]')
    group.click()
    result(n // 2)
    assert group.evaluate('b=>b===document.activeElement && b.ariaPressed==="true"')
    assert 'Немецкий' in scope.inner_text() and str(n // 2) in scope.inner_text()
    page.click('#scope [data-scope=""]')
    result(n)
    page.keyboard.press('Escape')
    assert scope.evaluate('b=>b===document.activeElement && b.ariaExpanded==="false"')
    lookup('newterm')
    result(1)
    scope.click()
    group.click()
    scope.click()
    page.get_by_role('button', name='Искать во всех включённых', exact=True).click()
    result(1)
    lookup('book')
    result(n)
    page.click('.pd-scope')
    page.fill('.pd-scope-head input', 'Alpha')
    assert page.locator('.pd-scope-panel .dict:visible').count() == 1
    page.locator('.pd-scope-head button').last.click()
    assert enabled() == n - 1
    result(n - 1)
    page.click('.pd-bulk-notice button')
    assert enabled() == n
    result(n)
    page.click('.pd-all-sources summary')
    page.locator('.pd-all-sources button').last.click()
    assert enabled() == 0
    page.click('.pd-scope')
    page.click('#enable-search')
    result(n)
    page.click(('.pd-mobile' if mobile else '.pd-nav') + ' [data-pd-action=library]')
    page.wait_for_selector('.pd-catalog-row')
    assert page.locator('#library-dialog').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    page.locator('.pd-catalog-toggle input').first.click()
    assert f'включено {n-1}' in page.locator('.library-status').inner_text()
    assert page.locator('.pd-catalog-open').first.evaluate('b=>getComputedStyle(b).opacity') == '1'
    page.locator('.pd-catalog-more').first.click()
    assert page.locator('.pd-catalog-details[open] select').count() >= 4
    page.locator('.pd-catalog-more').first.click()
    page.focus('.library-search')
    page.keyboard.type('English/')
    assert page.input_value('.library-search') == 'English/'
    page.fill('.library-search', '')
    page.click('.pd-lib-extra summary')
    page.select_option('.pd-lib-extra select[aria-label="Язык перевода"]', 'fr')
    page.click('.pd-lib-extra summary')
    assert 'Язык перевода' in page.locator('.library-conditions').inner_text()
    page.click('.library-reset')
    assert enabled() == n - 1
    if n > 80:
        page.locator('.library-results > .chip').last.click()
    last = page.locator('.pd-catalog-open').last
    last.click()
    page.wait_for_selector('.library-headwords button')
    page.locator('.library-browser>button').first.click()
    assert page.locator('.pd-catalog-open').count() == n
    assert last.evaluate('e=>e===document.activeElement && e.getBoundingClientRect().bottom<=innerHeight')
    if n > 80:
        assert page.locator('#library-dialog').evaluate('d=>d.scrollTop>0')


def check_word_actions(page, mobile):
    """Keep lexical content, selected source and a manually entered comparison separate."""
    page.locator('#pd-launcher[open] .pd-choice button').nth(int(mobile)).click()
    page.click('#pd-launcher [data-pd-action=search]')
    page.wait_for_selector('#drop')
    page.evaluate(r"""()=>{
      const files=new DataTransfer();
      for (const [name,text] of [['de-de','Bank\nSitzmöbel\n\nBuch\nDruckwerk'],
         ['en-en','bank\nFinancial institution\n\nbook\nWritten work'],
         ['fr-fr','livre\nOuvrage'],['ru-ru','книга\nИздание']]){
        files.items.add(new File(['### Glossary section:\n'+text+'\n'],name+'.gls'));
      }
      const input=document.querySelector('#fallback');
      input.files=files.files;input.dispatchEvent(new Event('change'));
    }""")
    page.wait_for_function('window.__dbg?.state.ready && window.__dbg.state.sources.length===4')

    def lookup(query, word):
        page.fill('#q', query)
        page.wait_for_selector('#sug-list .row')
        page.press('#q', 'Enter')
        page.wait_for_function('w=>document.querySelector(".result h1")?.textContent.toLowerCase()===w', arg=word)

    def field(lang):
        return page.locator(f'.concept-inputs input[lang={lang}]')

    lookup('bank', 'bank')
    for i in [0, 1]:
        if i:
            if mobile:
                page.locator('.pd-index-step').last.click()
                page.click('#menubtn')
            else:
                page.locator('.pd-index-list .pd-index-item').nth(1).click()
            page.click('.pd-nav [data-pd-action=compare]')
        else:
            page.click('[data-article-action=compare]')
        lang = page.locator('.pd-index-current').text_content()[:2]
        assert lang in ['de', 'en']
        assert field(lang).input_value().lower() == 'bank'
        assert field('de' if lang == 'en' else 'en').input_value() == ''
        if not i:
            field('fr').fill('livre')
        assert field('fr').input_value() == 'livre'
        page.keyboard.press('Escape')
    lookup('bo', 'book')
    page.click('[data-article-action=analyse]')
    assert page.input_value('#fr-language') == 'en'
    assert page.input_value('.fr-search input') == 'book'
    assert 'PlatinumPixel' in page.locator('#fr-language').evaluate('e=>getComputedStyle(e).fontFamily')
    page.select_option('#fr-language', 'de')
    page.fill('.fr-search input', 'Buch')
    page.click('#fr-panel [data-workspace-action=compare]')
    assert field('de').input_value() == 'Buch' and field('fr').input_value() == 'livre'
    page.click('#concept-dialog button[type=submit]')
    page.wait_for_selector('.concept-column .concept-source')
    assert page.locator('.concept-column .concept-source').count() == 2
    field('en').fill('draft')
    page.keyboard.press('Escape')
    page.click('.fr-close')
    page.click('[data-article-action=compare]')
    assert field('en').input_value() == 'draft'
    page.click('.concept-offer button')
    assert field('en').input_value() == 'book'
    page.keyboard.press('Escape')
    lookup('книга', 'книга')
    page.click('[data-article-action=compare]')
    assert field('ru').input_value() == 'книга' and field('en').input_value() == ''
    page.keyboard.press('Escape')
    assert page.is_visible('#recent [data-w=book]')


BRIDGE = """
window.platinumDesktop={resumeFolder:async()=>null, listen:async fn=>{window.testEvent=fn;return 0},
 updateInfo:async()=>({version:'1.0.0',auto:false,pending:null,busy:false}),fault:()=>null};
const state=async()=>({hotkey:false,doubleCopy:false,mac:false,supported:false,error:''});
window.platinumQuick={state,configure:state,listen:fn=>window.quickLookup=fn,select:fn=>window.quickSelect=fn,
 reply:(id,entries)=>window.quickRows=entries};
"""


def check_desktop(page):
    page.click('#desktop-skip')
    page.click('#pd-launcher [data-pd-action=search]')
    dictionaries(page, 8)
    page.evaluate("window.testEvent('everywhere')")
    page.fill('#global-query', 'book')
    page.press('#global-query', 'Enter')
    hit = page.locator('.pj-hit').nth(1)
    text = hit.locator('span').inner_text()
    hit.click()
    shown = """[...document.querySelectorAll('#out .card .body')].map(e=>
      e.shadowRoot.querySelector('.art').innerText.trim())"""
    page.wait_for_selector('#out .card .body')
    assert page.evaluate(shown) == [text]
    page.evaluate("window.quickLookup(12,'book')")
    page.wait_for_function('window.quickRows?.length===8')
    assert page.evaluate("quickRows.every(x=>Object.keys(x).sort().join(',')==='heading,source,text')")
    page.evaluate('quickSelect(11,3)')
    assert page.evaluate(shown) == [text]
    page.evaluate('quickSelect(12,3)')
    page.wait_for_function('()=>(' + shown + ')[0]===quickRows[3].text')
    assert page.evaluate(shown) == [page.evaluate('quickRows[3].text')]


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'))
        for width, n in [(390, 88), (1280, 8), (320, 8)]:
            with local_page(browser, sys.argv[1] if len(sys.argv)>1 else 'dist', width) as page:
                check_web(page, n, width < 820)
                print(f'Search and library OK ({width} px, {n} sources)')
        for width in [320, 1280]:
            with local_page(browser, sys.argv[1] if len(sys.argv)>1 else 'dist', width) as page:
                check_word_actions(page, width < 820)
                print(f'Article, analysis and comparison OK ({width} px)')
        if len(sys.argv) > 2:
            with local_page(browser, sys.argv[2], 1280, BRIDGE) as page:
                check_desktop(page)
                print('Global search and mini dictionary OK')
        browser.close()
