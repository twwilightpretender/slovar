"""Desktop vocabulary plan, card selection, TXT/PDF highlighting and citation integrity."""
import os
from pathlib import Path
import signal
from tempfile import TemporaryDirectory

import fitz
from playwright.sync_api import expect, sync_playwright
from smoke import launch, wait

text = "The " + "book " * 8 + "books. " + "Lantern " * 5 + "lanterns. River river rivers. Coin shadow."
highlights = 'CSS.highlights.get("reader-review-words")'
metrics = '#study-coverage .study-metrics strong'


def snapshot(page, name):
    if path := os.environ.get('PLATINUM_VOCAB_PREVIEW'):
        page.screenshot(path=str(Path(path) / (name + '.png')))


def check(pw, profile):
    source = profile / 'отрывок été.txt'
    source.write_text(text, encoding='utf-8')
    with launch(pw, profile) as (page, _, process):
        page.click('#desktop-skip')
        process.send_signal(signal.SIGUSR2)
        expect(page.locator('#reader-page')).to_have_text(text)
        page.click('#reader-settings-toggle')
        page.check('#reader-english')
        page.check('#reader-highlight-study')
        page.click('#reader-coverage')
        page.select_option('#coverage-language', 'en')
        page.click('#coverage-picks')
        expect(page.locator(metrics)).to_have_text(['0%', '0%', '100%'])
        page.fill('#study-words input', 'book')
        page.click('#study-words summary')
        page.click('.study-known')
        expect(page.locator(metrics)).to_have_text(['45%', '0%', '55%'])
        # A filter on the regular suggestion list must not affect the whole-text goal.
        page.click('#study-coverage button:text-is("90%")')
        expect(page.locator('#study-goal-deck')).to_have_text('Набор по цели · 2')
        page.fill('#study-words input', '')
        snapshot(page, 'plan')
        page.click('#study-goal-deck')
        expect(page.locator('#book-count')).to_have_value('2')
        expect(page.locator('.book-sample')).to_have_text('lantern · river')
        page.click('#book-preview')
        expect(page.locator('#book-cards textarea')).to_have_count(2)
        page.click('#book-submit')
        page.wait_for_selector('.pd-flash-word')
        saved = page.evaluate('JSON.parse(localStorage.getItem("flashcards-v1"))')
        assert [row['front'] for row in saved] == ['lantern', 'river']
        assert all(text[row['entryId']:].lower().startswith(row['front']) for row in saved)
        print('PASS 20 occurrences, 9 marked, goal 90%, exactly 2 new cards')

    with launch(pw, profile) as (page, _, _process):
        page.click('#pd-launcher [data-pd-action=reader]')
        wait(page, highlights + '?.size===9')
        assert page.locator('#reader-page').text_content() == text
        snapshot(page, 'highlight')
        page.click('#reader-settings-toggle')
        page.check('#reader-french')
        wait(page, '!' + highlights)
        page.check('#reader-english')
        wait(page, highlights + '?.size===9')
        page.click('#reader-coverage')
        page.click('#coverage-picks')
        expect(page.locator(metrics)).to_have_text(['45%', '45%', '10%'])
        page.click('#study-coverage button:text-is("90%")')
        expect(page.locator('#study-goal-deck')).to_be_hidden()
        page.click('#coverage-close')
        page.evaluate("""() => {
            const node = [...document.querySelectorAll('.reader-word')]
                .find(w => w.textContent === 'lanterns').firstChild;
            getSelection().setBaseAndExtent(node,0,node,node.length);
        }""")
        assert page.evaluate('getSelection().toString()') == 'lanterns'
        page.locator('.reader-research').get_by_text('Сохранить цитату', exact=True).click()
        page.fill('#desktop-text-value', 'Точная цитата')
        page.click('#desktop-text-dialog button[type=submit]')
        wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
        wait(page, highlights + '?.size===9')
        assert page.locator('#reader-page').text_content() == source.read_text(encoding='utf-8')
        page.click('.reader-notes-head button:last-child')
        print('PASS preferences, language change, no duplicates, lemma groups and exact citation')

        pdf = profile / 'river.pdf'
        with fitz.open() as doc:
            doc.new_page().insert_text((32, 60), 'River and lanterns. Books.')
            doc.save(pdf)
        original = pdf.read_bytes()
        with page.expect_file_chooser() as picker:
            page.click('#reader-tab-open')
        picker.value.set_files(pdf)
        page.wait_for_selector('#reader-pdf-original [data-pdf-item]')
        page.click('#reader-settings-toggle')
        page.check('#reader-english')
        wait(page, highlights + '?.size===2')
        assert page.evaluate('[...' + highlights + '].every(r => r.startContainer.parentNode.hasAttribute("data-pdf-item"))')
        page.click('#reader-pdf-plus')
        wait(page, highlights + '?.size===2')
        page.click('#reader-settings-toggle')
        page.click('#reader-book-tools')
        page.locator('.reader-book-tabs').get_by_text('Закладки', exact=True).click()
        add = page.locator('.reader-book-dialog-body').get_by_text('Добавить закладку в текущем месте', exact=True)
        add.click()
        page.press('#desktop-text-value', 'Escape')
        expect(page.locator('.reader-book-mark')).to_have_count(0)
        add.click()
        page.fill('#desktop-text-value', 'Река и фонарь')
        page.press('#desktop-text-value', 'Enter')
        expect(page.locator('.reader-book-mark strong')).to_have_text('Река и фонарь')
        page.click('.reader-book-mark .reader-book-result')
        wait(page, highlights + '?.size===2')
        page.click('#reader-settings-toggle')
        page.uncheck('#reader-highlight-study')
        wait(page, '!' + highlights)
        assert pdf.read_bytes() == original
        print('PASS PDF ranges, zoom, cancel/save bookmark, clean toggle, original unchanged')


if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        check(pw, Path(name))
