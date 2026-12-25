"""xvfb-run -a python3 desktop/test/lesson.py /path/to/Platinum-Start

Exercise the desktop renderer and native download path with disposable
Electron profiles. No dictionary connection or fabricated backup is needed.
"""
import json
import signal
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from playwright.sync_api import sync_playwright

from smoke import launch, wait


def reviewed_card(page):
    [card] = page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))")
    [[key, created, reviews, memory]] = page.evaluate(
        "JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1'))")
    assert (key, created, reviews) == (card['id'], card['createdAt'], 1)
    assert card['front'] == 'sparrow' and card['reviews'] == reviews
    assert card['back'] == 'воробей\n\nA sparrow landed on the snowy sill.'
    assert card['due'] > created and memory
    return dict(card, memory=memory)


def first_lesson(page):
    page.click('#desktop-example')
    page.click('[data-word=sparrow]')
    assert page.inner_text('.dw-gloss') == 'воробей'
    page.click('#desktop-make-card')
    page.click('#desktop-study')
    assert page.inner_text('.pd-flash-word') == 'sparrow'
    page.click('.pd-flash-face')
    assert page.inner_text('.pd-flash-answer') == 'воробей'
    page.click('[data-rating=good]')
    page.wait_for_selector('.pd-finished')
    return reviewed_card(page)


def export_to_disk(page, profile, expected):
    # Playwright's CDP connection must let Electron handle the save dialog.
    cdp = page.context.browser.new_browser_cdp_session()
    cdp.send('Browser.setDownloadBehavior', {'behavior': 'default'})
    page.click('#pd-launcher .pd-progress-button')
    page.click('#pd-collection details summary')
    page.locator('#pd-collection').get_by_role('button', name='Скачать копию').click()
    deadline = monotonic() + 10
    while monotonic() < deadline:
        for path in profile.glob('Platinum-study-*.json'):
            try:
                data = json.loads(path.read_text(encoding='utf-8'))
            except json.JSONDecodeError:
                continue  # The native save may still be writing.
            assert data['format'] == 'platinum-study' and data['version'] == 1
            assert data['cards'] == [expected]
            return path
        page.wait_for_timeout(100)
    raise AssertionError('The native download did not create a complete study backup')


def import_from_disk(page, path, expected):
    assert page.evaluate("localStorage.getItem('flashcards-v1')") is None
    page.click('#desktop-transfer')
    transfer = page.locator('#desktop-study-transfer')
    choose = transfer.locator('input[type=file]')
    confirm = transfer.get_by_role('button', name='Добавить новые')
    choose.set_input_files(path)
    confirm.click()
    assert reviewed_card(page) == expected
    choose.set_input_files(path)
    wait(page, "document.querySelector('#desktop-study-transfer [role=status]').textContent.includes('Уже есть — 1')")
    assert not confirm.is_visible() and reviewed_card(page) == expected


def open_from_native_menu(page, process, profile):
    # boot.cjs invokes File → Open and chooses this local text fixture.
    (profile / 'отрывок été.txt').write_text('The bird arrived.', encoding='utf-8')
    process.send_signal(signal.SIGUSR2)
    wait(page, "document.querySelector('#reader-text').value === 'The bird arrived.'")
    assert not page.locator('dialog[open]').count(), 'An overlay is blocking the book'


def run(pw, source, target):
    with launch(pw, source) as (page, _, process):
        card = first_lesson(page)
        open_from_native_menu(page, process, source)
        print('First lesson completed offline, native book visible from lesson')
    with launch(pw, source) as (page, _, _):
        page.wait_for_selector('#pd-launcher[open]')
        assert not page.is_visible('#desktop-welcome[open]')
        assert reviewed_card(page) == card
        path = export_to_disk(page, source, card)
        print('Review and FSRS survived restart, JSON saved to disk')
    with launch(pw, target) as (page, _, _):
        import_from_disk(page, path, card)
        print('Imported into a clean profile, repeat import preserved progress')
    with launch(pw, target) as (page, _, process):
        page.wait_for_selector('#pd-launcher[open]')
        page.click('#pd-launcher [data-pd-action=settings]')
        page.wait_for_selector('#settings[open]')
        open_from_native_menu(page, process, target)
        assert reviewed_card(page) == card
        print('Transferred card and FSRS persisted after restart, native book visible from settings')


if __name__ == '__main__':
    with TemporaryDirectory() as source, TemporaryDirectory() as target, sync_playwright() as pw:
        run(pw, Path(source), Path(target))
