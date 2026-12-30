"""Embedded reader, repeat lesson transfer and storage across restarts."""
from pathlib import Path
import tempfile, os
from playwright.sync_api import sync_playwright,expect
from smoke import launch,wait


def run(pw,profile):
    def photo(name):
        folder=os.getenv('PLATINUM_SHOTS')
        if folder:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=str(Path(folder)/(name+'.png')))
    with launch(pw, profile) as (page,_,_process):
        page.wait_for_selector('#desktop-editions')
        photo('welcome')
        page.click('#desktop-editions')
        page.wait_for_selector('#pd-editions[open] .pt-edition')
        expect(page.locator('.pt-edition')).to_have_count(230)
        active = page.locator('.pt-edition[tabindex="0"]')
        expect(active).to_have_count(1)
        expect(active).to_be_focused()
        page.keyboard.press('End')
        expect(page.locator('.pt-edition').last).to_be_focused()
        page.keyboard.press('Home')
        page.keyboard.press('ArrowDown')
        expect(page.locator('.pt-edition').nth(1)).to_be_focused()
        page.keyboard.press('ArrowUp')
        page.keyboard.press('Tab')
        expect(page.locator('#edition-read')).to_be_focused()
        page.keyboard.press('Shift+Tab')
        expect(page.locator('.pt-edition').first).to_be_focused()
        photo('editions')
        for lang in ['de','fr','en']:
            page.click(f'#pd-editions [data-code={lang}]')
            expect(page.locator('.pt-edition')).to_have_count(76 if lang=='de' else 77)
        page.select_option('#edition-theme','Басни')
        expect(page.locator('.pt-edition')).to_have_count(67)
        page.locator('#pd-editions input').fill('The Wolf and the Lamb')
        expect(page.locator('.pt-edition')).to_have_count(1)
        expect(page.locator('.pt-detail h3').first).to_have_text('The Wolf and the Lamb')
        page.click('.pt-lesson summary')
        expect(page.locator('.pt-lesson dt')).to_have_count(10)
        page.select_option('#edition-theme','')
        page.locator('#pd-editions input').fill('The Dog and the Shadow')
        expect(page.locator('.pt-edition')).to_have_count(1)
        page.click('.pt-quiz summary')
        page.click('.pt-quiz button')
        assert page.locator('.pt-quiz p:last-child').is_visible()
        page.click('.pt-lesson summary')
        expect(page.locator('.pt-lesson dt')).to_have_count(10)
        page.set_viewport_size({'width':760,'height':560})
        photo('compact')
        active.press('Enter')
        page.wait_for_selector('#reader-page .reader-word')
        expect(page.locator('#reader-english')).to_be_checked()
        assert 'meat' in page.inner_text('#reader-page')
        page.set_viewport_size({'width':1280,'height':848})
        photo('opened')
        storage="JSON.parse(localStorage.getItem('reader-library-v1'))"
        before=page.evaluate(storage)
        page.evaluate("window.dispatchEvent(new Event('platinum-editions'))")
        page.click('#edition-read')
        page.wait_for_selector('#pd-editions',state='hidden')
        assert page.evaluate(storage)==before
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-01'}}))")
        page.click('#edition-start')
        page.wait_for_selector('.pd-flash-word:visible')
        photo('round')
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        cards="JSON.parse(localStorage.getItem('flashcards-v1'))"
        rows=page.evaluate(cards)
        assert len(rows)==10 and sum(card['reviews'] for card in rows)==1
        print('PASS 230 texts, 3 languages, quiz, read, open again without duplication and review')
    with launch(pw,profile) as (page,_,_):
        page.wait_for_selector('#pd-launcher[open]')
        page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-01'}}))")
        page.click('#edition-start')
        page.wait_for_selector('.pd-flash-word:visible')
        assert page.evaluate(cards)==rows
        assert page.evaluate(storage)==before
        print('PASS repeat lesson keeps the first review and the same book after restart')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
        run(pw,Path(work))
