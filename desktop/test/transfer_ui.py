"""xvfb-run -a python3 desktop/test/transfer_ui.py /path/to/Platinum-Start"""
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from smoke import launch, wait


PASSWORD = 'Temporary test password'


def create_copy(page, root):
    page.click('#desktop-editions')
    page.click('.pt-edition[data-id=en-11-c]')
    page.click('#edition-pair')
    page.wait_for_selector('#reader-parallel-page')
    page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-11-c'}}))")
    page.click('#edition-start')
    page.wait_for_selector('.pd-flash-face')
    page.evaluate('document.getElementById("desktop-locked").click()')
    page.fill('#lock-password', PASSWORD)
    page.fill('#lock-repeat', PASSWORD)
    cdp = page.context.browser.new_browser_cdp_session()
    cdp.send('Browser.setDownloadBehavior', {'behavior': 'default'})
    page.click('#lock-submit')
    expect(page.locator('#pd-locked .pt-feedback')).to_contain_text('Файл готов')
    for _ in range(80):
        copies = list(root.glob('*.pdbak'))
        if copies and not list(root.glob('*.crdownload')):
            return copies[0]
        page.wait_for_timeout(100)
    raise AssertionError('No protected copy')


def check(page, backup, english):
    page.set_viewport_size({'width': 760, 'height': 520})
    if english:
        with page.expect_navigation():
            page.click('#desktop-language')
    # Both dialogs are open on first launch. Returning from a second page
    # must not dismiss the welcome screen or the launcher underneath it.
    welcome = page.locator('#desktop-welcome[open]')
    expect(welcome.locator('#desktop-heading')).to_be_focused()
    page.keyboard.press('Tab')
    expect(welcome.locator('#desktop-example')).to_be_focused()
    page.keyboard.press('Enter')
    expect(welcome.locator('[data-word=feather]')).to_be_visible()
    page.keyboard.press('Escape')
    expect(welcome.locator('#desktop-transfer')).to_be_visible()
    page.click('#desktop-transfer')
    expect(page.locator('#desktop-reader-archive')).to_be_in_viewport(ratio=1)
    page.keyboard.press('Escape')
    expect(welcome.locator('#desktop-transfer')).to_be_visible()
    expect(welcome.locator('#desktop-heading')).to_be_focused()
    page.keyboard.press('Escape')
    expect(welcome).to_have_count(0)
    expect(page.locator('#pd-launcher[open]')).to_be_visible()
    page.wait_for_selector('#start-edit')
    page.evaluate('document.fonts.ready')
    wait(page, """[...document.querySelectorAll('.pd-book-float')].every(book=>{
        if(getComputedStyle(book).visibility==='hidden')return true;
        const [x,y,right,bottom]=book.dataset.flightBounds.split(',').map(Number);
        return right<=innerWidth && bottom<=innerHeight &&
            [...document.querySelectorAll('.pd-launch-main>*')].every(item=>{
                const r=item.getBoundingClientRect();
                return !r.width||right<=r.left||bottom<=r.top||x>=r.right||y>=r.bottom;
            });
    })""")
    page.click('#pd-launcher [data-pd-action=settings]')
    title = 'Open password-protected backup' if english else 'Открыть копию с паролем'
    entry = page.get_by_role('button', name=title, exact=True)
    entry.click()
    page.select_option('#lock-mode', 'open')
    picker = page.get_by_role('button', name='Choose .pdbak file' if english else 'Выбрать файл .pdbak')
    page.click('#lock-submit')
    expect(picker).to_be_focused()
    with page.expect_file_chooser() as files:
        picker.press('Enter')
    files.value.set_files(backup)
    expect(page.locator('#lock-filename')).to_have_text(backup.name)
    password = page.locator('#lock-password')
    status = page.locator('#pd-locked .pt-feedback')
    password.fill('short')
    password.press('Enter')
    expect(status).to_contain_text('at least 12 characters' if english else 'от 12 символов')
    expect(password).to_be_focused()
    password.fill(PASSWORD)
    password.press('Enter')
    expect(status).to_contain_text('Total cards · 10' if english else 'карточек — 10')
    expect(status).to_be_focused()
    expect(password).to_have_value('')
    for action in ('profile-restore', 'profile-add-cards', 'profile-restore-reader'):
        button = page.locator('#'+action)
        expect(button).to_be_in_viewport(ratio=1)
        page.keyboard.press('Tab')
        expect(button).to_be_focused()
    page.keyboard.press('Escape')
    expect(entry).to_be_focused()
    assert not page.evaluate("localStorage['flashcards-v1'] || localStorage['reader-archive-active-v1']")


if __name__ == '__main__':
    with TemporaryDirectory() as work, sync_playwright() as pw:
        root = Path(work)
        with launch(pw, root) as (page, _, _):
            backup = create_copy(page, root)
        for language in ('ru', 'en'):
            fresh = root / language
            fresh.mkdir()
            with launch(pw, fresh) as (page, _, _):
                check(page, backup, language == 'en')
            print('PASS', language, 'repeated Escape, short window, backup chooser and keyboard preview')
