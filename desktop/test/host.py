"""Embedded relay, a second device and an online server backup in disposable Electron profiles."""
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from automatic import session, menu, click, enroll, enable, synced, coat, close_panel
import smoke


def test(pw, root, port):
    smoke.folder = root
    os.environ['PLATINUM_BETA_PORT'] = str(port)
    smoke.cmd[1] = str(Path(os.environ['PLATINUM_BETA_STAGE'])/'desktop/test/boot.cjs')
    profile = root/'owner'
    password, guest = secrets.token_hex(18), secrets.token_hex(18)
    image = os.environ.get('PLATINUM_SHOTS')
    with session(pw, profile) as a, session(pw, root/'other') as b:
        for page in [a, b]:
            page.click('#desktop-skip')
            menu(page)
        coat(a,'calico')
        click(a,'open')
        if image:
            a.screenshot(path=str(Path(image)/'pair.png'))
        click(a,'probe')
        assert a.locator('#pbs-probe-result[data-state=offline]').is_visible()
        a.fill('#pbs-code','PL5-'+'a'*64+'-'+'e'*64+'|https://sync.example.org')
        assert 'https://sync.example.org' in a.inner_text('#pbs-destination')
        assert not a.locator('#pbs-probe').is_visible()
        a.locator('#pt-beta summary').first.click()
        a.fill('#pbs-endpoint','https://other.example.org')
        click(a,'enroll')
        assert not (profile/'Sync/account.dat').exists()
        a.fill('#pbs-code','')
        a.fill('#pbs-endpoint','')
        a.locator('#pt-beta summary').first.click()
        click(a,'host')
        if image:
            a.screenshot(path=str(Path(image)/'create-server.png'))
        for key, value in [('name','Home'),('pass',password),('repeat',password)]:
            a.fill('#pbs-host-'+key, value)
        click(a,'start-host')
        assert a.locator('#pbs-connection').is_visible()
        click(a,'connection')
        click(a,'probe')
        assert a.locator('#pbs-probe-result[data-state=ready]').is_visible()
        a.locator('#pt-beta summary').first.click()
        a.fill('#pbs-ssh-name','alex')
        a.fill('#pbs-ssh-host','studio.local')
        assert a.inner_text('#pbs-tunnel').endswith(f'127.0.0.1:{port} alex@studio.local')
        if image:
            a.screenshot(path=str(Path(image)/'tunnel.png'))
        click(a,'join-other')
        click(a,'invite')
        assert a.locator('#pbs-countdown').is_visible()
        click(a,'withdraw')
        assert 'отменено' in a.inner_text('.pbs-status')
        click(a,'devices')
        click(a,'invite')
        enroll(b, 'Laptop', a.input_value('#pbs-invite-code'), guest)
        a.bring_to_front()
        a.wait_for_selector('#pbs-match',timeout=14000)
        assert not a.locator('#pbs-invite-code').count()
        other=b.locator('#pt-beta h3').inner_text()[-8:]
        a.fill('#pbs-match','0'*8 if other!='0'*8 else '1'*8)
        click(a,'approve')
        assert 'не совпадают' in a.inner_text('.pbs-status')
        a.fill('#pbs-match',other)
        click(a,'approve')
        b.bring_to_front()
        b.wait_for_selector('#pbs-connection',timeout=14000)
        print('PASS offline probe, mismatched server, SSH helper, withdrawal, automatic status and manual code check')
        click(a,'home')
        enable(a,('room',))
        synced(a)
        enable(b,('room',))
        b.wait_for_selector('#pd-launcher[open] .pd-desk[data-coat=calico]')
        synced(b)
        click(a,'open')
        click(a,'connection')
        if image:
            a.screenshot(path=str(Path(image)/'my-server.png'))
        click(a,'save-server')
        snapshot, = root.glob('Platinum-Sync-*')
        manifest = json.loads((snapshot/'manifest.json').read_text())
        assert a.inner_text('#pbs-receipt code') == manifest['sha256']
        assert manifest['devices'] == 2 and manifest['events'] > 0
        subprocess.run(['node','sync/server-backup.mjs','verify',snapshot],check=True,capture_output=True)
        click(a,'home')
        click(a,'lock')
        with socket.socket() as sock:
            assert sock.connect_ex(('127.0.0.1',port)) != 0
        click(b,'open')
        click(b,'auto')
        click(b,'connection')
        click(b,'change-server')
        b.fill('#pbs-archive-password',guest)
        click(b,'confirm-archive')
        assert b.locator('#pbs-host').is_visible()
        assert list((root/'other').glob('Sync.archived-*/account.dat'))
        close_panel(b)
    with session(pw,profile) as a:
        menu(a)
        click(a,'open')
        a.fill('#pbs-pass',password)
        click(a,'unlock')
        click(a,'devices')
        assert 'Laptop' in a.locator('#pt-beta').inner_text()
        assert 'Home' in a.locator('#pt-beta').inner_text()
    print('PASS built-in host, second profile, automatic room, live verified backup, lock and restart')


if __name__ == '__main__':
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        test(pw, Path(work), port)
