"""Check GitHub downloads without contacting GitHub. Pass a staged site root and optional screenshots folder."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

desktop = Path(__file__).resolve().parents[1]
candidate = json.loads((desktop/'package.json').read_text(encoding='utf-8'))['version']
published = '0.8.0'
repo = 'https://github.com/twwilightpretender/slovar'
web = 'https://twwilightpretender.github.io/slovar/'
url = 'http://127.0.0.1:8743/slovar/desktop/'


def check_links(page, version, base=None):
    tag = 'desktop-' + version
    assets = base or f'{repo}/releases/download/{tag}/'
    docs = f'{repo}/blob/{tag}/desktop/'
    manual = docs+'README.md' if version == published else assets+f'Platinum-Desktop-{version}.md'
    expected = [web, manual, assets+'SHA256SUMS.txt']
    if not base:
        expected.extend([docs+'GUIDE.en.md', f'{repo}/releases/tag/{tag}'])
    for platform, stem, extensions in [
        ('windows', 'Windows-x64', ['-Installer.exe', '.zip']),
        ('arm', 'macOS-arm64', ['.dmg', '.zip']),
        ('intel', 'macOS-x64', ['.dmg', '.zip']),
    ]:
        links = page.locator(f'[data-platform="{platform}"] a[aria-label]')
        names = [assets+f'Platinum-Dict-{version}-{stem}'+ext for ext in extensions]
        assert links.evaluate_all('(links)=>links.map(a=>a.href)') == names, platform
        assert links.evaluate_all('(links)=>links.every(a=>a.offsetWidth>=44 && a.offsetHeight>=44)'), platform
        expected.extend(names)
    assert sorted(page.locator('a').evaluate_all('(links)=>links.map(a=>a.href)')) == sorted(expected)
    assert page.locator('.version span').inner_text() == version and version in page.title()
    count = '100 текстов и 1 000 карточек' if version == published else '200 текстов и 2 000 карточек'
    assert count in page.locator('.cover').inner_text().replace('\xa0', ' ')


def check(browser, root, version, base=None, screenshots=None):
    for desc, width, platform, ua, touch, expected in [
        ('Windows', 1280, 'Win32', 'Windows NT 10.0; Win64; x64', 0, ['windows']),
        ('ARM', 960, 'Win32', 'Windows NT 10.0; ARM64', 0, []),
        ('Mac', 1060, 'MacIntel', 'Macintosh; Intel Mac OS X', 0, ['arm', 'intel']),
        ('iPad', 820, 'MacIntel', 'Macintosh; Intel Mac OS X', 5, []),
        ('Android', 390, 'Linux', 'Android Mobile', 5, []),
        ('unknown', 320, 'X11', 'Linux', 0, []),
        ('noscript', 360, 'Win32', 'Windows NT 10.0; Win64; x64', 0, []),
    ]:
        if base and desc != 'noscript':
            continue
        page = browser.new_page(viewport={'width': width, 'height': 820}, user_agent=ua,
                                java_script_enabled=desc != 'noscript', has_touch=bool(touch),
                                color_scheme='dark' if desc in ('Mac', 'unknown') else 'light')
        page.add_init_script(f"""Object.defineProperties(navigator,{{
          platform: {{get:()=>'{platform}'}},userAgentData:{{get:()=>undefined}},
          maxTouchPoints:{{get:()=>{touch}}}
        }})""")
        faults = []
        page.on('pageerror', lambda e: faults.append(str(e)))
        page.on('request', lambda r: faults.append(r.url) if r.url != url else None)
        page.route('**/*', lambda r: r.abort())
        page.route(url, lambda r: r.fulfill(path=root/'desktop/index.html', content_type='text/html'))
        page.goto(url)
        assert page.locator('.matched').evaluate_all('(rows)=>rows.map(el=>el.dataset.platform)') == expected, desc
        if touch:
            assert 'телефоне' in page.locator('#recommend').inner_text()
        check_links(page, version, base)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), desc
        if screenshots and desc in ('Windows', 'Android', 'Mac'):
            page.screenshot(path=screenshots/f'Platinum-Downloads-{desc}.png', full_page=True)
        for summary in page.locator('summary').all():
            summary.tap() if touch else summary.click()
        assert page.locator('details[open]').count() == 2
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), desc
        assert not faults, faults
        page.close()
        print('PASS', version, base or 'GitHub', desc, width)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER') or '/usr/bin/chromium')
    if len(sys.argv) > 1:
        root = Path(sys.argv[1]).resolve()
        version = published if os.getenv('PLATINUM_SITE_RC') == '0' else candidate
        check(browser, root, version, screenshots=Path(sys.argv[2]) if len(sys.argv)>2 else None)
    else:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            mirror = 'https://example.org/downloads/'
            for flag, option, version, base in [
                ('0', '--published', published, None),
                ('', '--published', candidate, None),
                ('1', '--published', candidate, None),
                ('', './', candidate, url),
                ('', mirror, candidate, mirror),
            ]:
                subprocess.run(['node', desktop/'site.cjs', root, option],
                               env={**os.environ, 'PLATINUM_SITE_RC': flag}, check=True)
                check(browser, root, version, base)
    browser.close()
