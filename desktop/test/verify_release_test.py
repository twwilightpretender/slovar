"""Small synthetic packages. These fixtures never need an Electron download."""
import hashlib
import json
from pathlib import Path
import plistlib
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pack-tools'))
import verify_release as release


def sha(data):
    return hashlib.sha256(data).hexdigest()


def package(target, preview, modify):
    win = target == 'win32-x64'
    root = 'Platinum Dict/' if win else 'Platinum Dict.app/Contents/'
    resources = root + ('resources/' if win else 'Resources/')
    licenses = root if win else resources + 'Electron-licenses/'
    app_id = 'org.platinumdict.desktop' + ('.preview' if preview else '')
    name = 'Platinum Dict Preview' if preview else 'Platinum Dict'
    main = f"app.setName('{name}'); app.setAppUserModelId('{app_id}');"
    preload = 'preload'
    dist = {n: b'notice' for n in release.NOTICES}
    dist['Platinum-Start-8.zip'] = b'dictionaries'
    dist['licenses/readers.txt'] = '\n\n'.join(
        f'en-{i} · title\nauthor\nsource\nrights' for i in range(200)).encode()
    locks = [dict(lock='desktop/package-lock.json', path='node_modules/electron',
                  license='MIT', version='3', integrity='demo')]
    app = {}
    if preview:
        dist['BETA.txt'] = b'Platinum 1.0.0 preview.1 '
        dist['licenses/beta-qr.txt'] = b'QR notices'
        app['runtime/private-beta.cjs'] = b'fixture'
        main += """path.join(app.getPath('appData'),'Platinum Dict Preview');
            app.setPath('userData',profile);app.setPath('sessionData',app.getPath('userData'));
            ipcMain.handle('platinum:private-beta');"""
        preload += 'platinumBeta platinum:private-beta'
        for module in ('jsqr', 'qrcode-generator'):
            locks.append(dict(lock='sync/qr/package-lock.json', path='node_modules/' + module,
                              license='MIT', version='2', integrity='demo'))
    inventory = dict(product='Platinum Dict', version='1.0.0', electron='3', editions=200, dictionaries=8,
                     files={n: sha(v) for n, v in dist.items()}, lockEntries=locks)
    app.update({'dist/' + n: v for n, v in dist.items()})
    app.update({'package.json': b'{"version":"1.0.0","productName":"Platinum Dict","main":"main.cjs"}',
                'main.cjs': main.encode(), 'preload.cjs': preload.encode(),
                'dist/index.html': b'home', 'dist/help.html': b'help', 'dist/help.en.html': b'help'})
    modify(app, inventory)
    app['dist/licenses/inventory.json'] = json.dumps(inventory).encode()
    entries = {licenses + 'version': b'3', licenses + 'LICENSE': b'MIT',
               licenses + 'LICENSES.chromium.html': b'Chromium'}
    if win:
        entries[root + 'Platinum Dict.exe'] = b'MZ' + bytes(58) + struct.pack('<I', 64) + b'PE\x00\x00\x64\x86'
    else:
        entries[root + 'MacOS/Platinum Dict'] = struct.pack('<II', 0xfeedfacf,
            0x0100000c if 'arm64' in target else 0x01000007)
        entries[root + 'Info.plist'] = plistlib.dumps(dict(CFBundleIdentifier=app_id,
            CFBundleVersion='1.0.0', CFBundleShortVersionString='1.0.0'))
    return {**entries, **{resources + 'app/' + n: data for n, data in app.items()}}


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.sums = self.folder / 'SHA256SUMS'
        starter = patch.object(release, 'STARTER', sha(b'dictionaries'))
        starter.start()
        self.addCleanup(starter.stop)

    def build(self, target='win32-x64', preview=True, modify=lambda app, inv: None):
        stem = 'Platinum-Dict-1.0.0-' + release.TARGETS[target]
        label = '-preview.1-unsigned' if preview else '-unsigned-with-starter'
        archive = self.folder / (stem + label + '.zip')
        if not preview:
            (self.folder / (stem + '-Installer' + label + '.exe')).write_bytes(b'installer')
        with ZipFile(archive, 'w') as bundle:
            for name, data in package(target, preview, modify).items():
                item = ZipInfo(name)
                item.external_attr = 0o100644 << 16
                bundle.writestr(item, data)
        self.sums.write_text(''.join(f'{sha(p.read_bytes())}  {p.name}\n' for p in self.folder.iterdir()
                                     if p != self.sums), encoding='utf-8')
        return archive

    def check_preview(self):
        return release.verify(self.folder, '1.0.0-preview.1', 'win32-x64')

    def test_complete_portable_release(self):
        (self.folder / 'README.md').write_bytes(b'manual')
        for target in release.TARGETS:
            self.build(target)
        self.sums.rename(self.folder / 'SHA256SUMS.txt')
        result = release.verify(self.folder, '1.0.0-preview.1')
        self.assertEqual(result['verifiedFiles'], 4)
        self.assertEqual(result['targets'], list(release.TARGETS))

    def test_normal_ci_artifact_and_corrupt_installer(self):
        self.build(preview=False)
        self.assertEqual(release.verify(self.folder, '1.0.0', 'win32-x64')['verifiedFiles'], 2)
        next(self.folder.glob('*.exe')).write_bytes(b'damaged')
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            release.verify(self.folder, '1.0.0', 'win32-x64')

    def test_wrong_version_and_missing_platform(self):
        self.build()
        for version in ('1.0.0', '1.0.0-preview.1', '1.0.0-preview.2'):
            with self.assertRaisesRegex(ValueError, 'complete'):
                release.verify(self.folder, version)

    def test_different_client_between_platforms(self):
        self.build()
        self.build('darwin-arm64')
        self.build('darwin-x64', modify=lambda app, inv: app.update({'dist/index.html': b'old'}))
        with self.assertRaisesRegex(ValueError, 'differ across platforms'):
            release.verify(self.folder, '1.0.0-preview.1')

    def test_repacked_but_stale_contents(self):
        cases = [
            ('Missing notices', lambda a, i: i['files'].pop('THIRD-PARTY.txt')),
            ('Inventory checksum', lambda a, i: a.update({'dist/THIRD-PARTY.txt': b'old'})),
            ('Inventory version', lambda a, i: i.update(version='1.1.0')),
            ('Unexpected QR', lambda a, i: i['lockEntries'].pop()),
            ('Missing isolated', lambda a, i: a.update({'main.cjs': a['main.cjs'].replace(b'sessionData',b'x')})),
            ('Wrong channel', lambda a, i: a.pop('runtime/private-beta.cjs')),
            ('Duplicate or unsafe', lambda a, i: a.update({'MAIN.cjs': b'duplicate'})),
            ('Duplicate or unsafe', lambda a, i: a.update({'../outer': b'outside'})),
        ]
        for error, edit in cases:
            with self.subTest(error=error):
                self.build(modify=edit)
                with self.assertRaisesRegex(ValueError, error):
                    self.check_preview()

    def test_private_bridge_in_normal_package(self):
        self.build(preview=False, modify=lambda a, i: a.update({'preload.cjs': b'platinumBeta'}))
        with self.assertRaisesRegex(ValueError, 'Wrong channel'):
            release.verify(self.folder, '1.0.0', 'win32-x64')

    def test_invalid_or_duplicate_manifest_entry(self):
        archive = self.build()
        original = self.sums.read_bytes()
        for name in ('../outside', 'C:/outside', archive.name, archive.name.upper()):
            self.sums.write_bytes(original + ('a' * 64 + '  ' + name + '\n').encode())
            with self.assertRaisesRegex(ValueError, 'Invalid checksum|Duplicate checksum'):
                self.check_preview()


if __name__ == '__main__':
    unittest.main()
