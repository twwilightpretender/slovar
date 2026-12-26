"""Run like cat_life.py, after a desktop build with the study room enabled."""
import os
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from smoke import launch, cmd


def picture(dialog, name):
    if folder := os.getenv('PLATINUM_PLAY_SHOTS'):
        dialog.screenshot(path=str(Path(folder)/('Platinum-07-'+name+'.png')))


def exercise(page, profile):
    page.click('#desktop-skip')
    desk = page.locator('#pd-launcher[open] .pd-desk')
    menu = page.locator('#pd-cat-dialog')
    game = page.locator('#pd-cat-play')
    open_cat = desk.locator('.pd-cat-choice')
    action = game.locator('.cp-turn')
    slider = game.locator('input')
    # Once the desktop shortcuts hide the subtitle, its zero bounding box
    # must not suppress the left and right columns of dictionary covers.
    expect(page.locator('#pd-launcher .pj-shortcuts')).to_be_visible()
    page.set_viewport_size(dict(width=760, height=560))
    expect(page.locator('#pd-tutor-open')).to_be_in_viewport(ratio=1)
    coffee = page.locator('#pd-launcher .ps-link')
    if coffee.count():
        expect(coffee).to_be_in_viewport(ratio=1)
        coffee.click()
        expect(page.locator('#pd-support-note')).to_have_text('Если словарь тебе нравится, то буду рад твоей поддержке!')
        page.locator('#pd-support .ps-scan img').evaluate('img=>img.decode()')
        expect(page.locator('#pd-support .ps-help')).to_contain_text('Сбер')
        cdp = page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior', {'behavior': 'default'})
        page.click('#pd-support .ps-save')
        png = profile/'Platinum-SBP.png'
        for _ in range(80):
            if png.exists() and png.stat().st_size:
                break
            page.wait_for_timeout(100)
        assert png.read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
        page.click('#pd-support .ps-close')
        expect(page.locator('#pd-support')).to_have_count(0)
    page.set_viewport_size(dict(width=1280, height=720))
    covers = page.locator('#pd-launcher .pd-book-float:visible')
    expect(covers).to_have_count(9)
    assert covers.evaluate_all('async imgs => {await Promise.all(imgs.map(i=>i.decode())); return new Set(imgs.map(i=>i.src)).size}') == 9
    open_cat.click()
    menu.get_by_role('button', name='Позаниматься').click()
    expect(menu).to_be_hidden()
    expect(page.locator('#pd-tutor[open] h2')).to_have_text('Личный преподаватель')
    page.click('#tutor-start')
    expect(page.locator('#tutor-prompt')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.locator('#pd-tutor')).to_have_count(0)
    expect(page.locator('#pd-tutor-open')).to_be_focused()
    open_cat.click()
    expect(menu.locator('h2')).to_have_text('Мой кот')
    picture(menu, 'Cat')
    menu.locator('[data-command=feather]').click()
    expect(menu).to_be_hidden()
    expect(game).to_be_visible()
    expect(slider).to_be_hidden()
    expect(game).to_have_attribute('data-range', 'in')
    picture(game, 'Feather')
    # Playwright's click waits for layout stability. Use a single animation
    # frame for the timed catch so under load we cannot miss the target.
    game.evaluate('''d => new Promise((resolve,reject) => {
        const deadline = performance.now() + 5000;
        function catchFeather() {
            if (d.dataset.range === 'in') {
                d.querySelector('.cp-turn').click();
                resolve();
            } else if (performance.now() > deadline) {
                reject(new Error('Feather never returned'));
            } else requestAnimationFrame(catchFeather);
        }
        catchFeather();
    })''')
    expect(game.locator('b')).to_have_text('1 / 3')
    page.keyboard.press('Escape')
    expect(game).to_be_hidden()

    page.emulate_media(reduced_motion='reduce')
    open_cat.click()
    menu.locator('[data-command=feather]').click()
    expect(slider).to_be_visible()
    expect(slider).to_be_focused()
    action.press('Enter')
    expect(game.locator('b')).to_have_text('0 / 3')
    expect(slider).to_be_enabled()
    for i in range(3):
        expect(slider).to_be_enabled()
        slider.fill('0')
        expect(game).to_have_attribute('data-range', 'in')
        action.press('Space')
        expect(game.locator('b')).to_have_text(f'{i+1} / 3')
    expect(game).to_have_attribute('data-reaction', 'done')
    picture(game, 'Reward')
    action.click()
    expect(game.locator('b')).to_have_text('0 / 3')
    page.keyboard.press('Escape')

    open_cat.click()
    expect(menu.locator('.pd-cat-trust')).to_contain_text('1 / 10')
    menu.locator('[data-command=brush]').click()
    picture(game, 'Brush')
    stage = game.locator('.cp-stage')
    box = stage.bounding_box()
    page.mouse.move(box['x']+.32*box['width'], box['y']+.55*box['height'])
    page.mouse.down()
    page.mouse.move(box['x']+.2*box['width'], box['y']+.55*box['height'], steps=8)
    page.mouse.up()
    expect(game.locator('b')).to_have_text('1 / 3')
    for count in range(2, 4):
        expect(game.locator('.cp-slow')).to_be_enabled()
        action.click()
        expect(game.locator('b')).to_have_text(f'{count} / 3')
    expect(game).to_have_attribute('data-reaction', 'done')
    game.locator('.cp-close').click()
    open_cat.click()
    expect(menu.locator('.pd-cat-trust')).to_contain_text('2 / 10')
    page.keyboard.press('Escape')
    page.locator('#pd-launcher').get_by_role('button', name='RU / EN').click()
    open_cat.click()
    expect(menu.locator('h2')).to_have_text('My cat')
    menu.get_by_role('button', name='Catch the feather').click()
    expect(game.locator('h2')).to_have_text('Catch the feather')
    page.set_viewport_size(dict(width=320, height=640))
    assert game.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    picture(game, 'Untimed')
    page.set_viewport_size(dict(width=768, height=390))
    assert game.evaluate('d=>d.scrollHeight<=d.clientHeight+1')
    page.keyboard.press('Escape')
    page.set_viewport_size(dict(width=1280, height=980))
    page.clock.set_fixed_time(datetime.fromisoformat('2026-12-25T18:35:00+00:00'))
    page.evaluate("window.originalRandom=Math.random;Math.random=()=>0")
    page.emulate_media(reduced_motion='no-preference')
    expect(page.locator('#pd-launcher')).to_have_attribute('data-motion', 'on')
    desk.evaluate("d=>{d.dataset.phase='dusk';d.removeAttribute('data-storm')}")
    expect(desk).to_have_attribute('data-act', 'firefly', timeout=6500)
    page.evaluate("Math.random=window.originalRandom")
    expect(desk.locator('.cp-firefly')).to_be_visible()
    page.wait_for_timeout(2700)
    picture(desk, 'Firefly')
    open_cat.click()
    expect(desk.locator('.cp-firefly')).to_be_hidden()
    expect(menu.locator('#pd-cat-studio')).to_have_text('Coat and room')
    page.evaluate("window.addEventListener('platinum-open-studio',()=>window.studioRequested=true)")
    menu.locator('#pd-cat-studio').click()
    expect(menu).to_be_hidden()
    assert page.evaluate('window.studioRequested')


if folder := os.getenv('PLATINUM_ROOM_STAGE'):
    cmd[1] = str(Path(folder)/'test/boot.cjs')
with sync_playwright() as pw, TemporaryDirectory() as name:
    with launch(pw, Path(name)) as (page, _, _):
        exercise(page, Path(name))
    print('PASS menu covers, tutor via cat, feather, reduced motion, keyboard, replay, brush drag, trust and studio')
