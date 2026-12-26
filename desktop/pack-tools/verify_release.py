"""Offline cross-check of a Platinum Dict distribution. Python 3.10+, no extraction.

Use a separately trusted copy of this script and the checksums. The checks
detect release mistakes and damaged downloads, not publisher identity.
"""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import re
import stat
import struct
from zipfile import BadZipFile, ZipFile
from zlib import error as ZlibError


TARGETS = {'win32-x64': 'Windows-x64', 'darwin-arm64': 'macOS-arm64', 'darwin-x64': 'macOS-x64'}
STARTER = '308b9e6624eaea0a3116dd9db215ddd2aed00969e19883912638b611f62ee865'
VERSION = (r'(?:0|[1-9][0-9]{0,3})(?:\.(?:0|[1-9][0-9]?)){2}'
           r'(?:-rc\.([1-9][0-9]{0,2})|-preview\.[1-9][0-9]*)?')
NOTICES = {
    'THIRD-PARTY.txt', 'licenses/room.txt', 'licenses/readers.txt', 'licenses/npm.txt',
    'licenses/MPL-2.0.txt', 'licenses/ocr-components.txt', 'licenses/pdf-lib.txt',
    'licenses/ts-fsrs-MIT.txt', 'licenses/caitun-speex-MIT.txt', 'licenses/libspeex-BSD.txt',
    'fonts/SourceSerif4-OFL.txt', 'assets/pdf-support/LICENSE', 'assets/ocr/NOTICE.txt',
    'assets/ocr/tesseract-license.txt', 'assets/ocr/tesseract-core-license.txt',
    'fr/LICENSE.txt', 'en/NOTICE.txt', 'de/NOTICE.txt', 'en-plus/NOTICE.txt',
    'en-lex/NOTICE.txt', 'la/NOTICE.txt', 'grc/NOTICE.txt',
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(stream):
    h = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
        h.update(chunk)
    return h.hexdigest()


def safe_name(name):
    return (not re.search(r'[\x00-\x1f:\\]', name)
            and all(part not in ('', '.', '..') for part in name.split('/')))


def checksums(folder):
    paths = [folder / n for n in ('SHA256SUMS', 'SHA256SUMS.txt') if (folder / n).is_file()]
    require(len(paths) == 1 and not paths[0].is_symlink(), 'Expected one SHA256SUMS or SHA256SUMS.txt')
    sums = {}
    seen = set()
    for line in paths[0].read_text(encoding='utf-8').splitlines():
        checksum, _, name = line.partition('  ')
        require(re.fullmatch('[a-f0-9]{64}', checksum) and safe_name(name), 'Invalid checksum line')
        require(name.casefold() not in seen, f'Duplicate checksum for {name}')
        seen.add(name.casefold())
        sums[name] = checksum
    return sums


def channel(version):
    # Preview labels are external to the app version. A normal RC retains
    # its complete SemVer in the package, inventory and distribution names.
    base, _, preview = version.partition('-')
    return (base, preview) if preview.startswith('preview.') else (version, '')


def packages(sums, version, target):
    base, preview = channel(version)
    stem = f'Platinum-Dict-{base}-{TARGETS[target]}'
    if preview:
        choices = [[f'{stem}-{preview}-unsigned.zip']]
    else:
        suffix = '-Installer' if target == 'win32-x64' else ''
        extension = '.exe' if suffix else '.dmg'
        choices = [[stem + label + '.zip', stem + suffix + label + extension]
                   for label in ('', '-unsigned-with-starter')]
    matches = [names for names in choices if set(names) <= sums.keys()]
    require(len(matches) == 1, f'Expected one complete {version} set for {target}')
    return matches[0]


def verify_inventory(read, hashes, version, electron):
    inventory = json.loads(read('dist/licenses/inventory.json'))
    require(inventory['product'] == 'Platinum Dict' and inventory['version'] == version
            and inventory['electron'] == electron, 'Inventory version mismatch')
    files = inventory['files']
    require(isinstance(files, dict), 'Invalid inventory format')
    require(inventory['dictionaries'] == 8 and files['Platinum-Start-8.zip'] == STARTER,
            'Unknown starter dictionary pack')
    require(NOTICES <= files.keys(), f'Missing notices: {sorted(NOTICES - files.keys())}')
    for name, checksum in files.items():
        require(hashes.get('dist/' + name) == checksum and isinstance(checksum, str),
                f'Inventory checksum mismatch: {name}')
    credits = read('dist/licenses/readers.txt').decode().strip().split('\n\n')
    require(len(credits) == inventory['editions'] == 200 and
            len({s.partition(' · ')[0] for s in credits}) == len(credits) and
            all(len(s.splitlines()) == 4 and all(line.strip() for line in s.splitlines()) for s in credits),
            'Missing or duplicate reader credits')
    locks = {}
    for entry in inventory['lockEntries']:
        key = (entry['lock'], entry['path'])
        require(key not in locks and entry['integrity'] and entry['license'] and entry['version'],
                f'Incomplete or duplicate dependency: {key}')
        locks[key] = entry['version']
    require(locks.get(('desktop/package-lock.json', 'node_modules/electron')) == electron,
            'Electron lock mismatch')
    return files, {name for (lock, name) in locks if lock == 'sync/qr/package-lock.json'}


def verify_profile(read, hashes, files, qr, version, preview, app_id):
    package = json.loads(read('package.json'))
    require(package['version'] == version and package['productName'] == 'Platinum Dict'
            and package['main'] == 'main.cjs', 'Package version or entry point mismatch')
    main, preload = read('main.cjs').decode(), read('preload.cjs').decode()
    profile = 'Platinum Dict Preview' if preview else 'Platinum Dict'
    require(f"app.setName('{profile}')" in main and f"app.setAppUserModelId('{app_id}')" in main,
            'Profile identity mismatch')
    for path in ('runtime/private-beta.cjs', 'dist/BETA.txt', 'dist/licenses/beta-qr.txt'):
        require((path in hashes) == bool(preview), f'Wrong channel for {path}')
    markers = [('platinum:private-beta', main), ('platinumBeta', preload),
               ('platinum:private-beta', preload), ('Platinum Dict Preview', main)]
    for marker, source in markers:
        require((marker in source) == bool(preview), f'Wrong channel for {marker}')
    expected = {'node_modules/jsqr', 'node_modules/qrcode-generator'} if preview else set()
    require(qr == expected, 'Unexpected QR dependencies')
    if preview:
        require("app.setPath('userData',profile)" in main and
                "app.setPath('sessionData',app.getPath('userData'))" in main and
                "path.join(app.getPath('appData'),'Platinum Dict Preview')" in main,
                'Missing isolated Preview profile')
        require({'BETA.txt', 'licenses/beta-qr.txt'} <= files.keys() and
                read('dist/BETA.txt').startswith(f'Platinum {version} {preview} '.encode()),
                'Missing QR notice or incorrect Preview label')


def inspect_zip(path, target, version):
    base, preview = channel(version)
    win = target == 'win32-x64'
    root = 'Platinum Dict/' if win else 'Platinum Dict.app/Contents/'
    resources = root + ('resources/' if win else 'Resources/')
    licenses = root if win else resources + 'Electron-licenses/'
    app = resources + 'app/'
    app_id = 'org.platinumdict.desktop' + ('.preview' if preview else '')
    with ZipFile(path) as archive:
        seen = set()
        hashes = {}
        require(sum(i.file_size for i in archive.infolist()) < 2**30, 'Oversized package')
        for item in archive.infolist():
            name = item.filename
            key = name.rstrip('/').casefold()
            require(key not in seen and safe_name(key) and item.orig_filename == name,
                    f'Duplicate or unsafe ZIP path: {name}')
            seen.add(key)
            if name.startswith(app) and not item.is_dir():
                relative = name[len(app):]
                require(stat.S_ISREG(item.external_attr >> 16) and item.file_size and
                        not relative.endswith('.map') and relative != 'dist/sw.js',
                        f'Unexpected app entry: {name}')
                with archive.open(item) as source:
                    hashes[relative] = digest(source)

        def metadata(name):
            require(archive.getinfo(name).file_size < 8 * 1024 * 1024, f'Oversized metadata: {name}')
            return archive.read(name)

        def read(name):
            return metadata(app + name)

        require({'dist/index.html', 'dist/help.html', 'dist/help.en.html'} <= hashes.keys(),
                'Missing reader UI or help')
        require(resources + 'default_app.asar' not in archive.namelist(), 'Unexpected Electron sample')
        for notice in ('LICENSE', 'LICENSES.chromium.html'):
            require(archive.getinfo(licenses + notice).file_size, f'Missing Electron {notice}')
        electron = metadata(licenses + 'version').decode().strip()
        files, qr = verify_inventory(read, hashes, base, electron)
        verify_profile(read, hashes, files, qr, base, preview, app_id)
        binary = root + ('Platinum Dict.exe' if win else 'MacOS/Platinum Dict')
        with archive.open(binary) as exe:
            header = exe.read(4096)
        if win:
            pe = struct.unpack_from('<I', header, 60)[0]
            require(header[:2] == b'MZ' and header[pe:pe+6] == b'PE\x00\x00\x64\x86',
                    'Expected Windows x64')
        else:
            arch = 0x0100000c if target == 'darwin-arm64' else 0x01000007
            require(struct.unpack_from('<II', header) == (0xfeedfacf, arch), f'Expected {target}')
            info = plistlib.loads(metadata(root + 'Info.plist'))
            require(info['CFBundleIdentifier'] == app_id and
                    info['CFBundleShortVersionString'] == base.partition('-')[0] and
                    info['CFBundleVersion'] == base.replace('-rc.', 'fc'),
                    'macOS bundle ID or version mismatch')
    return hashes


def verify(folder, version, target=None):
    match = re.fullmatch(VERSION, version)
    require(match and int(match[1] or 0) <= 255,
            'Use major.minor.patch, major.minor.patch-rc.N (N = 1..255) or major.minor.patch-preview.N')
    sums = checksums(folder)
    selected = {t: packages(sums, version, t) for t in ([target] if target else TARGETS)}
    names = {name for group in selected.values() for name in group}
    if not target:
        present = {p.name for p in folder.iterdir() if p.name.startswith('Platinum-Dict-')}
        require(names == present == {n for n in sums if n.startswith('Platinum-Dict-')},
                'Missing, mixed or unexpected desktop packages')
        names = set(sums)
    for name in sorted(names):
        source = folder / name
        require(source.is_file() and source.resolve().is_relative_to(folder.resolve())
                and not source.is_symlink(), f'Expected a local regular file: {name}')
        with source.open('rb') as stream:
            require(digest(stream) == sums[name], f'SHA-256 mismatch: {name}')
    reference = None
    for current, group in selected.items():
        hashes = inspect_zip(folder / group[0], current, version)
        if reference is not None:
            require(reference == hashes, f'Client files differ across platforms: {current}')
        reference = hashes
    app_hash = hashlib.sha256(json.dumps(reference, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return {'version': version, 'targets': list(selected), 'verifiedFiles': len(names),
            'clientFiles': len(reference), 'clientInventorySha256': app_hash}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='Release directory containing SHA256SUMS or SHA256SUMS.txt')
    parser.add_argument('--version', required=True, help='Example: 1.0.0-rc.3')
    parser.add_argument('--target', choices=TARGETS, help='Only verify the selected platform packages')
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.folder, args.version, args.target), indent=2))
    except (OSError, ValueError, TypeError, KeyError, RuntimeError, BadZipFile,
            plistlib.InvalidFileException, struct.error, ZlibError) as error:
        parser.exit(1, f'Verification failed: {error}\n')
