"""xvfb-run -a python3 desktop/test/companion.py /path/to/Platinum-Start"""
from datetime import datetime
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from lesson import reviewed_card
from smoke import cmd, launch

cmd[1] = str(Path(__file__).with_name('companion-boot.cjs'))


def snapshot(page, name):
    if folder := os.getenv('PLATINUM_SHOTS'):
        page.wait_for_timeout(300)
        page.screenshot(path=str(Path(folder)/(name+'.png')))


def listening(page, profile):
    page.click('#desktop-example')
    page.click('[data-word=sparrow]')
    page.click('#desktop-make-card')
    page.click('#desktop-study')
    word = page.locator('.pd-flash-word')
    expect(word).to_have_text('sparrow')
    page.click('.pd-typing')
    expect(page.locator('.pd-response input')).to_be_focused()
    page.click('.pd-typing')
    expect(page.locator('.pd-response input')).to_have_count(0)
    page.click('.pd-hearing-toggle')
    status = page.locator('.pd-hearing small')
    expect(status).to_contain_text('Ctrl')
    expect(word).to_have_count(0)
    expect(page.locator('.pd-flash-face')).not_to_contain_text('sparrow')
    expect(page.locator('[data-rating]')).to_have_count(0)
    snapshot(page, 'listen')
    page.select_option('.pd-hearing-rate', '-2')
    expect(status).to_contain_text('Ctrl')
    page.locator('.pd-response input').focus()
    page.keyboard.press('Control+Enter')
    expect(status).to_contain_text('Ctrl')
    page.click('.pd-hearing-replay')
    expect(status).to_contain_text('Ctrl')
    requests = [json.loads(line) for line in (profile/'voice.log').read_text().splitlines()]
    assert len(requests) == 4, requests
    assert requests[0] == {'text': 'sparrow', 'language': 'en', 'rate': 0}
    assert requests[-1] == dict(requests[0], rate=-2)
    page.select_option('.pd-hearing-language', 'fr')
    page.click('.pd-hearing-stop')
    expect(status).to_have_text('Остановлено')
    page.select_option('.pd-hearing-language', 'de')
    expect(status).to_contain_text('Нет доступного голоса')
    snapshot(page, 'voice')
    page.click('.pd-hearing-toggle')
    expect(word).to_have_text('sparrow')
    page.click('.pd-hearing-toggle')
    page.select_option('.pd-hearing-language', 'en')
    expect(status).to_contain_text('Ctrl')
    answer = page.locator('.pd-response input')
    answer.fill('sparów')
    answer.press('Enter')
    expect(page.locator('.pd-check')).to_have_attribute('data-result', 'different')
    page.click('.pd-flash-face')
    answer.fill('Sparrow')
    answer.press('Enter')
    expect(page.locator('.pd-check')).to_have_attribute('data-result', 'correct')
    expect(word).to_have_text('sparrow')
    expect(page.locator('.pd-flash-answer')).to_have_text('воробей')
    snapshot(page, 'dictation')
    page.click('[data-rating=good]')
    page.wait_for_selector('.pd-finished')
    reviewed_card(page)
    page.click('.pd-undo')
    page.click('.pd-flash-face')
    page.select_option('.pd-hearing-task', 'translate')
    answer.fill('воробей')
    answer.press('Enter')
    expect(page.locator('.pd-check')).to_have_attribute('data-result', 'correct')
    page.click('[data-rating=good]')
    page.wait_for_selector('.pd-finished')
    return reviewed_card(page)


def cat(page):
    page.click('#desktop-skip')
    desk = page.locator('#pd-launcher[open] .pd-desk')
    expect(desk).to_be_visible()
    def choose(key):
        desk.locator('.pd-cat-choice').click()
        page.click(f'#pd-cat-dialog [data-command={key}]')
        expect(desk).to_have_attribute('data-act', key)

    def cut(key):
        if folder := os.getenv('PLATINUM_SHOTS'):
            page.wait_for_timeout(900)
            desk.screenshot(path=str(Path(folder)/(key+'.png')))

    for month, season, charm in [(4, 'spring', '.pd-petal'), (7, 'summer', '.pd-butterfly'),
                                  (10, 'autumn', '.pd-leaf'), (12, 'winter', '.pd-snow-crystal')]:
        page.clock.set_fixed_time(datetime.fromisoformat(f'2026-{month:02}-19T12:00:00+00:00'))
        page.evaluate("window.dispatchEvent(new Event('pd-window-change'))")
        expect(desk).to_have_attribute('data-season', season)
        choose('catch')
        expect(desk.locator(charm)).to_be_visible()
        cut('cat-'+season)
    choose('yarn')
    expect(desk.locator('.pd-yarn')).to_be_visible()
    cut('cat-yarn')
    choose('dream')
    assert desk.get_attribute('data-dream') in ['fish', 'mouse', 'tome']
    cut('cat-dream')
    desk.locator('.pd-play-lamp').click()
    expect(desk).to_have_attribute('data-act', 'magic')
    cut('cat-magic')
    desk.locator('.pd-pet-cat').click(click_count=3)
    expect(desk).to_have_attribute('data-act', 'treasure')
    cut('cat-treasure')
    snapshot(page, 'desk')
    page.emulate_media(reduced_motion='reduce')
    expect(page.locator('#pd-cat-dialog [data-command=walk]')).to_be_disabled()
    expect(desk).not_to_have_attribute('data-act', 'treasure')
    choose('yarn')
    assert desk.locator('.pd-yarn').evaluate('e=>getComputedStyle(e).animationName') == 'none'
    assert desk.locator('.pd-bulbs').evaluate('e=>getComputedStyle(e).animationName') == 'none'
    page.click('#pd-launcher [data-pd-action=cards]')
    expect(desk).to_be_hidden()
    assert page.locator('#pd-launcher .pd-desk[data-act], #pd-collection .pd-cat-scenes').count() == 0
    page.click('[data-side=listening]')
    expect(page.locator('[data-side=listening]')).to_have_attribute('aria-pressed','true')
    page.click('[data-side=reverse]')
    expect(page.locator('[data-side=listening]')).to_have_attribute('aria-pressed','false')


with sync_playwright() as pw:
    with TemporaryDirectory() as name, launch(pw, Path(name)) as (page, _, _):
        cat(page)
    with TemporaryDirectory() as name:
        profile = Path(name)
        with launch(pw, profile) as (page, _, _):
            card = listening(page, profile)
        with launch(pw, profile) as (page, _, _):
            page.click('#pd-launcher [data-pd-action=shelf]')
            page.wait_for_selector('#reader-shelf[open]')
            expect(page.locator('#pd-launcher')).to_be_hidden()
            assert reviewed_card(page) == card
    print('Cat and listening checks passed')
