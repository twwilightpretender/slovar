"""Cross-check actual reader notes, native exports and background/explicit checks."""
import os
from pathlib import Path
import signal
import tempfile
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect
import smoke
from smoke import launch, wait


def run(pw, root):
    folder = root/'dicts'
    folder.mkdir()
    smoke.folder = folder
    for name in ['River', 'Bank']:
        (folder/(name+'.gls')).write_text('### Glossary title: Launch test\n### Glossary section:\n\nplatinaaa\nNinth entry\n\n', encoding='utf-8')
    source = root/'отрывок été.txt'
    twin = root/'Река.txt'
    source.write_text('The river runs into the sea.', encoding='utf-8')
    twin.write_text('The river runs  into the sea.', encoding='utf-8')
    with launch(pw, root) as (page, _, process):
        def photo(name):
            if os.environ.get('PLATINUM_SHOTS'):
                page.screenshot(path=str(Path(os.environ['PLATINUM_SHOTS'])/(name+'.png')))
        page.click('#desktop-folder')
        wait(page, 'window.__dbg.state.status.filter(s=>s.s==="ready").length===2')
        process.send_signal(signal.SIGUSR2)
        page.wait_for_selector('#reader-page .reader-word')
        page.evaluate("""() => {
            const node = [...document.querySelectorAll('.reader-word')]
                .find(w => w.textContent === 'river').firstChild;
            getSelection().setBaseAndExtent(node,0,node,node.length);
        }""")
        page.locator('.reader-research').get_by_text('Сохранить цитату', exact=True).click()
        page.fill('#desktop-text-value', 'Течение [[link]] <img>')
        page.click('#desktop-text-dialog button[type=submit]')
        wait(page, 'CSS.highlights.get("reader-citations")?.size===1')
        page.click('#reader-obsidian')
        page.click('#vault-zip')
        expect(page.locator('#pd-vault .pt-feedback')).to_contain_text('.zip')
        with ZipFile(next(root.glob('Platinum Notes *.zip'))) as archive:
            assert not archive.testzip() and len(archive.namelist()) == 2
            index = archive.read('Platinum Index.md').decode()
            book = next(n for n in archive.namelist() if n != 'Platinum Index.md')
            contents = archive.read(book).decode()
            assert '[['+book[:-3]+'|' in index and 'отрывок été' in contents
            assert 'Течение' in contents and '> river' in contents and '^pd-' in contents
            assert '[[link]]' not in contents and '<img>' not in contents
        page.click('#vault-folder')
        expect(page.locator('#pd-vault .pt-feedback')).to_contain_text(' - ')
        assert next(folder.glob('Platinum Notes */'+book)).read_text(encoding='utf-8') == contents
        print('PASS reader quote, Obsidian ZIP and vault with linked UTF-8 notes')
        photo('vault')
        page.keyboard.press('Escape')
        with page.expect_file_chooser() as picker:
            page.click('#reader-tab-open')
        picker.value.set_files(str(twin))
        wait(page, 'localStorage.getItem("reader-library-v1").includes("Река")')
        cards = [dict(id='00000000-0000-4000-8000-00000000000'+str(i), sourceId='slovar:manual:en',
                      sourceName='English', heading='book', front='book', back='книга', deck=deck,
                      createdAt=1, due=1, interval=0, reviews=0) for i, deck in enumerate(['Чтение', 'Поездки'])]
        page.evaluate("""cards=>{
            localStorage.setItem('flashcards-v1',JSON.stringify(cards));
            window.dispatchEvent(new Event('platinum-study-saved'));
        }""", cards)
        wait(page, 'document.querySelectorAll("#pd-inspect .pt-match").length===3')
        page.evaluate('document.getElementById("desktop-check-data").click()')
        page.click('#audit-full')
        expect(page.locator('#pd-inspect .pt-feedback')).to_contain_text('Полная проверка')
        for kind in ['books','dictionaries','cards']:
            expect(page.locator(f'#pd-inspect [data-kind={kind}] .pt-match')).to_have_count(1)
        expect(page.locator('#pd-inspect [data-kind=warning]')).to_have_count(0)
        assert page.evaluate('JSON.parse(localStorage.getItem("flashcards-v1"))') == cards
        photo('integrity')
        print('PASS automatic and full match groups for books, cards, dictionaries, no data changed')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        run(pw, Path(work))
