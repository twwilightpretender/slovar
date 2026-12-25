"""Export real filtered card lists, verify SQLite/TSV and optionally run Anki's own importer."""
import json
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from smoke import launch, wait


def verify_engine(path, count):
    # Opt in via PLATINUM_ANKI_TEST=1 with the Python package anki installed.
    if not os.environ.get('PLATINUM_ANKI_TEST'):
        return
    from anki.lang import set_lang
    from anki.collection import Collection, ImportAnkiPackageRequest, ImportCsvRequest
    set_lang('en_US')
    with TemporaryDirectory() as temp:
        col = Collection(str(Path(temp) / 'collection.anki2'))
        try:
            for i in range(2):
                if path.suffix == '.apkg':
                    req = ImportAnkiPackageRequest(package_path=str(path))
                    result = col.import_anki_package(req)
                else:
                    meta = col.get_csv_metadata(str(path), None)
                    assert meta.is_html and meta.guid_column == 1 and meta.deck_column == 2
                    result = col.import_csv(ImportCsvRequest(path=str(path), metadata=meta))
                assert result.log.found_notes == count
                assert len(result.log.duplicate if i else result.log.new) == count
                assert col.card_count() == col.note_count() == count
                assert col.db.scalar('select count(*) from cards where type=0') == count
                for cid in col.find_cards(''):
                    answer = col.get_card(cid).answer()
                    assert 'The book' in answer and '<img src=x>' not in answer and '[sound:' not in answer
            print(path.suffix, 'Anki imported all cards twice without duplicates')
        finally:
            col.close()


def run(pw, profile):
    cards = []
    for i, deck in enumerate(['Этюды', 'Этюды', 'Other']):
        cards.append(dict(id='00000000-0000-4000-8000-00000000000' + str(i),
                          sourceId='slovar:manual:en', sourceName='Private local title',
                          heading='Private reference', front='book' if i < 2 else 'books',
                          back='книга\t' + str(i) + '\n\nThe book & <img src=x> [sound:foo] {{Back}}',
                          deck=deck, createdAt=1, due=1, interval=0, reviews=0))
    with launch(pw, profile) as (page, _, _):
        page.click('#desktop-skip')
        page.evaluate("cards=>localStorage.setItem('flashcards-v1',JSON.stringify(cards))", cards)
        page.click('#pd-launcher [data-pd-action=cards]')
        page.click('.pd-study-nav [data-page=browse]')
        page.click('.pd-anki-toggle')
        assert page.locator('.pd-anki strong').inner_text().endswith('3')
        page.context.browser.new_browser_cdp_session().send('Browser.setDownloadBehavior', {'behavior': 'default'})
        page.click('.pd-anki-tsv')
        for _ in range(100):
            files = list(profile.glob('*.tsv'))
            if files and files[0].stat().st_size:
                break
            page.wait_for_timeout(100)
        tsv, = files
        lines = tsv.read_text(encoding='utf-8').splitlines()
        data = [line.split('\t') for line in lines if not line.startswith('#')]
        assert len(data) == 3 and all(len(row) == 4 for row in data)
        assert len({row[0] for row in data}) == 3
        assert 'Private' not in tsv.read_text(encoding='utf-8')
        page.click('.pd-deck-picker summary')
        page.click('.pd-deck-option[data-deck-value="Этюды"]')
        page.fill('.pd-browse input[type=search]', 'книга')
        page.click('.pd-anki-toggle')
        assert page.locator('.pd-anki strong').inner_text().endswith('2')
        if os.environ.get('PLATINUM_ANKI_SCREENSHOT'):
            page.screenshot(path=os.environ['PLATINUM_ANKI_SCREENSHOT'])
        page.click('.pd-anki-save')
        wait(page, "document.querySelector('.pd-anki-status').textContent.includes('Готово')")
        apkg, = profile.glob('*.apkg')
        with ZipFile(apkg) as z:
            assert not z.testzip() and sorted(z.namelist()) == ['collection.anki2', 'media']
            assert json.loads(z.read('media')) == {}
            source = z.read('collection.anki2')
            assert b'Private' not in source
            with sqlite3.connect(':memory:') as db:
                db.deserialize(source)
                assert db.execute('pragma integrity_check').fetchone() == ('ok',)
                assert db.execute('select count(*) from revlog').fetchone() == (0,)
                assert db.execute('select count(*) from cards where type=0').fetchone() == (2,)
                notes = db.execute('select guid, flds from notes').fetchall()
                expected = {r[0]: '\x1f'.join(r[2:]) for r in data if r[1] == 'Platinum::Этюды'}
                assert dict(notes) == expected
                assert all('<img' not in f and '[sound:' not in f and '<br><br>The book' in f for _, f in notes)
        page.fill('.pd-browse input[type=search]', '0')
        page.click('.pd-anki-toggle')
        assert page.locator('.pd-anki strong').inner_text().endswith('1')
        assert page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))") == cards
        print('TSV all sets, APKG selected deck, search filter, safe markup and unchanged profile')
    verify_engine(apkg, 2)
    verify_engine(tsv, 3)


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        run(pw, Path(folder))
