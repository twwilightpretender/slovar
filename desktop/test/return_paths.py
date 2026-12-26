"""Return paths reported during the Windows desktop review, in clean profiles.

Run under Xvfb with the Platinum-Start directory as the first argument.
"""
import json
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from smoke import launch, ready, wait


def welcome(page):
    page.click('#desktop-example')
    page.click('#desktop-back')
    expect(page.locator('#desktop-language')).to_be_visible()
    with page.expect_navigation():
        page.click('#desktop-language')
    expect(page.locator('#desktop-heading')).to_have_text('Where to start?')
    page.click('#desktop-skip')
    page.set_viewport_size({'width': 800, 'height': 540})
    page.click('#pd-launcher [data-pd-action=linguistics]')
    wait(page, 'document.querySelector(".pd-mobile").inert')
    page.click('#fr-panel [data-workspace-action=library]')
    page.click('.library-close')
    page.set_viewport_size({'width': 1200, 'height': 780})
    page.click('#brand-home')
    page.click('#pd-launcher [data-pd-action=search]')
    page.click('#pick-starter')
    ready(page)
    page.click('.pd-scope')
    page.click('.pd-scope-head button:last-child')
    page.click('.pd-scope')
    page.fill('#q', 'book')
    page.press('#q', 'Enter')
    page.click('#enable-search')
    page.wait_for_selector('#out .card .body')
    assert page.input_value('#q') == 'book'


def lesson(page):
    page.click('#desktop-editions')
    page.click('.pt-edition[data-id=en-01]')
    page.click('#edition-start')
    for rating in ('again', 'good'):
        page.click('.pd-flash-face')
        page.click(f'[data-rating={rating}]')
    checkpoint = "JSON.parse(localStorage.getItem('study-round-v1')).round"
    saved = page.evaluate(checkpoint)
    assert saved['answered'] == 2 and len(saved['missed']) == 1
    page.click('.pd-card-top button:first-child')
    page.click('[data-page=browse]')
    field = page.locator('.pd-browse input[type=search]')
    field.fill('ручей')
    expect(page.locator('.pd-word-row')).to_have_count(2)
    page.locator('.pd-word-row').first.click()
    page.click('.pd-card-top button:first-child')
    expect(field).to_have_value('ручей')
    field.fill('xyznosuch')
    field.press('Escape')
    expect(field).to_have_value('')
    expect(page.locator('.pd-word-row')).to_have_count(10)
    page.click('.pd-exit')
    page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-01'}}))")
    page.click('#edition-start')
    page.wait_for_selector('.pd-flash-word')
    assert page.evaluate(checkpoint) == saved


def book(page):
    page.click('#reader-settings-toggle')
    page.click('#reader-coverage')
    expect(page.locator('#coverage-language')).to_have_value('en')
    page.select_option('#coverage-language', 'fr')
    page.select_option('#coverage-language', 'en')
    page.click('#coverage-picks')
    page.click('.study-create-set')
    page.fill('#book-count', '2')
    page.click('#book-preview')
    backs = page.locator('#book-cards textarea')
    checks = page.locator('#book-cards fieldset+fieldset section input')
    backs.first.fill('Ручной перевод')
    checks.nth(1).uncheck()
    page.get_by_role('button', name='К настройкам', exact=True).click()
    page.fill('#book-deck', 'Новый набор')
    page.click('#book-preview')
    expect(backs.first).to_have_value('Ручной перевод')
    expect(checks.nth(1)).not_to_be_checked()
    page.click('#book-submit')
    page.wait_for_selector('.pd-flash-word')
    cards = json.loads(page.evaluate("localStorage.getItem('flashcards-v1')"))
    assert len(cards) == 1 and cards[0]['back'] == 'Ручной перевод'
    page.locator('.pd-card-footer').get_by_role('button', name='К тексту').click()
    if not page.is_visible('#reader-coverage'):
        page.click('#reader-settings-toggle')
    page.click('#reader-coverage')
    expect(page.locator('#coverage-language')).to_have_value('en')
    page.click('#coverage-picks')
    page.wait_for_selector('.study-create-set')
    page.select_option('#coverage-book', '')
    expect(page.locator('#coverage-book-title')).to_be_empty()
    expect(page.locator('#coverage-picks')).to_be_disabled()
    expect(page.locator('.study-create-set')).to_have_count(0)


if __name__ == '__main__':
    failed = []
    with sync_playwright() as pw:
        for scenario in (welcome, lesson, book):
            with tempfile.TemporaryDirectory() as work:
                root = Path(work)
                files = []
                if scenario is book:
                    story = root/'Sample.txt'
                    story.write_text('The brass key. The key was on the desk. Nora held the key. '
                                     'Nora took the book. Nora turned the key. The book was open.')
                    files.append(str(story))
                try:
                    with launch(pw, root, *files) as (page, _, _):
                        scenario(page)
                    print('PASS', scenario.__name__)
                except Exception as error:
                    print('FAIL', scenario.__name__, str(error)[:450])
                    failed.append(scenario.__name__)
    assert not failed, failed
