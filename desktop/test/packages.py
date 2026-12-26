"""Verify preview packages and compare bundled app bytes to the local build and pinned runtimes."""
import argparse
from pathlib import Path
import plistlib
import stat
import struct
import sys
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pack
from pack_dmg import verify_dmg


def machine(data):
    assert data[:2] == b'MZ'
    offset = struct.unpack_from('<I', data, 60)[0]
    assert data[offset:offset+4] == b'PE\0\0'
    return struct.unpack_from('<H', data, offset + 4)[0]


def sections(data):
    assert machine(data) == 0x8664
    header = struct.unpack_from('<I', data, 60)[0]
    n = struct.unpack_from('<H', data, header + 6)[0]
    start = header + 24 + struct.unpack_from('<H', data, header + 20)[0]
    result = {}
    for i in range(n):
        pos = start + i * 40
        name = data[pos:pos+8].rstrip(b'\0').decode('ascii')
        size, offset = struct.unpack_from('<II', data, pos + 16)
        result[name] = memoryview(data)[offset:offset+size]
    return result


def check_pe_version(resources, version):
    # VS_FIXEDFILEINFO stores file and product versions as two packed DWORDs each.
    major, minor, patch, build = map(int, pack.native_versions(version).windows.split('.'))
    offset = resources.index(struct.pack('<I', 0xfeef04bd)) + 8
    expected = 2 * struct.pack('<4H', minor, major, build, patch)
    assert resources[offset:offset+16] == expected, 'Unexpected numeric Windows file or product version'
    assert (version + '\0').encode('utf-16le') in resources, 'Missing Windows display version'


def branded(before, after, version):
    original, release = sections(before), sections(after)
    assert original.keys() == release.keys()
    for key in original:
        if key != '.rsrc':
            assert original[key] == release[key], f'Unexpected PE change in {key}'
    resources = bytes(release['.rsrc'])
    assert 'Platinum Dict.exe'.encode('utf-16le') in resources
    check_pe_version(resources, version)
    ico = (pack.ROOT / 'icons/platinum.ico').read_bytes()
    for i in range(struct.unpack_from('<H', ico, 4)[0]):
        size, start = struct.unpack_from('<II', ico, 6 + i * 16 + 8)
        assert ico[start:start+size] in resources, 'An icon size is missing in the PE'


def check(zip_path, base, app, target, version):
    win = target == 'win32-x64'
    root = 'Platinum Dict/' if win else 'Platinum Dict.app/'
    resources = root + ('resources/' if win else 'Contents/Resources/')
    with ZipFile(zip_path) as bundle, ZipFile(base) as runtime:
        names = bundle.namelist()
        assert len(names) == len(set(names))
        included = {n.removeprefix(resources + 'app/') for n in names if n.startswith(resources + 'app/')}
        assert included == set(app), (included ^ set(app))
        for name, content in app.items():
            assert bundle.read(resources + 'app/' + name) == content, name
        assert resources + 'default_app.asar' not in names
        links, count = 0, 0
        for item in runtime.infolist():
            name = item.filename
            if item.is_dir() or name.endswith('/default_app.asar'):
                continue
            if win:
                if name == 'electron.exe':
                    branded(runtime.read(item), bundle.read(root + 'Platinum Dict.exe'), version)
                    continue
                destination = root + name
            else:
                if name == 'Electron.app/Contents/MacOS/Electron':
                    destination = root + 'Contents/MacOS/Platinum Dict'
                elif name in ['Electron.app/Contents/Info.plist', 'Electron.app/Contents/Resources/electron.icns']:
                    continue
                elif name.startswith('Electron.app/'):
                    destination = root + name.removeprefix('Electron.app/')
                else:
                    destination = resources + 'Electron-licenses/' + name
            assert bundle.getinfo(destination).external_attr == item.external_attr
            if stat.S_ISLNK(item.external_attr >> 16):
                links += 1
            with runtime.open(item) as orig, bundle.open(destination) as packaged:
                while True:
                    data = orig.read(2**20)
                    assert data == packaged.read(2**20), destination
                    if not data:
                        break
            count += 1
        if not win:
            assert links > 10
            info = plistlib.loads(bundle.read(root + 'Contents/Info.plist'))
            assert info['CFBundleIdentifier'] == 'org.platinumdict.desktop'
            assert info['CFBundleExecutable'] == pack.NAME
            assert info['CFBundleShortVersionString'] == version.partition('-')[0]
            assert info['CFBundleVersion'] == version.replace('-rc.', 'fc')
            assert all(t['LSHandlerRank'] == 'Alternate' and t['CFBundleTypeRole'] == 'Viewer'
                       for t in info['CFBundleDocumentTypes'])
            assert {t['CFBundleTypeExtensions'][0] for t in info['CFBundleDocumentTypes']} == {'pdf', 'epub', 'txt'}
            executable = root + 'Contents/MacOS/Platinum Dict'
            assert (bundle.getinfo(executable).external_attr >> 16) & 0o111
            magic, arch = struct.unpack('<II', bundle.open(executable).read(8))
            assert magic == 0xfeedfacf and arch == (0x0100000c if 'arm64' in target else 0x01000007)
            assert bundle.read(resources + 'electron.icns') == pack.icns(app['dist/app-icon-512.png'])
    print(f'{target}: verified {len(app)} app files, {count} original runtime files and {links} links', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--dmg', action='store_true')
    parser.add_argument('--installer', action='store_true')
    parser.add_argument('--target', choices=list(pack.RUNTIMES), action='append')
    options = parser.parse_args()
    version, app = pack.client()
    for target in options.target or pack.RUNTIMES:
        stem = f'Platinum-Dict-{version}-{pack.RUNTIMES[target][0]}'
        archive = options.out / (stem + '.zip')
        check(archive, pack.runtime(options.cache, target), app, target, version)
        if options.dmg and target.startswith('darwin-'):
            verify_dmg(archive, options.out / (stem + '.dmg'))
            print(f'{target}: verified DMG against ZIP', flush=True)
        if options.installer and target.startswith('win32-'):
            with (options.out / (stem + '-Installer.exe')).open('rb') as exe:
                # The NSIS payload follows the PE sections and can be hundreds of MB.
                header = exe.read(4 * 1024 * 1024)
                check_pe_version(bytes(sections(header)['.rsrc']), version)
            print(f'{target}: verified installer architecture and versions', flush=True)


if __name__ == '__main__':
    main()
