"""VITE_PLATINUM_ROOM=1 build. Run with xvfb-run -a python3 desktop/test/room_studio.py /path/to/Platinum-Start."""
from itertools import islice, product
import os
from pathlib import Path
from string import ascii_lowercase
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from smoke import cmd, launch


def snapshot(item, name):
    if folder := os.getenv('PLATINUM_SHOTS'):
        item.screenshot(path=str(Path(folder)/('Platinum-07-'+name+'.png')))


def choose(studio, option, value):
    button = studio.locator(f'[data-option="{option}"][data-value="{value}"]')
    button.click()
    expect(button).to_have_attribute('aria-pressed', 'true')


def check_look(desk):
    expect(desk).to_have_attribute('data-coat', 'calico')
    expect(desk).to_have_attribute('data-interior', 'winter')
    expect(desk.locator('.pd-hearth')).to_be_visible()
    assert desk.evaluate("d=>getComputedStyle(d).getPropertyValue('--pd-fabric').trim()") == '#146f72'


def first_visit(page):
    page.click('#desktop-skip')
    desk = page.locator('#pd-launcher[open] .pd-desk')
    studio = page.locator('#pd-studio')
    preview = studio.locator('.pd-desk')
    opener = page.locator('#pd-studio-open')
    expect(desk).to_have_attribute('data-coat', 'ginger')
    expect(page.locator('.pd-study-shelf [data-book]')).to_have_count(0)
    opener.click()
    expect(studio.locator('h2')).to_have_text('Моя комната')
    expect(studio.locator('[data-option=coat] svg')).to_have_count(6)
    tabs = studio.get_by_role('tab')
    tabs.first.press('ArrowLeft')
    expect(tabs.last).to_be_focused()
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    tabs.last.press('Home')
    expect(tabs.first).to_be_focused()
    expect(tabs.first).to_have_attribute('aria-selected', 'true')
    shelf = studio.locator('.std-shelves > svg').element_handle()
    choose(studio, 'coat', 'tuxedo')
    assert shelf.evaluate('node => node.isConnected')
    expect(preview).to_have_attribute('data-coat', 'tuxedo')
    studio.locator('[data-tab=room]').click()
    expect(studio.locator('[data-option=wood]:disabled')).to_have_count(3)
    choose(studio, 'interior', 'spring')
    expect(preview.locator('.pd-tulips')).to_be_visible()
    expect(desk).to_have_attribute('data-interior', 'auto')
    expect(desk).to_have_attribute('data-coat', 'ginger')
    studio.get_by_role('button', name='Отмена', exact=True).click()
    expect(studio).to_have_count(0)
    assert page.evaluate("localStorage.getItem('pd-room-design-v1')") is None

    opener.click()
    expect(preview).to_have_attribute('data-coat', 'ginger')
    choose(studio, 'coat', 'calico')
    studio.locator('[data-tab=room]').click()
    choose(studio, 'fabric', 'bay')
    choose(studio, 'interior', 'winter')
    check_look(preview)
    snapshot(studio, 'Study')
    studio.locator('.std-apply').click()
    expect(studio).to_have_count(0)
    check_look(desk)

    # 1,049 unique English words and one French homograph. A repeated
    # English mark and a phrase must not increase the count.
    words = [''.join(w) for w in islice(product(ascii_lowercase, repeat=3), 1049)]
    page.evaluate("""words=>{
        localStorage.setItem('reader-known-v1:en', JSON.stringify([...words, words[0], 'two words']))
        localStorage.setItem('reader-known-v1:fr', JSON.stringify([words[0]]))
    }""", words)


def second_shelf(page):
    desk = page.locator('#pd-launcher[open] .pd-desk')
    studio = page.locator('#pd-studio')
    shelf = page.locator('#pd-launcher .pd-study-shelf')
    check_look(desk)
    expect(shelf.locator('[data-book]')).to_have_count(1)
    expect(desk.locator('[data-prize=key]')).to_be_visible()
    snapshot(page, 'RoomMenu')
    shelf.click()
    expect(studio.locator('progress')).to_have_js_property('value', 1050)
    expect(studio.locator('progress')).to_have_js_property('max', 1100)
    expect(studio.locator('.std-caption strong')).to_contain_text('25')
    prev = studio.get_by_role('button', name='Предыдущая полка')
    following = studio.get_by_role('button', name='Следующая полка')
    expect(following).to_be_disabled()
    prev.click()
    expect(prev).to_be_disabled()
    expect(studio.locator('[data-book]')).to_have_count(24)
    snapshot(studio, 'Library')
    following.click()
    expect(studio.locator('[data-book]')).to_have_count(1)
    studio.locator('[data-tab=items]').click()
    snapshot(studio, 'Rewards')
    key = studio.locator('[data-option=item][data-value=key]')
    key.click()
    expect(key).to_have_attribute('aria-pressed', 'false')
    expect(studio.locator('.pd-desk [data-prize=key]')).to_be_hidden()
    expect(desk.locator('[data-prize=key]')).to_be_visible()
    studio.locator('[data-tab=room]').click()
    studio.locator('[data-option=shelf]').click()
    expect(studio.locator('.std-shelves')).to_be_hidden()
    studio.locator('.std-apply').click()
    expect(studio).to_have_count(0)
    expect(shelf).to_be_hidden()
    expect(desk.locator('[data-prize=key]')).to_be_hidden()
    assert page.evaluate("localStorage.getItem('pd-word-peak-v1')") == '1050'
    page.evaluate("""()=>{
        localStorage.setItem('reader-known-v1:en', JSON.stringify(['cat','desk','lamp','book','window']))
        localStorage.removeItem('reader-known-v1:fr')
    }""")


def restore(page):
    desk = page.locator('#pd-launcher[open] .pd-desk')
    studio = page.locator('#pd-studio')
    shelf = page.locator('#pd-launcher .pd-study-shelf')
    check_look(desk)
    expect(shelf).to_have_attribute('hidden', '')
    expect(shelf).to_have_attribute('aria-label', 'Моя комната · 5 слов')
    desk.locator('.pd-cat-choice').click()
    page.click('#pd-cat-studio')
    expect(studio.locator('progress')).to_have_js_property('value', 5)
    expect(studio.locator('.std-caption strong')).to_contain_text('25')
    studio.get_by_role('button', name='Сбросить вид').click()
    expect(studio.locator('.std-shelves')).to_be_visible()
    studio.locator('.std-apply').click()
    expect(desk).to_have_attribute('data-coat', 'ginger')
    expect(desk).to_have_attribute('data-interior', 'auto')
    expect(shelf).to_be_visible()
    expect(shelf.locator('[data-book]')).to_have_count(1)
    assert page.evaluate("localStorage.getItem('pd-word-peak-v1')") == '1050'

    page.locator('#pd-launcher').get_by_role('button', name='RU / EN').click()
    page.click('#pd-studio-open')
    expect(studio.locator('h2')).to_have_text('My room')
    expect(studio.locator('.std-score strong')).to_have_text('5 words')
    for width, height in [(320, 640), (760, 560), (1280, 900)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert studio.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    choose(studio, 'coat', 'snow')
    page.keyboard.press('Escape')
    expect(studio).to_have_count(0)
    expect(desk).to_have_attribute('data-coat', 'ginger')


if stage := os.getenv('PLATINUM_ROOM_STAGE'):
    cmd[1] = str(Path(stage)/'test/boot.cjs')
with sync_playwright() as pw, TemporaryDirectory() as name:
    for visit in (first_visit, second_shelf, restore):
        with launch(pw, Path(name)) as (page, _, _):
            visit(page)
    print('PASS 0.7 room preview, cancel, save, reopen, word shelves, rewards and preserved record')
