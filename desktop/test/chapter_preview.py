"""Desktop 0.6 preview. Build with VITE_PLATINUM_NEXT=1, run as for smoke.py."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import fitz
from playwright.sync_api import sync_playwright,expect
from smoke import launch,ready,wait

intro = 'Chapter I\nA traveller 🌙 sat by the road.\n'
body = 'Chapter II\nThe ' + 'book '*8+'books. '+ 'Lantern '*5+'lanterns. River river rivers. Coin shadow.'
source = intro+body+'\nChapter III\nA silver feather.'

def snap(page, name):
    if out := os.getenv('PLATINUM_CHAPTER_SHOTS'):
        page.evaluate('document.fonts.ready')
        page.wait_for_timeout(300)
        page.screenshot(path=str(Path(out)/(name+'.png')))

def open_file(page, path):
    with page.expect_file_chooser() as picker:
        page.click('#reader-tab-open')
    picker.value.set_files(path)

def english(page):
    page.click('#reader-settings-toggle')
    page.check('#reader-english')
    page.click('#reader-settings-toggle')

def import_book(path):
    with ZipFile(path,'w') as archive:
        archive.writestr('mimetype','application/epub+zip')
        archive.writestr('META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        archive.writestr('package.opf','''<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Light at the shore</dc:title>
            <dc:creator>Test Writer</dc:creator><dc:language>en</dc:language></metadata>
            <manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>
            <item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest>
            <spine><itemref idref="a"/><itemref idref="b"/></spine></package>''')
        for part,title,words in [('a','Before the storm','A thin line divided the bright water from the dark sky.'),
           ('b','A lighthouse keeper','The keeper watched the storm from the lighthouse. The lantern lit up the narrow landing. '
           'He raised the lantern and looked across the harbour. The last fishing boat had found shelter. '
           'By morning, the harbour was calm again. A small boat carried letters across the bay.')]:
            archive.writestr(part+'.xhtml',f'<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>{title}</h1><p>{words}</p></body></html>')

def run(pw,profile):
    first=profile/'The last lantern.txt'
    first.write_text(source,encoding='utf-8')
    other=profile/'A river journey.txt'
    other.write_text('The river carried a lantern. A traveller opened a book.',encoding='utf-8')
    with launch(pw,profile) as (page,_,_):
        page.click('#desktop-folder');ready(page)
        page.locator('[data-pd-action=reader]:visible').first.click()
        page.wait_for_selector('#reader-tab-open',state='attached')
        with page.expect_file_chooser() as picker:
            page.locator('#reader-import').evaluate('(el)=>el.click()')
        picker.value.set_files(other)
        expect(page.locator('#reader-page')).to_contain_text('A traveller')
        english(page)
        open_file(page,first)
        expect(page.locator('#reader-page')).to_contain_text('Chapter III')
        english(page)
        page.click('#reader-focus')
        expect(page.locator('.reader-header')).to_be_hidden()
        snap(page,'focus')
        page.keyboard.press('Escape')
        expect(page.locator('#reader-prepare')).to_be_visible()
        page.click('#reader-prepare')
        expect(page.locator('#chapter-section')).to_have_value('1')
        expect(page.locator('.ch-share')).to_have_text('0%')
        expect(page.locator('.ch-forecast')).to_contain_text('Пример')
        for value,count in [('98',5),('95',4),('90',3)]:
            page.select_option('#chapter-goal',value)
            expect(page.locator('.ch-words article')).to_have_count(count)
        page.locator('.ch-controls button').first.click()
        expect(page.locator('.ch-share')).to_have_text('45%')
        expect(page.locator('.ch-layout aside')).to_contain_text('9 / 20')
        expect(page.locator('#chapter-create')).to_contain_text('2')
        expect(page.locator('.ch-change')).to_contain_text('0% → 45% (+45')
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview li')).to_have_count(3)
        expect(page.locator('.ch-overview-head strong')).to_contain_text('9 / 25')
        expect(page.locator('.ch-overview [aria-current]')).to_contain_text('Chapter I')
        second=page.locator('.ch-overview [data-section="1"]')
        expect(second).to_contain_text('новых 2')
        page.select_option('#chapter-goal','95')
        expect(second).to_contain_text('новых 3')
        snap(page,'chapters')
        page.set_viewport_size({'width':320,'height':640})
        wait(page,'[document.querySelector("#chapter-plan"),document.querySelector(".ch-body")].every(e=>e.scrollWidth<=e.clientWidth+1)')
        page.set_viewport_size({'width':1280,'height':832})
        page.select_option('#chapter-goal','90')
        second.click()
        expect(page.locator('#chapter-section')).to_have_value('1')
        expect(page.locator('.ch-share')).to_have_text('45%')
        page.locator('.ch-controls button[aria-expanded]').first.click()
        expect(page.locator('.ch-example p')).to_contain_text('river carried a lantern')
        snap(page,'other-books')
        page.locator('.ch-words article').first.get_by_text('Пропустить',exact=True).click()
        expect(page.locator('.ch-forecast')).to_contain_text('верните пропущенные')
        page.click('#chapter-overview')
        expect(second).to_contain_text('Верните пропущенные')
        second.click()
        page.select_option('#chapter-filter','skip')
        page.locator('.ch-words article').first.get_by_text('Вернуть',exact=True).click()
        page.select_option('#chapter-filter','plan')
        page.click('.ch-pace summary')
        page.fill('#chapter-speed','1')
        expect(page.locator('.ch-forecast')).to_contain_text('2 дн.')
        for width,height in [(320,640),(760,560),(1280,832)]:
            page.set_viewport_size({'width':width,'height':height})
            wait(page,'[document.querySelector("#chapter-plan"),document.querySelector(".ch-body")].every(e=>e.scrollWidth<=e.clientWidth+1)')
            snap(page,'chapter-'+str(width))
        page.click('#chapter-route')
        expect(page.locator('.ch-path li')).to_have_count(2)
        snap(page,'route')
        assert page.evaluate('JSON.parse(localStorage.getItem("reader-known-v1:en"))')==['book']
        page.click('#chapter-chapter')
        page.click('#chapter-create')
        expect(page.locator('#book-count')).to_have_value('2')
        page.check('#book-translation')
        page.check('#book-definition')
        page.click('#book-preview')
        expect(page.locator('#book-cards textarea')).to_have_count(2)
        assert 'WordNet' in page.locator('#book-cards textarea').last.input_value()
        page.click('#book-submit')
        page.wait_for_selector('.pd-flash-word')
        saved=page.evaluate('JSON.parse(localStorage.getItem("flashcards-v1"))')
        assert [c['front'] for c in saved]==['lantern','river']
        for c in saved:
            offset=source.index(c['heading'])
            assert c['entryId']==len(source[:offset].encode('utf-16-le'))//2
        page.click('.pd-flash-face')
        page.click('[data-rating=good]')
        wait(page,'JSON.parse(localStorage.getItem("flashcards-v1")).some(c=>c.reviews===1)')
        print('PASS TXT next chapter, coverage goals, quote across books, skip/restore, pace, path, dictionary cards, UTF-16 offsets and grading')
    with launch(pw,profile) as (page,_,_):
        page.click('#pd-launcher [data-pd-action=reader]')
        page.click('#reader-prepare')
        page.select_option('#chapter-goal','90')
        expect(page.locator('.ch-share')).to_have_text('45%')
        expect(page.locator('#chapter-create')).to_be_hidden()
        expect(page.locator('#chapter-review')).to_be_visible()
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview [data-section="1"]')).to_contain_text('новых 0 / в карточках 2')
        page.locator('.ch-overview [data-section="1"]').click()
        saved=page.evaluate('localStorage.getItem("flashcards-v1")')
        page.click('#chapter-review')
        page.wait_for_selector('.pd-flash-word')
        page.keyboard.press('Escape')
        wait(page,'!document.querySelector("dialog[open]")')
        assert saved==page.evaluate('localStorage.getItem("flashcards-v1")')
        print('PASS no duplicate deck after restart and ungraded review')
        path=profile/'Lighthouse.epub'
        import_book(path)
        open_file(page,path)
        expect(page.locator('#reader-page')).to_contain_text('bright water')
        page.click('#reader-prepare')
        expect(page.locator('#chapter-section')).to_have_value('1')
        expect(page.locator('.ch-words')).to_contain_text('lantern')
        snap(page,'epub')
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview li')).to_have_count(2)
        page.locator('.ch-overview [data-section="1"]').click()
        expect(page.locator('#chapter-section')).to_have_value('1')
        page.click('#chapter-read')
        expect(page.locator('#reader-page')).to_contain_text('narrow landing')
        page.click('#reader-shelf-open')
        page.locator('.shelf-finish[aria-label*="Light at the shore"]').first.click()
        page.click('#reader-shelf-close')
        page.click('#reader-prepare')
        page.click('#chapter-authors')
        page.click('.ch-map summary')
        expect(page.locator('.ch-map')).to_contain_text('Test Writer')
        expect(page.locator('.ch-map button')).to_have_text('Light at the shore')
        page.click('#chapter-close')
        page.click('#reader-prepare')
        page.select_option('#chapter-section','0')
        page.select_option('#chapter-section','1')
        expect(page.locator('.ch-words')).to_contain_text('lantern')
        expect(page.locator('.ch-words')).not_to_contain_text('bright water')
        page.click('#chapter-close')
        print('PASS EPUB automatic next chapter, navigation and finished author map')
        path=profile/'Paper.pdf'
        with fitz.open() as pdf:
            for i,text in enumerate(['A shining silver feather.','The moon above the quiet village.','']):
                pdf.new_page().insert_text((50,64),text)
            pdf.save(path)
        open_file(page,path)
        page.wait_for_selector('#reader-pdf-original canvas')
        english(page)
        page.click('#reader-prepare')
        expect(page.locator('#chapter-section')).to_have_value('1')
        expect(page.locator('.ch-words')).to_contain_text('village')
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview-head + p')).to_contain_text('2 / 3')
        expect(page.locator('.ch-overview [data-section="2"]')).to_contain_text('Нет текстового слоя')
        page.locator('.ch-overview [data-section="2"]').click()
        expect(page.locator('.ch-status')).to_contain_text('текстового слоя')
        page.select_option('#chapter-section','all')
        expect(page.locator('.ch-words')).to_contain_text('village')
        page.click('#chapter-close')
        page.evaluate('localStorage.setItem("pd-lang","en")')
        print('PASS Next PDF page, blank page, whole book')
    with launch(pw,profile) as (page,_,_):
        page.click('#pd-launcher [data-pd-action=reader]')
        page.click('#reader-prepare')
        expect(page.locator('#chapter-plan-title')).to_have_text('Prepare to read')
        expect(page.locator('.ch-words')).to_contain_text('village')
        snap(page,'english')
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview-head')).to_contain_text('Known across the book')
        page.locator('.ch-overview-head button').click()
        expect(page.locator('#chapter-section')).to_have_value('all')
        page.click('#chapter-history')
        expect(page.locator('.ch-chart meter')).to_have_count(12)
        expect(page.locator('.ch-days time')).to_have_count(28)
        snap(page,'history')
        print('PASS English, 28-day map and 12-month vocabulary history')
        page.click('#chapter-close')
        long=profile/'Crossing.txt'
        long.write_text(''.join(f'Chapter {i}\n'+('Book river lantern. '*25)+'\n' for i in range(1,34)),encoding='utf-8')
        open_file(page,long)
        expect(page.locator('#reader-page')).to_contain_text('Chapter 33')
        english(page)
        page.click('#reader-prepare')
        page.click('#chapter-overview')
        expect(page.locator('.ch-overview li')).to_have_count(30)
        page.locator('.ch-pager button').last.click()
        expect(page.locator('.ch-overview li')).to_have_count(3)
        page.locator('.ch-overview [data-section="31"]').click()
        expect(page.locator('#chapter-section')).to_have_value('31')
        expect(page.locator('.ch-share')).to_have_text('33.3%')
        page.click('#chapter-route')
        expect(page.locator('.ch-path')).to_contain_text('Known in excerpts')
        print('PASS paged chapter overview and distributed long TXT recommendation')

if __name__=='__main__':
    with TemporaryDirectory() as root,sync_playwright() as pw:
        run(pw,Path(root))
