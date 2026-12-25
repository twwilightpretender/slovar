"""xvfb-run -a python3 desktop/test/companion_calendar.py /path/to/Platinum-Start"""
from datetime import datetime, timedelta
from itertools import islice, product
import os
from pathlib import Path
from string import ascii_lowercase
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from smoke import launch


def snapshot(item, name):
    if folder := os.getenv('PLATINUM_SHOTS'):
        item.screenshot(path=str(Path(folder)/(name+'.png')))


def calendar(page):
    page.click('#desktop-skip')
    page.wait_for_selector('#pd-launcher[open]')
    # Pin a local date, including on machines east or west of UTC.
    now = datetime(2026, 12, 19, 12).astimezone()
    page.clock.set_fixed_time(now)
    days = [[(now-timedelta(days=i)).date().isoformat(), 3, 0] for i in reversed(range(36))]
    card = dict(id='00000000-0000-4000-8000-000000000001', sourceId='slovar:manual:en',
                sourceName='English', heading='book', front='book', back='книга', deck='Чтение',
                createdAt=1, due=1, interval=0, reviews=108,
                stats=dict(remembered=108, forgotten=0, last='good', days=days))
    words = [''.join(w) for w in islice(product(ascii_lowercase, repeat=3), 999)]
    page.evaluate("""values=>{
        for(const [k,v] of Object.entries(values))localStorage.setItem(k,JSON.stringify(v))
        window.dispatchEvent(new Event('pd-window-change'))
    }""", {'flashcards-v1': [card], 'reader-known-v1:en': words,
           'reader-shelf-v1:legacy': dict(progress=1, updated=1, finished=True),
           'reader-reading-time-v1': [['2026-07-26', 'legacy', 120000], ['2026-12-19', 'legacy', 180000]]})
    page.click('#pd-launcher .pd-progress-button')
    dialog = page.locator('#pd-collection')
    toggle = dialog.locator('.pd-calendar-toggle')
    expect(toggle).to_contain_text('37')
    toggle.click()
    expect(dialog.locator('.pd-prizes .pd-earned')).to_have_count(3)
    expect(dialog.locator('.pd-desk [data-prize]:visible')).to_have_count(3)
    date = dialog.locator('.pd-calendar-date')
    expect(date).to_contain_text('оценок 3 · 3 мин')
    today = dialog.locator('[data-day="2026-12-19"]')
    expect(today).to_have_attribute('data-level', '2')
    today.press('ArrowLeft')
    expect(dialog.locator('[data-day="2026-12-12"]')).to_be_focused()
    dialog.get_by_role('button', name='Предыдущие 12 недель').click()
    dialog.locator('[data-day="2026-07-26"]').click()
    expect(date).to_contain_text('2 мин')
    dialog.get_by_role('button', name='Сегодня').click()
    expect(today).to_have_attribute('aria-pressed', 'true')
    for w,h in [(320,640), (760,560), (1280,900)]:
        page.set_viewport_size(dict(width=w, height=h))
        assert dialog.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        assert dialog.locator(".pd-calendar-grid").evaluate("g=>g.clientWidth>200 && g.parentElement.clientHeight==g.clientHeight")
        snapshot(page, 'calendar-'+str(w))
    toggle.click()
    expect(dialog.locator('#pd-calendar')).to_be_hidden()
    page.keyboard.press('Escape')


def friendship(page):
    desk = page.locator('#pd-launcher .pd-desk')
    panel = page.locator('#pd-cat-dialog')
    expect(desk).to_be_visible()
    snapshot(desk, 'prizes')
    lamp = desk.locator('.pd-play-lamp')
    lamp.dblclick()
    expect(desk).to_have_attribute('data-act', 'comet')
    lamp.click()
    desk.locator('.pd-play-book').click()
    expect(desk).to_have_attribute('data-act', 'letter')
    desk.locator('.pd-pet-cat').click(click_count=2)
    open_cat = desk.locator('.pd-cat-choice')
    for _ in range(2):
        open_cat.click()
        panel.locator('[data-command=feed]').click()
    open_cat.click()
    expect(panel.locator('.pd-cat-trust')).to_contain_text('3 / 10')
    page.clock.set_fixed_time(datetime(2026, 12, 20, 12).astimezone())
    panel.locator('[data-command=feed]').click()
    expect(desk).to_have_attribute('data-trust', '2')


def ambience(page):
    page.evaluate("""()=>{
      window.events=[]
      for(const op of ['start','stop']){
        const original=AudioBufferSourceNode.prototype[op]
        AudioBufferSourceNode.prototype[op]=function(...args){
          const data=this.buffer.getChannelData(0)
          const peak=data.reduce((p,x)=>Math.max(p,Math.abs(x)),0)
          events.push([op,this.loop,Math.round(this.buffer.duration*100),peak])
          return original.apply(this,args)
        }
      }
    }""")
    menu = page.locator('#pd-launcher')
    panel = page.locator('#pd-cat-dialog')
    menu.get_by_role('button', name='ЗВУК ВЫКЛ').click()
    menu.locator('.pd-cat-choice').click()
    panel.locator('.pd-cat-sounds summary').click()
    for layer in ['music', 'rain', 'fire', 'paper']:
        button = panel.locator(f'[data-layer={layer}]')
        expect(button).to_have_attribute('aria-pressed', str(layer == 'music').lower())
        button.click()
        expect(button).to_have_attribute('aria-pressed', str(layer != 'music').lower())
    snapshot(panel, 'bond')
    page.click('.pd-cat-close')
    menu.locator('.pd-play-book').click()
    menu.get_by_role('button', name='ЗВУК ВКЛ').click()
    events = page.evaluate('events')
    for duration in [830, 1010, 44]:
        starts = [(loop, peak) for op, loop, ms, peak in events if op == 'start' and ms == duration]
        assert starts and all(loop == (duration != 44) and 0 < peak < .039 for loop, peak in starts), events
        if duration != 44:
            assert any(op == 'stop' and ms == duration for op, _, ms, _ in events), events


with sync_playwright() as pw, TemporaryDirectory() as name:
    with launch(pw, Path(name)) as (page, _, _):
        calendar(page)
        friendship(page)
        ambience(page)
    with launch(pw, Path(name)) as (page, _, _):
        page.click('#pd-launcher .pd-cat-choice')
        expect(page.locator('.pd-cat-trust')).to_contain_text('5 / 10')
        expect(page.locator('[data-layer=rain]')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('[data-layer=music]')).to_have_attribute('aria-pressed', 'false')
    print('Calendar, rewards, cat friendship, secret scenes and ambient sounds passed')
