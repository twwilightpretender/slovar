"""Use Python Playwright, a running app URL, and an optional screenshot directory."""
import os
import sys
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check(page, url, screenshots):
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.add_init_script("""
        window.purrs = [];
        window.purrStops = 0;
        const start = AudioBufferSourceNode.prototype.start;
        const stop = AudioBufferSourceNode.prototype.stop;
        AudioBufferSourceNode.prototype.start = function (...args) {
            const samples = this.buffer.getChannelData(0);
            window.purrs.push({duration: this.buffer.duration, peak: samples.reduce(
                (peak, sample) => Math.max(peak, Math.abs(sample)), 0
            )});
            return start.apply(this, args);
        };
        AudioBufferSourceNode.prototype.stop = function (...args) {
            window.purrStops++;
            return stop.apply(this, args);
        };
    """)
    launcher = page.locator('#pd-launcher')
    room = launcher.locator('.pd-desk')
    cat = room.get_by_role('button', name='Погладить кота')
    window_choice = room.get_by_role('combobox', name='Московское окно')

    def date(instant):
        page.clock.set_fixed_time(datetime.fromisoformat(instant))

    def scene(phase, season, weather):
        for name, value in dict(phase=phase, season=season, weather=weather).items():
            expect(room).to_have_attribute('data-' + name, value)

    def screenshot(name, element=room):
        if screenshots:
            element.screenshot(path=screenshots / (name + '.png'), animations='disabled')

    def animations(element=room):
        return element.evaluate('e => e.getAnimations({subtree:true}).length')

    date('2025-12-15T12:45:00+00:00')
    page.goto(url, wait_until='domcontentloaded')
    scene('dusk', 'winter', 'snow')
    expect(room.locator('.pd-snow')).to_be_visible()
    assert float(room.evaluate("e => e.style.getPropertyValue('--pd-window-lamps')")) > .5
    page.evaluate('document.fonts.ready')
    screenshot('moscow-december-dusk')
    if screenshots:
        page.screenshot(path=screenshots / 'launcher-december-dusk.png', animations='disabled')
    theme = page.locator('html').get_attribute('data-theme')
    window_choice.select_option('day')
    scene('day', 'winter', 'snow')
    assert page.evaluate("localStorage.getItem('pd-window')") == 'day'
    assert page.locator('html').get_attribute('data-theme') == theme
    window_choice.select_option('evening')
    scene('dusk', 'winter', 'snow')
    page.reload(wait_until='domcontentloaded')
    expect(window_choice).to_have_value('evening')
    screenshot('moscow-always-evening')

    page.context.set_offline(True)
    date('2025-06-15T12:45:00+00:00')
    window_choice.select_option('auto')
    scene('day', 'summer', 'clear')
    expect(room.locator('.pd-fireflies')).to_be_hidden()
    screenshot('moscow-june-day')
    window_choice.select_option('evening')
    expect(room.locator('.pd-fireflies')).to_be_visible()
    screenshot('moscow-summer-evening')
    page.context.set_offline(False)

    date('2025-10-07T12:45:00+00:00')
    window_choice.select_option('auto')
    scene('day', 'autumn', 'rain')
    expect(room.locator('.pd-leaves')).to_be_visible()
    expect(room.locator('.pd-rain')).to_be_visible()
    screenshot('moscow-autumn-rain')
    expect(room).to_have_attribute('data-room-active', '')
    assert animations() > 0
    page.evaluate("""() => {
        Object.defineProperty(document, 'hidden', {configurable:true, value:true});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    expect(room).not_to_have_attribute('data-room-active', '')
    assert animations() == 0
    page.evaluate("""() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    expect(room).to_have_attribute('data-room-active', '')
    page.keyboard.press('Escape')
    expect(launcher).to_be_hidden()
    expect(room).not_to_have_attribute('data-room-active', '')
    assert animations() == 0

    date('2025-04-15T12:45:00+00:00')
    page.locator('#brand-home').click()
    scene('day', 'spring', 'clear')
    frost = float(room.evaluate("e => e.style.getPropertyValue('--pd-window-frost')"))
    assert 0 < frost < 1
    screenshot('moscow-spring-thaw')

    page.emulate_media(reduced_motion='reduce')
    page.set_viewport_size(dict(width=390, height=844))
    launcher.locator('.pd-progress-button').click()
    shelf = page.locator('#pd-collection')
    shelf_room = shelf.locator('.pd-desk')
    shelf_cat = shelf_room.get_by_role('button', name='Погладить кота')
    rewards = shelf_room.locator('[data-piece]:visible').count()
    storage = page.evaluate('JSON.stringify(localStorage)')
    assert shelf_cat.bounding_box()['height'] >= 44
    shelf_cat.tap()
    expect(shelf_room).to_have_attribute('data-pet', 'lean')
    assert shelf_room.evaluate("e => e.style.getPropertyValue('--pd-pet-lean')") == '-1px'
    screenshot('bookshelf-cat-petted', shelf)
    shelf_cat.press('Space')
    expect(shelf_room).to_have_attribute('data-pet', 'flick')
    assert shelf_room.evaluate("e => e.style.getPropertyValue('--pd-pet-lean')") == '1px'
    expect(shelf_room.locator('.pd-cat-closed')).to_be_visible()
    assert animations(shelf_room) == 0
    assert page.evaluate('window.purrs.length') == 0
    assert shelf_room.locator('[data-piece]:visible').count() == rewards
    assert page.evaluate('JSON.stringify(localStorage)') == storage
    shelf.get_by_role('combobox', name='Московское окно').select_option('evening')
    shelf.get_by_role('button', name='Закрыть', exact=True).click()
    expect(window_choice).to_have_value('evening')

    launcher.get_by_role('button', name='ЗВУК ВЫКЛ').click()
    expect(launcher.get_by_role('button', name='ЗВУК ВКЛ')).to_be_visible()
    cat.click()
    page.wait_for_function('window.purrs.length === 1')
    cat.click(click_count=2)
    sound = page.evaluate('window.purrs')
    assert len(sound) == 1 and 1 < sound[0]['duration'] < 1.2 and 0 < sound[0]['peak'] < .11
    launcher.get_by_role('button', name='ЗВУК ВКЛ').click()
    assert page.evaluate('window.purrStops') == 1
    cat.click()
    assert page.evaluate('window.purrs.length') == 1
    print('PASS Moscow day and seasons, persisted view, pause, touch and keyboard petting, rewards, and purr')


if __name__ == '__main__':
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER'))
        page = browser.new_page(viewport=dict(width=1366, height=768), timezone_id='America/Los_Angeles', has_touch=True)
        check(page, sys.argv[1], output)
        browser.close()
