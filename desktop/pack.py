#!/usr/bin/env python3
"""Build local Electron test archives. See PACKAGING.md. No npm dependencies."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import struct
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
NAME = 'Platinum Dict'
ELECTRON = '45.8.2'
# github.com/electron/electron/releases/download/v45.8.2/SHASUMS256.txt
RUNTIMES = {
    'win32-x64': ('Windows-x64', '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'),
    'darwin-arm64': ('macOS-arm64', '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e'),
    'darwin-x64': ('macOS-x64', '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f'),
}


def sha256(path):
    checksum = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            checksum.update(chunk)
    return checksum.hexdigest()


def runtime(cache, target):
    archive = cache / f'electron-v{ELECTRON}-{target}.zip'
    expected = RUNTIMES[target][1]
    if not archive.exists():
        url = f'https://github.com/electron/electron/releases/download/v{ELECTRON}/{archive.name}'
        with tempfile.TemporaryDirectory(dir=cache) as d:
            temp = Path(d) / archive.name
            subprocess.run(['curl', '--proto', '=https', '--proto-redir', '=https',
                            '--fail', '--location', '--retry', '2', '--connect-timeout', '20',
                            '--max-time', '600', '--output', str(temp), url], check=True)
            if sha256(temp) != expected:
                raise ValueError(f'Unexpected SHA-256 from {url}')
            temp.replace(archive)
    if sha256(archive) != expected:
        raise ValueError(f'Wrong SHA-256 for cached Electron: {archive}')
    return archive


def client():
    package = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
    if package['devDependencies']['electron'] != ELECTRON:
        raise ValueError('Update Electron version AND all three SHA-256 pins in pack.py')
    if package['main'] != 'main.cjs' or package['productName'] != NAME or package.get('dependencies'):
        raise ValueError('Check desktop entry point, product name and runtime dependencies')
    if not re.fullmatch(r'\d+\.\d+\.\d+', package['version']):
        raise ValueError('Use a numeric major.minor.patch version')
    # Never include desktop/, node_modules, lockfiles, caches or developer scripts wholesale.
    keep = ('name', 'productName', 'version', 'description', 'author', 'main')
    app = {'package.json': json.dumps({k: package[k] for k in keep}, ensure_ascii=False).encode()}
    paths = [ROOT / 'main.cjs', ROOT / 'preload.cjs', *sorted((ROOT / 'runtime').glob('*.cjs')),
             *sorted((ROOT / 'dist').rglob('*'))]
    for path in [ROOT / 'runtime', ROOT / 'dist', *paths]:
        rel = path.relative_to(ROOT)
        if path.is_symlink() or any(p.startswith('.') for p in rel.parts):
            raise ValueError(f'Unexpected link or hidden path in client: {rel}')
    for path in paths:
        if path.is_dir() or path.suffix == '.map':
            continue
        app[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    for key in ('main.cjs', 'preload.cjs', 'dist/index.html', 'dist/help.html', 'dist/app-icon-512.png'):
        if not app.get(key):
            raise ValueError(f'Missing {key}. Build desktop/dist before packaging.')
    if app['dist/help.html'] != (ROOT / 'help.html').read_bytes() or 'dist/sw.js' in app:
        raise ValueError('Stale or web-only assets. Run npm run build:desktop again.')
    return package['version'], app


def mac_info(original, version):
    info = plistlib.loads(original)
    info.update(CFBundleName=NAME, CFBundleDisplayName=NAME, CFBundleExecutable=NAME,
                CFBundleIdentifier='org.platinumdict.desktop',
                CFBundleShortVersionString=version, CFBundleVersion=version,
                LSApplicationCategoryType='public.app-category.education',
                CFBundleDocumentTypes=[
                    dict(CFBundleTypeName=label, CFBundleTypeRole='Viewer',
                         LSHandlerRank='Alternate', CFBundleTypeExtensions=[ext],
                         LSItemContentTypes=[uti])
                    for label, ext, uti in [('PDF', 'pdf', 'com.adobe.pdf'),
                                            ('EPUB', 'epub', 'org.idpf.epub-container'),
                                            ('Plain text', 'txt', 'public.plain-text')]])
    # The sample app is gone. Keep other Electron settings and all native binaries intact.
    integrity = info.get('ElectronAsarIntegrity', {})
    integrity.pop('Resources/default_app.asar', None)
    if not integrity:
        info.pop('ElectronAsarIntegrity', None)
    return plistlib.dumps(info)


def icns(png):
    # ic09 stores a 512x512 PNG directly, without resampling the original artwork.
    if png[:8] != b'\x89PNG\r\n\x1a\n' or struct.unpack_from('>II', png, 16) != (512, 512):
        raise ValueError('Expected app-icon-512.png to be a 512x512 PNG')
    return struct.pack('>4sI4sI', b'icns', len(png) + 16, b'ic09', len(png) + 8) + png


def archive(source, destination, target, version, app):
    windows = target == 'win32-x64'
    root = NAME + ('/' if windows else '.app/')
    resources = root + ('resources/' if windows else 'Contents/Resources/')
    with ZipFile(source) as src, ZipFile(destination, 'w', compression=ZIP_DEFLATED) as out:
        if src.read('version').decode().strip() != ELECTRON:
            raise ValueError('Unexpected Electron runtime version')
        for entry in src.infolist():
            name = entry.filename
            if name in ('resources/default_app.asar', 'Electron.app/Contents/Resources/default_app.asar'):
                continue
            if windows:
                path = root + (NAME + '.exe' if name == 'electron.exe' else name)
            elif name == 'Electron.app/Contents/MacOS/Electron':
                # Electron uses the executable basename to detect app.isPackaged.
                path = root + 'Contents/MacOS/' + NAME
            elif name.startswith('Electron.app/'):
                path = root + name.removeprefix('Electron.app/')
            else:
                path = resources + 'Electron-licenses/' + name

            # Preserve Mach-O bytes, executable bits and framework symlinks in the ZIP.
            info = ZipInfo(path)
            info.create_system = entry.create_system
            info.external_attr = entry.external_attr
            info.compress_type = entry.compress_type
            if name == 'Electron.app/Contents/Info.plist':
                out.writestr(info, mac_info(src.read(entry), version))
            elif name == 'Electron.app/Contents/Resources/electron.icns':
                out.writestr(info, icns(app['dist/app-icon-512.png']))
            else:
                with src.open(entry) as inp, out.open(info, 'w') as dest:
                    shutil.copyfileobj(inp, dest, length=1024 * 1024)
        if windows:
            icon = ZipInfo(resources + 'platinum.ico')
            icon.external_attr = 0o100644 << 16
            out.writestr(icon, (ROOT / 'icons/platinum.ico').read_bytes(), compress_type=ZIP_DEFLATED)
        for name, content in app.items():
            info = ZipInfo(resources + 'app/' + name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, content, compress_type=ZIP_DEFLATED)
    with ZipFile(destination) as result:
        bad = result.testzip()
        if bad:
            raise ValueError(f'Invalid CRC for {bad}')
        if len(result.namelist()) != len(set(result.namelist())):
            raise ValueError('Duplicate ZIP entry')
        for name, expected in app.items():
            if result.read(resources + 'app/' + name) != expected:
                raise ValueError(f'Changed data for {name}')


def installer(portable, destination, version):
    """Compile NSIS without elevation. Validate every packaged file with 7-Zip."""
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        with ZipFile(portable) as src:
            src.extractall(work)
        base = work / NAME
        files = sorted(p.relative_to(base) for p in base.rglob('*') if p.is_file())
        folders = sorted({folder for f in files for folder in f.parents if folder.parts}, reverse=True)
        for rel in files:
            if re.search(r'[\x00-\x1f"$:*?<>|\\]', rel.as_posix()):
                raise ValueError(f'Unsafe NSIS filename: {rel}')
        # An uninstall only removes known app files. Leave unrelated user files intact.
        commands = [f'Delete "$INSTDIR\\{path}"' for path in files]
        commands.extend(f'RMDir "$INSTDIR\\{path}"' for path in folders)
        (work / 'remove.nsh').write_text('\n'.join(commands).replace('/', '\\') + '\n', encoding='utf-8')
        shutil.copyfile(ROOT / 'pack-win.nsi', work / 'setup.nsi')
        subprocess.run(['makensis', '-V2', '-WX', f'-DVERSION={version}', 'setup.nsi'], cwd=work, check=True)
        setup = work / 'PlatinumDictWizard.exe'
        subprocess.run([shutil.which('7z') or '7z', 'x', '-tNsis', '-bd', '-oextracted', 'PlatinumDictWizard.exe'], cwd=work, check=True,
                       stdout=subprocess.DEVNULL)
        for path in files:
            if sha256(work / 'extracted' / path) != sha256(base / path):
                raise ValueError(f'Installer payload mismatch: {path}')
        shutil.copyfile(setup, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', choices=list(RUNTIMES), action='append', help='Repeat to build a subset')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--cache', type=Path, default=Path.home() / '.cache' / 'platinum-electron')
    parser.add_argument('--installer', action='store_true', help='Add per-user Windows setup (NSIS and 7z)')
    args = parser.parse_args()
    if args.installer and not all(shutil.which(cmd) for cmd in ('makensis', '7z')):
        parser.error('--installer requires makensis and 7z with NSIS support')
    version, app = client()
    args.out.mkdir(parents=True, exist_ok=True)
    args.cache.mkdir(parents=True, exist_ok=True)
    for target in args.target or RUNTIMES:
        source = runtime(args.cache, target)
        stem = f'Platinum-Dict-{version}-{RUNTIMES[target][0]}'
        print(f'Building {stem} with Electron {ELECTRON}', flush=True)
        with tempfile.TemporaryDirectory(dir=args.out) as temp:
            path = Path(temp) / (stem + '.zip')
            archive(source, path, target, version, app)
            products = [path]
            if target == 'win32-x64' and args.installer:
                setup = Path(temp) / (stem + '-Installer.exe')
                installer(path, setup, version)
                products.append(setup)
            for product in products:
                print(f'{sha256(product)}  {product.name}', flush=True)
                os.replace(product, args.out / product.name)


if __name__ == '__main__':
    main()
