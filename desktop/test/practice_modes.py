"""Quote and weak-word drills on an isolated profile, including early reviews."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from smoke import launch


def run(pw, profile):
    def photo(name):
        if folder := os.environ.get('PRACTICE_SHOTS'):
            page.screenshot(path=str(Path(folder)/(name+'.png')))

    def state(page):
        return sorted(page.evaluate("JSON.parse(localStorage.getItem('flashcards-v1'))"), key=lambda card: card['id'])

    rows = []
    for i, (word, answer) in enumerate([
        ('write', 'писать\n\nHe wrote a book.'),
        ('look for', 'искать\n\nWe look for a light.'),
        ('lantern', 'фонарь\n\n[Glossary]\n\nThe lanterns lit the street of lanterns.'),
    ]):
        rows.append(dict(id='00000000-0000-4000-8000-00000000000'+str(i),
                         sourceId='slovar:manual:en', sourceName='He wrote this',
                         heading=word, front=word, back=answer, deck='Words',
                         createdAt=1, due=i+1, interval=0, reviews=0))
    rows[2].update(sourceId='slovar:reader:en:legacy', heading='lanterns', entryId=4)
    quotes = '[data-focus=quotes]'
    errors = '[data-focus=errors]'
    field = '.pd-response input'
    with launch(pw, profile) as (page, _, _):
        page.click('#desktop-skip')
        page.evaluate("rows=>localStorage.setItem('flashcards-v1',JSON.stringify(rows))", rows)
        page.click('#pd-launcher [data-pd-action=cards]')
        page.set_viewport_size(dict(width=760, height=610))
        expect(page.locator(errors)).to_have_count(0)
        photo('practice-today')
        page.click(quotes)
        expect(page.locator(field)).to_be_focused()
        expect(page.locator('.pd-flash-face')).not_to_contain_text('wrote')
        expect(page.locator('.pd-flash-face')).not_to_have_attribute('aria-label', 'wrote')
        expect(page.locator('.pd-listen, .pd-hearing-toggle, .pd-card-footer')).to_have_count(0)
        photo('practice-question')
        page.fill(field, 'write')
        page.press(field, 'Enter')
        expect(page.locator('.pd-check')).to_have_attribute('data-result', 'different')
        expect(page.locator('.pd-flash-answer')).to_have_text('wrote')
        photo('practice-checked')
        page.click('[data-rating=again]')
        page.click('.pd-undo')
        assert state(page) == rows
        page.click('[data-rating=again]')
        assert state(page)[0]['reviews'] == 1
        print('PASS no source/voice leaks, printed form, rating and undo')
    with launch(pw, profile) as (page, _, _):
        page.click('#pd-launcher [data-pd-action=cards]')
        expect(page.locator(quotes)).to_contain_text('1 / 3')
        expect(page.locator(errors)).to_be_visible()
        photo('practice-resume')
        page.click(quotes)
        expect(page.locator('.pd-flash-word')).to_have_text('We ___ a light.')
        page.fill(field, 'Look   For')
        page.press(field, 'Enter')
        expect(page.locator('.pd-check')).to_have_attribute('data-result', 'correct')
        page.click('[data-rating=good]')
        expect(page.locator('.pd-flash-word')).to_have_text('The ___ lit the street of ___.')
        page.fill(field, 'lanterns')
        page.press(field, 'Enter')
        expect(page.locator('.pd-check')).to_have_attribute('data-result', 'correct')
        page.click('[data-rating=good]')
        page.click('.pd-flash-face')
        page.click('.pd-response .pd-card-primary')
        expect(page.locator('.pd-finished')).to_contain_text('2 / 3')
        assert page.evaluate("localStorage.getItem('study-focus-v1:quotes:forward')") is None
        page.click('.pd-card-top button:first-child')
        before = state(page)
        assert [c['reviews'] for c in before] == [1, 1, 1]
        print('PASS restart resumes, exact phrase, inflected repeated word, single replay')
        page.click('[data-side=reverse]')
        expect(page.locator(errors)).to_have_count(0)
        expect(page.locator(quotes)).to_have_count(0)
        page.click('[data-side=forward]')
        page.click(errors)
        expect(page.locator('.pd-flash-word')).to_have_text('write')
        page.click('.pd-flash-face')
        expect(page.locator('[data-rating]')).to_have_count(0)
        photo('practice-errors')
        page.click('[data-self=repeat]')
        page.click('.pd-flash-face')
        page.click('.pd-response .pd-card-primary')
        expect(page.locator('.pd-finished')).to_contain_text('Без оценки 1')
        assert state(page) == before
        page.click('.pd-card-top button:first-child')
        page.click('[data-page=browse]')
        page.click('.pd-deck-picker summary')
        page.click('[data-deck-value=Words]')
        page.click(quotes)
        page.click('.pd-flash-face')
        page.click('[data-self=remembered]')
        assert state(page) == before
        print('PASS direction, early self-check, repeat one mistake, selected deck with no premature grades')


if __name__ == '__main__':
    with TemporaryDirectory() as work, sync_playwright() as pw:
        run(pw, Path(work))
