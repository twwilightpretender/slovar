"""Cross-book concordance and read-aloud controls in the isolated desktop renderer."""
from pathlib import Path
from tempfile import TemporaryDirectory
import signal
import os

from playwright.sync_api import sync_playwright,expect
import fitz
from smoke import launch,ready,wait


def run(pw,profile):
    first=profile/'отрывок été.txt'
    first.write_text('The Book is open.\nLook at the bookcase. <img src=x>\nA red\nbook in a quiet room. Пример слова.',encoding='utf-8')
    other=profile/'Second edition.txt'
    other.write_text('Another room, another book. Пример. (book.)',encoding='utf-8')
    source=profile/'Library.pdf'
    with fitz.open() as pdf:
        for i in range(3):
            pdf.new_page().insert_text((60,65),'A book left on page three.' if i==2 else 'Introduction.')
        pdf.save(source)
    with launch(pw,profile) as (page,_,process):
        page.click('#desktop-folder')
        ready(page)
        wait(page,'!document.querySelector("#q").disabled')
        page.fill('#q','book')
        page.click('#speak-query')
        expect(page.locator('#read-aloud textarea')).to_have_value('book')
        page.click('#read-play')
        # Linux has neither say nor SAPI. It must not attempt a network fallback.
        wait(page,'document.querySelector("#read-stop").hidden')
        expect(page.locator('#read-aloud [role=status]')).to_contain_text('голос')
        page.keyboard.press('Escape')
        process.send_signal(signal.SIGUSR2)
        page.wait_for_selector('#reader-page .reader-word')
        for path in [other,source]:
            with page.expect_file_chooser() as picker:
                page.click('#reader-tab-open')
            picker.value.set_files(path)
            expect(page.locator('#reader-desktop-tabs [aria-selected=true]')).to_have_text(path.stem)
        page.wait_for_selector('#reader-pdf-original canvas')
        page.click('#reader-settings-toggle')
        page.click('#reader-concordance')
        assert page.locator('#reader-all-books').count()==1
        query=page.locator('#all-books-query')
        def search(value,count):
            query.fill(value)
            query.press('Enter')
            expect(page.locator('.desk-hit')).to_have_count(count)
            wait(page,'document.querySelector("#all-books .desk-progress button").hidden')
        search('book',6)
        assert page.locator('#all-books details').count()==3
        assert not page.locator('#all-books-results img').count()
        page.locator('#all-books input[type=checkbox]').first.check()
        expect(page.locator('.desk-hit')).to_have_count(5)
        page.locator('#all-books input[type=checkbox]').last.check()
        expect(page.locator('.desk-hit')).to_have_count(4)
        search('(book.)',1)
        search('Пример',2)
        search('red book',1)
        page.click('.desk-hit')
        wait(page,'window.getSelection().toString().includes("red")')
        expect(page.locator('#reader-desktop-tabs [aria-selected=true]')).to_have_text('отрывок été')
        page.click('#reader-speak-selection')
        assert page.locator('#read-aloud textarea').input_value().split()==['red','book']
        page.keyboard.press('Escape')
        page.locator('#reader-page .reader-word').first.focus()
        page.click('#reader-settings-toggle')
        page.click('#reader-speech')
        page.locator('#read-aloud button').filter(has_text='Предложение').click()
        expect(page.locator('#read-aloud textarea')).to_have_value('The Book is open.')
        page.keyboard.press('Escape')
        page.click('#reader-settings-toggle')
        page.click('#reader-concordance')
        search('book',4)
        page.locator('#all-books input[type=checkbox]').last.uncheck()
        expect(page.locator('.desk-hit')).to_have_count(5)
        if os.environ.get('PLATINUM_DESK_SNAPSHOT'):
            page.screenshot(path=os.environ['PLATINUM_DESK_SNAPSHOT'])
        page.locator('.desk-hit').filter(has_text='page three').click()
        wait(page,'window.getSelection().toString()==="book"')
        expect(page.locator('#reader-desktop-tabs [aria-selected=true]')).to_have_text('Library')
        print('PASS literal and whole phrases, Cyrillic, case, 3 books, exact TXT and PDF locations, speech selection and no external network')


if __name__=='__main__':
    with TemporaryDirectory() as name,sync_playwright() as pw:
        run(pw,Path(name))
