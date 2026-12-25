"""Desktop tab and OCR regression. Run as for smoke.py with Platinum-Start."""
import signal
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from playwright.sync_api import expect, sync_playwright
from smoke import launch, ready, wait

tabs = '#reader-desktop-tabs [role=tab]'
active = tabs + '[aria-selected=true]'


def scan(path, pages):
    # Every page contains a raster image and no fonts or selectable text.
    font = fitz.Font('cjk')  # Bundled Unicode font, including Cyrillic.
    with fitz.open() as out:
        for lines in pages:
            with fitz.open() as page_text:
                sheet = page_text.new_page(width=425, height=550)
                writer = fitz.TextWriter(sheet.rect)
                for i, line in enumerate(lines):
                    writer.append((37, 110 + 35 * i), line, font=font, fontsize=22)
                writer.write_text(sheet)
                image = sheet.get_pixmap(dpi=240)
            page = out.new_page(width=425, height=550)
            page.insert_image(page.rect, pixmap=image)
        out.save(path, deflate=True)
    with fitz.open(path) as check:
        assert all(not page.get_text() for page in check)


def check_languages(page, profile):
    samples = [
        ('rus', 'Откройте книгу и читайте.', 'Наш дом у реки.', 'книгу'),
        ('deu', 'Die Wiese ist grün.', 'Ein Buch auf dem Tisch.', 'Buch'),
        ('fra', 'La rivière est claire.', 'Un livre sur la table.', 'livre'),
        ('rus+eng', 'Наш дом у реки.', 'The book on the shelf.', 'book'),
    ]
    path = profile / 'Языки.pdf'
    scan(path, [(first, second) for _, first, second, _ in samples])
    with page.expect_file_chooser() as picker:
        page.click('#reader-tab-open')
    picker.value.set_files(path)
    expect(page.locator(active)).to_have_text('Языки')
    for n, (model, _, _, word) in enumerate(samples, 1):
        page.click('#reader-ocr')
        page.select_option('#reader-ocr-language', model)
        page.fill('#reader-ocr-from', str(n))
        page.fill('#reader-ocr-to', str(n))
        page.click('#reader-ocr-start')
        wait(page, 'document.querySelector("#reader-ocr-stop").hidden', 60000)
        assert page.is_visible('#reader-ocr-result'), page.inner_text('#reader-ocr-status')
        result = page.input_value('#reader-ocr-result')
        assert word in result, result
        if model == 'rus+eng':
            assert 'реки' in result, result
        page.click('#reader-ocr-close')
        print('OCR', model, word)


def run(pw, profile):
    text = profile / 'отрывок été.txt'
    text.write_text('The yellow bird and the silver key.\n' * 70, encoding='utf-8')
    source = profile / 'Скан книги.pdf'
    scan(source, [
        ('A blue book on the shelf.', 'This page is a scan.'),
        ('One bright morning.', 'A child reads a story.'),
    ])
    raw = source.read_bytes()
    with launch(pw, profile) as (page, _, process):
        page.click('#desktop-folder')
        ready(page)
        process.send_signal(signal.SIGUSR2)
        expect(page.locator(active)).to_have_text('отрывок été')
        page.locator('#reader-page').evaluate('el=>el.scrollTop=721')
        with page.expect_file_chooser() as picker:
            page.click('#reader-tab-open')
        picker.value.set_files(source)
        expect(page.locator(tabs)).to_have_count(2)
        expect(page.locator(active)).to_have_text('Скан книги')
        page.wait_for_selector('#reader-pdf-original canvas')
        page.locator('.reader-book-nav > button').last.click()
        expect(page.locator('.reader-book-nav > span')).to_have_text('2 / 2')
        expect(page.locator(tabs)).to_have_count(2)
        page.wait_for_selector('#reader-pdf-original canvas')
        page.keyboard.press('Control+Shift+Tab')
        expect(page.locator(active)).to_have_text('отрывок été')
        assert abs(page.locator('#reader-page').evaluate('el=>el.scrollTop') - 721) < 2
        page.locator(active).press('ArrowRight')
        expect(page.locator(active)).to_have_text('Скан книги')
        expect(page.locator('.reader-book-nav > span')).to_have_text('2 / 2')
        print('Two book tabs, independent positions, keyboard switching')
    with launch(pw, profile) as (page, _, process):
        ready(page)
        page.click('#pd-launcher [data-pd-action=reader]')
        expect(page.locator(tabs)).to_have_count(2)
        expect(page.locator(active)).to_have_text('Скан книги')
        expect(page.locator('.reader-book-nav > span')).to_have_text('2 / 2')
        page.locator(tabs).first.click()
        assert abs(page.locator('#reader-page').evaluate('el=>el.scrollTop') - 721) < 2
        page.locator(active + ' + button').click()
        expect(page.locator(tabs)).to_have_count(1)
        expect(page.locator(active)).to_have_text('Скан книги')
        assert any('отрывок' in s for s in page.locator('#reader-document option').all_text_contents())
        assert source.read_bytes() == raw
        print('Restart restored tabs and positions. Closing a tab kept the book.')
        page.click('#reader-ocr')
        expect(page.locator('#reader-ocr-from')).to_have_value('2')
        expect(page.locator('#reader-ocr-to')).to_have_value('2')
        page.fill('#reader-ocr-to', '1')
        page.click('#reader-ocr-start')
        expect(page.locator('#reader-ocr-status')).to_contain_text('Последняя страница')
        page.fill('#reader-ocr-from', '1')
        page.fill('#reader-ocr-to', '2')
        page.click('#reader-ocr-start')
        page.click('#reader-ocr-stop')
        expect(page.locator('#reader-ocr-status')).to_contain_text('остановлено')
        page.click('#reader-ocr-start')
        wait(page, 'document.querySelector("#reader-ocr-stop").hidden', 60000)
        assert page.is_visible('#reader-ocr-result'), page.inner_text('#reader-ocr-status')
        result = page.input_value('#reader-ocr-result')
        assert 'blue book' in result and 'bright morning' in result, result
        print('Recognition of two scanned pages from pixels only')
        result += '\nChecked.'
        page.fill('#reader-ocr-result', result)
        cdp = page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior', {'behavior': 'default'})
        page.click('#reader-ocr-download')
        for _ in range(100):
            copies = list(profile.glob('*OCR*.txt'))
            if copies and copies[0].read_text(encoding='utf-8') == result:
                break
            page.wait_for_timeout(100)
        [saved] = profile.glob('*OCR*.txt')
        assert saved.read_text(encoding='utf-8') == result
        page.click('#reader-ocr-open')
        expect(page.locator(active)).to_contain_text('OCR 1–2')
        expect(page.locator('#reader-text')).to_have_value(result)
        page.locator('#reader-page .reader-word').filter(has_text='book').first.click()
        page.wait_for_selector('#out .card .body')
        wait(page, '[...document.querySelectorAll("#out .card .body")].some(n=>n.shadowRoot?.textContent.normalize("NFD").replaceAll("́","").includes("книг"))')
        print('Corrected OCR text, TXT download, dictionary lookup')
    with launch(pw, profile) as (page, _, process):
        ready(page)
        page.click('#pd-launcher [data-pd-action=reader]')
        expect(page.locator(tabs)).to_have_count(2)
        expect(page.locator(active)).to_contain_text('OCR 1–2')
        expect(page.locator('#reader-text')).to_have_value(result)
        page.locator(tabs).first.click()
        expect(page.locator('.reader-book-nav > span')).to_have_text('2 / 2')
        expect(page.locator('#reader-text')).to_have_value('')
        assert source.read_bytes() == raw
        print('Separate OCR text and original PDF both survived restart')
        check_languages(page, profile)


if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw, Path(name))
