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

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pack-tools'))
import pack
import verify_release as release


def sha(data):
    return hashlib.sha256(data).hexdigest()


def package(target, preview, modify, version):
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
        f'en-{i} · title\nauthor\nsource\nrights' for i in range(230)).encode()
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
    inventory = dict(product='Platinum Dict', version=version, electron='3', editions=230, dictionaries=8,
                     files={n: sha(v) for n, v in dist.items()}, lockEntries=locks)
    app.update({'dist/' + n: v for n, v in dist.items()})
    app.update({'package.json': json.dumps(dict(version=version, productName='Platinum Dict', main='main.cjs')).encode(),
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
        if preview:
            entries[root + 'Info.plist'] = plistlib.dumps(dict(CFBundleIdentifier=app_id,
                CFBundleVersion='1.0.0', CFBundleShortVersionString='1.0.0'))
        else:
            entries[root + 'Info.plist'] = pack.mac_info(plistlib.dumps({}), version)
    return {**entries, **{resources + 'app/' + n: data for n, data in app.items()}}


class NativeVersionTest(unittest.TestCase):
    def test_packer_rejects_stale_version_or_private_files_before_build(self):
        package = json.loads((pack.ROOT / 'package.json').read_text(encoding='utf-8'))
        package['version'] = '1.0.0-rc.1'
        with tempfile.TemporaryDirectory() as work, patch.object(pack, 'ROOT', Path(work)):
            (pack.ROOT / 'package.json').write_text(json.dumps(package), encoding='utf-8')
            for name in ('main.cjs', 'preload.cjs', 'help.html', 'dist/index.html', 'dist/help.html',
                         'dist/app-icon-512.png', 'runtime/updates.cjs', 'dist/licenses/inventory.json'):
                path = pack.ROOT / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b'fixture')
            inventory = pack.ROOT / 'dist/licenses/inventory.json'
            inventory.write_bytes(b'{"version":"0.8.6"}')
            with self.assertRaisesRegex(ValueError, 'Stale'):
                pack.client()
            inventory.write_bytes(b'{"version":"1.0.0-rc.1"}')
            self.assertEqual(pack.client()[0], '1.0.0-rc.1')
            (pack.ROOT / 'runtime/private-beta.cjs').write_bytes(b'private')
            with self.assertRaisesRegex(ValueError, 'channel'):
                pack.client()

    def test_windows_migration_limits_cleanup_to_obsolete_assets(self):
        for version in ('0.8.6', '1.0.0-rc.3'):
            with self.subTest(version=version):
                names = (pack.ROOT / 'pack-tools' / (version+'-assets.txt')).read_text(encoding='ascii').splitlines()
                folder = Path('resources/app/dist/assets')
                kept, removed = names[0], names[1:]
                commands = pack.asset_cleanup({folder / kept, folder / 'new-12345678.js'})
                label = 'cleanup_' + version.replace('.', '_').replace('-', '_')
                start = commands.index(f'StrCmp $Existing "{version}" 0 {label}') + 1
                end = commands.index(label + ':')
                self.assertTrue(removed)
                self.assertEqual(commands[start:end], [f'Delete "$INSTDIR/{folder / name}"' for name in removed])

    def test_numeric_resources_order_rc_and_final(self):
        order = ['0.8.6', '1.0.0-rc.1', '1.0.0-rc.2', '1.0.0-rc.10', '1.0.0-rc.255', '1.0.0', '1.0.1-rc.1']
        builds = [tuple(map(int, pack.native_versions(v).windows.split('.'))) for v in order]
        self.assertEqual(builds, sorted(set(builds)))
        self.assertEqual(builds[1], (1, 0, 0, 1))
        for version, build in [('0.8.6', '0.8.6'), ('1.0.0-rc.1', '1.0.0fc1'), ('1.0.0', '1.0.0')]:
            info = plistlib.loads(pack.mac_info(plistlib.dumps({}), version))
            self.assertEqual(info['CFBundleIdentifier'], 'org.platinumdict.desktop')
            self.assertEqual(info['CFBundleShortVersionString'], version.split('-')[0])
            self.assertEqual(info['CFBundleVersion'], build)

    def test_invalid_native_versions(self):
        for version in ('1.0', '01.0.0', '1.00.0', '1.0.00', '1.0.0-rc.0', '1.0.0-rc.01',
                        '1.0.0-rc.256', '1.0.0-rc.1.1', '1.0.0+build', '1.0.0-preview.1',
                        '1.0.0-rc.1\n', '1.0.0-rc.١', '65536.0.0'):
            with self.subTest(version=version), self.assertRaises(ValueError):
                pack.native_versions(version)


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.sums = self.folder / 'SHA256SUMS'
        starter = patch.object(release, 'STARTER', sha(b'dictionaries'))
        starter.start()
        self.addCleanup(starter.stop)

    def build(self, target='win32-x64', preview=True, modify=lambda app, inv: None, version='1.0.0'):
        stem = f'Platinum-Dict-{version}-' + release.TARGETS[target]
        label = '-preview.1-unsigned' if preview else '-unsigned-with-starter'
        archive = self.folder / (stem + label + '.zip')
        if not preview:
            file = stem + ('-Installer' + label + '.exe' if target == 'win32-x64' else label + '.dmg')
            (self.folder / file).write_bytes(b'installer')
        with ZipFile(archive, 'w') as bundle:
            for name, data in package(target, preview, modify, version).items():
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

    def test_rc_keeps_normal_profile_and_full_version(self):
        version = '1.0.0-rc.1'
        for target in release.TARGETS:
            self.build(target, preview=False, version=version)
        self.assertEqual(release.verify(self.folder, version)['verifiedFiles'], 6)
        for other in ('1.0.0', '1.0.0-rc.2', '1.0.0-preview.1'):
            with self.assertRaisesRegex(ValueError, 'complete'):
                release.verify(self.folder, other)
        for message, edit in [
                ('Wrong channel', lambda a, i: a.update({'runtime/private-beta.cjs': b'beta'})),
                ('Inventory version', lambda a, i: i.update(version='1.0.0')),
                ('Package version', lambda a, i: a.update({'package.json': a['package.json'].replace(b'-rc.1', b'')}))]:
            self.build(preview=False, version=version, modify=edit)
            with self.assertRaisesRegex(ValueError, message):
                release.verify(self.folder, version, 'win32-x64')

    def test_rc_rejects_mislabeled_mac_build(self):
        version = '1.0.0-rc.1'
        with patch.object(pack, 'mac_info', return_value=pack.mac_info(plistlib.dumps({}), '1.0.0')):
            self.build('darwin-arm64', preview=False, version=version)
        with self.assertRaisesRegex(ValueError, 'bundle ID or version'):
            release.verify(self.folder, version, 'darwin-arm64')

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
