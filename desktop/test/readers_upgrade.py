"""Open a real 0.4.2 Readers profile with the 0.4.3 client. See tools/editions/README.md."""
from pathlib import Path
import json
import os
import tempfile

from playwright.sync_api import expect, sync_playwright
from smoke import cmd, desktop, launch, wait

lesson = 'en-10'
old_translation = 'кто упорно идёт, тот и выигрывает бег.'
books = "JSON.parse(localStorage.getItem('reader-library-v1'))"
cards = "JSON.parse(localStorage.getItem('flashcards-v1'))"
history = "localStorage.getItem('study-memory-v1:flashcards-v1')"


def show(page, action):
    page.evaluate("""id => window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id}}))""", lesson)
    page.click('#edition-'+action)
    page.wait_for_selector('#pd-editions', state='hidden')


def run(pw, profile):
    previous = Path(os.environ['PLATINUM_PREVIOUS'])
    assert json.loads((previous/'package.json').read_text())['version'] == '0.4.2'
    current = json.loads((desktop.parent/'src/editions/catalogue.json').read_text(encoding='utf-8'))
    new = next(book for book in current if book['id'] == lesson)
    saved = cmd[1]
    cmd[1] = str(previous/'test/boot.cjs')
    try:
        with launch(pw, profile) as (page, _, _):
            page.click('#desktop-editions')
            page.click('.pt-edition[data-id=en-10]')
            page.click('#edition-pair')
            expect(page.locator('#reader-parallel-page')).to_contain_text(old_translation)
            before = page.evaluate(books)
            original = before['active']
            ru = next(doc['id'] for doc in before['documents'] if 'RU' in doc['title'])
            page.locator('#reader-desktop-tabs [role=tab]').filter(has_text='RU').click()
            expect(page.locator('#reader-page')).to_contain_text(old_translation)
            wait(page, books+".active==="+json.dumps(ru))
            page.evaluate("""() => {
              const nodes = document.createTreeWalker(document.getElementById('reader-page'), NodeFilter.SHOW_TEXT);
              let text;
              while(text = nodes.nextNode()){
                const i=text.data.indexOf('Заяц');
                if(i<0)continue;
                getSelection().setBaseAndExtent(text,i,text,i+4);
                return;
              }
              throw Error('Cannot select the old translation');
            }""")
            page.locator('.reader-research').get_by_text('Сохранить цитату', exact=True).click()
            page.fill('#desktop-text-value', 'Заметка в прежнем переводе')
            page.click('#desktop-text-dialog button[type=submit]')
            wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
            show(page,'start')
            page.click('.pd-flash-face')
            page.click('[data-rating=good]')
            studied = page.evaluate(cards)
            memory = page.evaluate(history)
            assert len(studied)==10 and sum(c['reviews'] for c in studied)==1 and memory
            assert next(c for c in studied if c['front']=='challenge')['back'].startswith('вызов,')
            print('PASS 0.4.2 profile with a translated passage, note, deck and grade')
    finally:
        cmd[1] = saved
    with launch(pw, profile) as (page, _, _):
        page.click('[data-shortcut=continueBook]')
        expect(page.locator('#reader-page')).to_contain_text(old_translation)
        wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
        show(page,'pair')
        expect(page.locator('#reader-parallel-page')).to_have_text(new['translation'])
        after = page.evaluate(books)
        assert after['active']==original and len(after['documents'])==len(before['documents'])+1
        assert ru in [doc['id'] for doc in after['documents']]
        show(page,'pair')
        expect(page.locator('#reader-parallel-page')).to_have_text(new['translation'])
        assert page.evaluate(books)==after
        show(page,'start')
        page.wait_for_selector('.pd-flash-face')
        assert page.evaluate(cards)==studied and page.evaluate(history)==memory
        print('PASS updated translation stored once, original and previous lesson ratings intact')
    with launch(pw, profile) as (page, _, _):
        page.click('[data-shortcut=everywhere]')
        page.fill('#global-query','Заметка в прежнем переводе')
        page.press('#global-query','Enter')
        page.locator('[data-group=notes] .pj-hit').first.click()
        expect(page.locator('#reader-page')).to_contain_text(old_translation)
        wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
        assert page.evaluate(books)['active']==ru
        assert page.evaluate(cards)==studied and page.evaluate(history)==memory
        print('PASS a note still opens at its original quotation after restart')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        run(pw, Path(work))
