"""VITE_PLATINUM_NEXT=1 desktop renderer. Run as for companion_calendar.py."""
from datetime import datetime
from itertools import islice, product
import os
from pathlib import Path
from string import ascii_lowercase
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from smoke import launch


def snapshot(item, name):
    if folder := os.getenv('PLATINUM_SHOTS'):
        item.screenshot(path=str(Path(folder)/('life-'+name+'.png')))


def start(page):
    page.click('#desktop-skip')
    desk = page.locator('#pd-launcher[open] .pd-desk')
    panel = page.locator('#pd-cat-dialog')
    open_cat = desk.locator('.pd-cat-choice')
    expect(desk.locator('[data-gift]:visible')).to_have_count(0)
    for date, theme in [('02-14', 'heart'), ('03-01', 'cat'), ('04-23', 'book'),
                        ('08-08', 'cat'), ('10-31', 'pumpkin'), ('12-20', 'winter')]:
        page.clock.set_fixed_time(datetime.fromisoformat(f'2026-{date}T12:00:00+00:00'))
        page.evaluate("window.dispatchEvent(new Event('pd-window-change'))")
        expect(desk).to_have_attribute('data-festival', theme)
        expect(desk.locator(f'[data-holiday={theme}]')).to_be_visible()
        snapshot(desk, theme)
    open_cat.click()
    panel.locator('.pd-cat-life summary').click()
    panel.get_by_role('button', name='Предложить имя').click()
    assert panel.locator('input').input_value()
    panel.locator('input').fill('   Барсик   🐈   ')
    panel.locator('.pd-cat-save').click()
    expect(desk.locator('.pd-pet-cat')).to_have_accessible_name('Барсик 🐈 · Погладить')
    desk.locator('.pd-play-book').click()
    assert page.evaluate('JSON.parse(localStorage.getItem("pd-cat-life-v1")).toys') == ['play']
    for action in ['yarn', 'stretch', 'yarn', 'stretch']:
        open_cat.click()
        panel.locator(f'[data-command={action}]').click()
    open_cat.click()
    expect(panel.locator('.pd-cat-favourites')).to_have_text('Любит катать клубок. Чаще всего потягивается.')
    snapshot(panel, 'panel-ru')
    panel.locator('select').select_option('catch')
    panel.locator('.pd-cat-life .pd-sound-layer').click()
    panel.locator('.pd-cat-close').click()
    expect(desk.locator('[data-holiday]:visible')).to_have_count(0)
    page.emulate_media(reduced_motion='reduce')
    for action, secret in [('feed', 'fish'), ('scratch', 'stars')]:
        desk.locator('.pd-play-lamp').press('Enter')
        open_cat.click()
        panel.locator(f'[data-command={action}]').press('Enter')
        expect(desk).to_have_attribute('data-secret', secret)
        assert desk.locator('.pd-life-'+secret).evaluate('e=>getComputedStyle(e).animationName') == 'none'
        snapshot(desk, secret)
    page.click('#pd-launcher .pd-progress-button')
    expect(page.locator('#pd-collection .pd-cat-life-art')).to_have_count(0)
    expect(desk).not_to_have_attribute('data-secret', 'stars')
    page.keyboard.press('Escape')
    page.locator('#pd-launcher').get_by_role('button', name='RU / EN').click()
    words = [''.join(w) for w in islice(product(ascii_lowercase, repeat=3), 100)]
    page.evaluate("""values=>{
      for(const [k,v] of Object.entries(values))localStorage.setItem(k,JSON.stringify(v))
    }""", {'reader-known-v1:en': words, 'pd-cat-friendship-v1': dict(points=10, day='2026-12-15', gestures=7),
           'reader-reading-time-v1': [[f'2025-12-{i:02}', 'legacy', 120000] for i in range(1, 8)]})


def restart(page):
    desk = page.locator('#pd-launcher[open] .pd-desk')
    panel = page.locator('#pd-cat-dialog')
    expect(desk.locator('[data-gift]:visible')).to_have_count(3)
    expect(desk.locator('[data-holiday]:visible')).to_have_count(0)
    desk.locator('.pd-cat-choice').click()
    expect(panel.locator('h2')).to_have_text('Барсик 🐈')
    panel.get_by_text('Habits and gifts').click()
    expect(panel.locator('select')).to_have_value('catch')
    expect(panel.locator('.pd-cat-favourites')).to_have_text('Loves chasing things by the window. Favourite habit — stretching.')
    expect(panel.locator('[data-earned]')).to_have_count(3)
    panel.get_by_role('button', name='Holiday decorations').click()
    for width, height in [(320, 640), (1280, 980)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert panel.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        snapshot(panel, 'panel-en-'+str(width))
    panel.get_by_role('button', name='Forget habits').click()
    expect(panel.locator('select')).to_have_value('')
    expect(panel.locator('.pd-cat-favourites')).to_have_text('Still choosing a toy.')
    expect(panel.locator('.pd-cat-trust')).to_contain_text('10 / 10')
    panel.locator('.pd-cat-close').click()
    page.clock.set_fixed_time(datetime.fromisoformat('2026-12-24T20:00:00+00:00'))
    page.evaluate("window.dispatchEvent(new Event('pd-window-change'))")
    expect(desk).to_have_attribute('data-festival', 'winter')
    snapshot(desk, 'gifts')


with sync_playwright() as pw, TemporaryDirectory() as name:
    with launch(pw, Path(name)) as (page, _, _):
        start(page)
    with launch(pw, Path(name)) as (page, _, _):
        restart(page)
    print('PASS 0.6 cat preferences, gifts, five holidays, secret scenes, language, reduced motion and restart')
