"""Installed desktop acceptance test. Only run on fresh GitHub-hosted CI VMs.

Use the actual release executables, not a test build, and the normal OS profile
of the disposable runner. No service credentials, developer signing keys, OS
security overrides or changes to the application's startup code are required.
"""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import platform
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

from playwright.sync_api import sync_playwright


NAME = 'Platinum Dict'
WIN = sys.platform == 'win32'
UNINSTALL = r'Software\Microsoft\Windows\CurrentVersion\Uninstall\PlatinumDict'
UPGRADE_FROM = os.environ.get('PLATINUM_UPGRADE_FROM', '0.8.0')
VERSIONS = {
    '1.0.0': (230, 'en-01'),
    '0.8.0': (100, 'en-01'),
    # Exercise a retired lesson as well as a shared classic. Saved cards and
    # the actual text on the shelf must survive removal from the catalogue.
    '1.0.0-rc.3': (200, 'en-11'),
}
COUNT, LESSON = VERSIONS[UPGRADE_FROM]
OLD = {
    'win32-x64': ('Windows-x64-Installer.exe', '136e65e415bf06f97c60a3864a622a94a910a86d44f19ac022ca58b1ee822b08'),
    'darwin-arm64': ('macOS-arm64.zip', '4f270cdaed5a4346c02c469a5d66ecf98ae72f2b7bf0261e6a244e5b62d16441'),
    'darwin-x64': ('macOS-x64.zip', 'de9eb43002d5ab8c8d4b85fd782984ef903dcbfdb41376fdcd9491b4d169b724'),
}
if UPGRADE_FROM == '1.0.0-rc.3':
    OLD = {
        'win32-x64': ('Windows-x64-Installer.exe', '391032d446ca9f98cd405a48a1601aff67b32172daf3a6e2c1e02cfed91b5156'),
        'darwin-arm64': ('macOS-arm64.zip', '88232d67bd4bd186ee6a15578834628a56f98fe2b61cb70306dbd1d6db4c11de'),
        'darwin-x64': ('macOS-x64.zip', 'e7b647a4837c6ff457a0d091bd916b5c6e8aa801cb42e88db0b497354e4a60f3'),
    }


if UPGRADE_FROM == '1.0.0':
    OLD = {'win32-x64': ('Windows-x64-Installer.exe', '4a36dbc392e66fb9dcd4459fdd4491736ea98e4f073aeb2269cc3e67028038bf')}


def wait_for(predicate, seconds=30):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if predicate():
            return
        time.sleep(.15)
    raise TimeoutError(predicate.__name__)


def verified(path, digest):
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError(f'Checksum failed: {path.name}')


def artifacts(root):
    # The two artifacts belong to this exact workflow run. Check the names
    # and digests before touching the first installer.
    files = []
    for sums in root.glob('*/SHA256SUMS'):
        for line in sums.read_text(encoding='utf-8').splitlines():
            digest, name = line.split('  ', 1)
            if name != Path(name).name or not name:
                raise ValueError('Unexpected artifact path')
            source = sums.parent/name
            verified(source, digest)
            files.append(source)
    installer, = [f for f in files if f.suffix == ('.exe' if WIN else '.dmg')]
    normal, = [f for f in files if f.suffix == '.zip' and '-preview.' not in f.name]
    preview, = [f for f in files if f.suffix == '.zip' and '-preview.' in f.name]
    return installer, normal, preview


def previous(work, target):
    suffix, digest = OLD[target]
    name = f'Platinum-Dict-{UPGRADE_FROM}-' + suffix
    url = f'https://github.com/twwilightpretender/slovar/releases/download/desktop-{UPGRADE_FROM}/' + name
    output = work/name
    subprocess.run(['curl.exe' if WIN else 'curl', '--fail', '--location', '--retry', '2',
                    '--proto', '=https', '--proto-redir', '=https', '--max-time', '180',
                    '--silent', '--show-error', '--output', output, url], check=True)
    verified(output, digest)
    return output


@contextmanager
def launch(pw, command, profile, version, preview_port=None):
    # Electron chooses a free loopback port and writes it into its profile.
    # The test never opens the developer endpoint on a network interface.
    port = profile/'DevToolsActivePort'
    port.unlink(missing_ok=True)
    env = os.environ.copy()
    if preview_port is not None:
        env.update(PLATINUM_BETA_PORT=str(preview_port), PLATINUM_SYNC_ORIGIN='')
    process = subprocess.Popen([*command, '--remote-debugging-address=127.0.0.1',
                                '--remote-debugging-port=0'], env=env)
    page = None
    try:
        def devtools_ready():
            if process.poll() is not None:
                raise RuntimeError(f'Application exited during startup ({process.returncode})')
            try:
                return len(port.read_text(encoding='utf-8').splitlines()) >= 2
            except (FileNotFoundError, PermissionError):
                return False
        wait_for(devtools_ready)
        number = int(port.read_text(encoding='utf-8').splitlines()[0])
        browser = pw.chromium.connect_over_cdp(f'http://127.0.0.1:{number}')
        context = browser.contexts[0]
        page = context.pages[0] if context.pages else context.wait_for_event('page')
        page.wait_for_selector('#desktop-welcome[open], #pd-launcher[open]')
        assert page.url.startswith('https://platinum.invalid/')
        assert page.evaluate('isSecureContext && typeof require==="undefined" && typeof process==="undefined"')
        assert page.evaluate('!!window.platinumBeta') == (preview_port is not None)
        assert page.evaluate('async()=> (await window.platinumDesktop.updateInfo()).version') == version
        state = profile/'desktop-session.json'
        wait_for(lambda: state.is_file() and json.loads(state.read_text(encoding='utf-8')) == dict(starting=False, running=True))
        yield page
    finally:
        try:
            if page and not page.is_closed():
                page.close()
        finally:
            # Closing the last window exits on Windows. The Mac app stays
            # resident until quit, so stop only this test process.
            if sys.platform == 'darwin' and process.poll() is None:
                process.terminate()
            try:
                process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                raise


def snapshot(page):
    return page.evaluate("""() => {
        const [cards, memory, shelf] = ['flashcards-v1', 'study-memory-v1:flashcards-v1', 'reader-library-v1']
            .map(k => JSON.parse(localStorage.getItem(k)));
        const text = shelf?.active ? localStorage.getItem('reader-text-v1:' + shelf.active) : null;
        return [cards, memory, shelf, text];
    }""")


def study(page, count, lesson='en-01'):
    page.click('#desktop-editions')
    wait_for(lambda: page.locator('#pd-editions .pt-edition').count() == count)
    page.click(f'.pt-edition[data-id={lesson}]')
    page.click('#edition-read')
    page.wait_for_selector('#reader-page .reader-word')
    page.evaluate("id=>window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id}}))", lesson)
    page.click('#edition-start')
    page.click('.pd-flash-face')
    page.click('[data-rating=good]')
    cards, traces, library, text = snapshot(page)
    assert len(cards) == 10 and sum(card['reviews'] for card in cards) == 1
    assert traces and library['active'] and text and text.strip()
    wait_for(lambda: page.evaluate('async()=> (await window.platinumDesktop.checkBackups()).valid > 0'))
    return [cards, traces, library, text]


def check_host(page, password, port, create):
    def click(key):
        page.click('#pbs-' + key)
        page.wait_for_selector('#pt-beta[open]:not([aria-busy])')

    def fill(key):
        # Playwright can include the literal value in a failed fill's call log.
        try:
            page.fill('#pbs-' + key, password)
        except Exception:
            raise RuntimeError(f'Cannot fill Preview field {key}') from None

    click('open')
    if create:
        click('host')
        page.fill('#pbs-host-name', 'Test computer')
        fill('host-pass')
        fill('host-repeat')
        click('start-host')
    else:
        page.wait_for_selector('#pbs-unlock')
        fill('pass')
        click('unlock')
    identity = page.inner_text('#pt-beta h3')
    assert identity.startswith('Test computer · ')
    click('connection')
    click('probe')
    page.wait_for_selector('#pbs-probe-result[data-state=ready]')
    click('home')
    click('lock')
    page.wait_for_selector('#pbs-unlock')
    if create:
        # A wrong password must fail before any native folder prompt opens.
        click('restore-server')
        page.fill('#pbs-restore-pass', 'wrong-password-for-test')
        click('choose-snapshot')
        assert page.input_value('#pbs-restore-pass') == ''
        assert 'Пароль не подошёл' in page.inner_text('.pbs-status') or 'Incorrect password' in page.inner_text('.pbs-status')
        click('home')
        page.wait_for_selector('#pbs-unlock')
        print('PASS locked owner restore rejects wrong password without opening a file dialog', flush=True)
    with socket.socket() as sock:
        sock.settimeout(2)
        assert sock.connect_ex(('127.0.0.1', port)) != 0
    return identity


def unpack(archive, parent):
    parent.mkdir()
    if WIN:
        with ZipFile(archive) as src:
            src.extractall(parent)
        return parent/NAME/(NAME+'.exe')
    subprocess.run(['ditto','-x','-k',archive,parent], check=True)
    return parent/(NAME+'.app')/'Contents/MacOS'/NAME


def install_mac(image, work):
    mount = work/'mount'
    subprocess.run(['hdiutil','attach','-readonly','-nobrowse','-mountpoint',mount,image], check=True)
    try:
        # Model a Finder replacement, never merge new files over a stale app.
        app = work/'Applications'/(NAME+'.app')
        app.rename(work/'prior.app')
        subprocess.run(['ditto',mount/app.name,app], check=True)
    finally:
        subprocess.run(['hdiutil','detach',mount], check=True)


def installed_version():
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, UNINSTALL) as handle:
            return winreg.QueryValueEx(handle, 'DisplayVersion')[0]
    except FileNotFoundError:
        return None


def windows_defaults():
    import winreg
    base = r'Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts'
    result = {}
    for ext in ('.pdf','.epub','.txt'):
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base + '\\' + ext + r'\UserChoice') as handle:
                result[ext] = winreg.QueryValueEx(handle, 'ProgId')[0]
        except FileNotFoundError:
            result[ext] = None
    return result


def install_windows(setup, version):
    subprocess.run([setup, '/S'], check=True, timeout=180)
    assert installed_version() == version


def check_downgrade(old, setup, version):
    import winreg

    def rejected(installer, installed):
        assert subprocess.run([installer, '/S'], timeout=180).returncode != 0
        assert installed_version() == installed

    rejected(old, version)
    core, _, rc = version.partition('-rc.')
    if rc:
        # On this disposable runner model future installations at the point
        # where .onInit reads DisplayVersion, before it touches any files.
        newer = [core]
        if int(rc) < 255:
            newer.append(f'{core}-rc.{max(10, int(rc) + 1)}')
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, UNINSTALL, 0, winreg.KEY_SET_VALUE) as key:
            try:
                for display in newer:
                    winreg.SetValueEx(key, 'DisplayVersion', 0, winreg.REG_SZ, display)
                    rejected(setup, display)
            finally:
                winreg.SetValueEx(key, 'DisplayVersion', 0, winreg.REG_SZ, version)
    print('PASS Windows installer rejects downgrades', flush=True)


def exercise(pw, work, target):
    metadata = Path(__file__).parents[1]/'package.json'
    version = json.loads(metadata.read_text(encoding='utf-8'))['version']
    appdata = Path(os.environ['APPDATA']) if WIN else Path.home()/'Library/Application Support'
    profile, isolated = appdata/NAME, appdata/(NAME+' Preview')
    program = Path(os.environ['LOCALAPPDATA'])/'Programs'/NAME if WIN else work/'Applications'
    if any(p.exists() or p.is_symlink() for p in (profile,isolated,program)) or WIN and installed_version():
        raise RuntimeError('This test requires a clean runner')
    installer, portable, preview = artifacts(Path(os.environ['RUNNER_TEMP'])/'packages')
    old = previous(work, target)
    if WIN:
        defaults = windows_defaults()
        install_windows(old, UPGRADE_FROM)
        assert windows_defaults() == defaults
        binary = program/(NAME+'.exe')
        sentinel = program/'unmanaged.txt'
        sentinel.write_text('leave this file', encoding='utf-8')
    else:
        binary = unpack(old, program)
    with launch(pw,[binary],profile,UPGRADE_FROM) as page:
        expected = study(page, COUNT, LESSON)
    print(f'PASS {UPGRADE_FROM} installed, opened story, graded card and saved backup', flush=True)
    copies = {p.name:p.read_bytes() for p in (profile/'Study Backups').glob('*.json')}
    assert copies
    if WIN:
        install_windows(installer,version)
        check_downgrade(old, installer, version)
        if UPGRADE_FROM == '1.0.0':
            assert not (program/'resources/app/dist/assets/index-C9I1VlBx.js').exists()
        if UPGRADE_FROM == '1.0.0-rc.3':
            assets = program/'resources/app/dist/assets'
            assert not (assets/'index-CTIg4VFM.js').exists()
        assert windows_defaults() == defaults
        assert sentinel.read_text(encoding='utf-8') == 'leave this file'
    else:
        install_mac(installer,work)
    for exe in (binary, unpack(portable,work/'portable')):
        with launch(pw,[exe],profile,version) as page:
            assert snapshot(page) == expected
            page.evaluate("window.dispatchEvent(new CustomEvent('platinum-editions',{detail:{id:'en-01'}}))")
            wait_for(lambda: page.locator('#pd-editions .pt-edition').count() == 230)
    print(f'PASS {version} installer and ZIP preserved book, grades and FSRS', flush=True)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    password = secrets.token_hex(18)
    preview_command = [unpack(preview, work/'preview')]
    with launch(pw, preview_command, isolated, '0.9.6', port) as page:
        assert not any(snapshot(page))
        preview_study = study(page, 230)
        # Reopen the main menu after the card session.
        page.reload()
        owner = check_host(page, password, port, create=True)
    assert (isolated/'Sync/host/relay.sqlite').is_file()
    with launch(pw, preview_command, isolated, '0.9.6', port) as page:
        assert snapshot(page) == preview_study
        assert check_host(page, password, port, create=False) == owner
    print('PASS Preview local server, probe, lock, restart and unlock', flush=True)
    with launch(pw,[binary],profile,version) as page:
        assert snapshot(page) == expected
    assert not (profile/'Sync').exists()
    print('PASS isolated Preview and reopening main profile', flush=True)
    if WIN:
        subprocess.run([program/'Uninstall.exe','/S'], check=True, timeout=120)
        wait_for(lambda: not binary.exists() and not installed_version(), seconds=60)
        assert sentinel.read_text(encoding='utf-8') == 'leave this file'
        assert windows_defaults() == defaults
        print('PASS Windows silent uninstall, unrelated file and default file handlers preserved')
    for name,data in copies.items():
        assert (profile/'Study Backups'/name).read_bytes() == data
    print('PASS previous backup preserved', flush=True)


if __name__ == '__main__':
    target, = sys.argv[1:]
    arch = {'amd64':'x64','x86_64':'x64','arm64':'arm64'}[platform.machine().lower()]
    if (not __debug__ or target not in OLD or target != f'{sys.platform}-{arch}' or
            os.getenv('GITHUB_ACTIONS') != 'true' or os.getenv('RUNNER_ENVIRONMENT') != 'github-hosted'):
        raise SystemExit('Only for fresh GitHub-hosted Windows or macOS runners')
    with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP']) as root, sync_playwright() as pw:
        exercise(pw,Path(root),target)
