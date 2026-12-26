"""Reopen a built-in server backup from a locked, isolated Preview profile."""
import json
import os
from pathlib import Path
import secrets
import socket
import tempfile

from playwright.sync_api import sync_playwright
from automatic import session, menu, click
import smoke


def test(pw, root, port):
    smoke.folder = root
    os.environ['PLATINUM_BETA_PORT'] = str(port)
    smoke.cmd[1] = str(Path(os.environ['PLATINUM_BETA_STAGE'])/'desktop/test/boot.cjs')
    profile = root/'owner'
    password = secrets.token_hex(18)
    with session(pw, profile) as page:
        page.click('#desktop-skip')
        menu(page)
        click(page,'open')
        click(page,'host')
        for key, value in [('name','Home'),('pass',password),('repeat',password)]:
            page.fill('#pbs-host-'+key, value)
        click(page,'start-host')
        click(page,'connection')
        click(page,'save-server')
        snapshot, = root.glob('Platinum-Sync-*')
        receipt = json.loads((snapshot/'manifest.json').read_text())['sha256']
        click(page,'home')
        click(page,'lock')
    host = profile/'Sync/host'
    host.rename(root/'offline')
    smoke.folder = snapshot
    with session(pw, profile) as page:
        menu(page)
        click(page,'open')
        click(page,'restore-server')
        if shots := os.environ.get('PLATINUM_SHOTS'):
            page.screenshot(path=str(Path(shots)/'restore-server.png'))
        for secret, checksum, expected in [
            (password+'x',receipt,'Пароль'),
            (password,'1'*20,'64'),
            (password,'0'*64,'Проверьте папку')
        ]:
            page.fill('#pbs-restore-pass',secret)
            page.fill('#pbs-restore-sha',checksum)
            click(page,'choose-snapshot')
            assert expected in page.inner_text('.pbs-status')
            assert not host.exists()
        page.fill('#pbs-restore-pass',password)
        page.fill('#pbs-restore-sha',receipt.upper())
        click(page,'choose-snapshot')
        assert page.locator('#pbs-restored').is_visible()
        assert (host/'relay.sqlite').is_file()
        click(page,'home')
        page.fill('#pbs-pass',password)
        click(page,'unlock')
        click(page,'connection')
        click(page,'probe')
        assert page.locator('#pbs-probe-result[data-state=ready]').is_visible()
    assert (root/'offline/relay.sqlite').is_file()
    assert (snapshot/'snapshot.sqlite').is_file()
    print('PASS owner backup, lost database, bad password and receipts refused, restore, unlock, probe')


if __name__ == '__main__':
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        test(pw, Path(work), port)
