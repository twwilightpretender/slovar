"""Cross-build a compressed UDIF/HFSX installer on Linux with no mounts or root privileges."""
import os
from pathlib import Path
from pathlib import PurePosixPath
import shutil
import stat
import subprocess
import tempfile
from zipfile import ZipFile

LAYOUT = Path(__file__).with_name('pack-tools') / 'finder.dsstore'
VOLUME = 'Platinum Dict'


def run(*args, capture=False):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if p.returncode:
        raise RuntimeError(f'{args[0]} returned {p.returncode}: {p.stdout[-1200:].decode(errors="replace")}')
    return p.stdout if capture else None


def verify_dmg(archive, image):
    """Check all regular files, links and executable modes with an independent UDIF reader."""
    seven = shutil.which('7z')
    listing = run(seven, 'l', '-slt', image, capture=True).decode()
    if 'Type = Dmg' not in listing or 'Type = HFS' not in listing:
        raise ValueError('Not a UDIF image with an HFS volume')
    modes = {}
    for chunk in listing.split('\n\n'):
        fields = dict(line.split(' = ', 1) for line in chunk.splitlines() if ' = ' in line)
        if 'Mode' in fields:
            modes[fields['Path']] = fields['Mode']
    with tempfile.TemporaryDirectory() as work, ZipFile(archive) as src:
        root = Path(work) / VOLUME
        run(seven, 'x', '-bd', '-o' + work, image)
        if (root / '.DS_Store').read_bytes() != LAYOUT.read_bytes():
            raise ValueError('Finder layout is missing')
        # 7-Zip deliberately rewrites absolute links when extracting; inspect its raw payload.
        shortcut = VOLUME + '/Applications'
        if not modes[shortcut].startswith('l') or run(seven, 'x', '-so', image, shortcut, capture=True) != b'/Applications':
            raise ValueError('Missing Applications link')
        for entry in src.infolist():
            if entry.is_dir():
                continue
            path = root / entry.filename
            actual = modes[VOLUME + '/' + entry.filename]
            mode = entry.external_attr >> 16
            if stat.S_ISLNK(mode):
                if not actual.startswith('l') or os.readlink(path).encode() != src.read(entry):
                    raise ValueError('Changed link ' + entry.filename)
            else:
                if not actual.startswith('-') or ('x' in actual) != bool(mode & 0o111):
                    raise ValueError('Changed permissions ' + entry.filename)
                with src.open(entry) as before, path.open('rb') as after:
                    while True:
                        block = before.read(1024 * 1024)
                        if after.read(1024 * 1024) != block:
                            raise ValueError('Changed contents ' + entry.filename)
                        if not block:
                            break


def dmg(archive, destination):
    with tempfile.TemporaryDirectory() as work, ZipFile(archive) as src:
        folder = Path(work) / 'source'
        image = Path(work) / 'volume.hfs'
        links = {'Applications': '/Applications'}
        executables = []
        size = 0
        # hfsplus addall dereferences links, so materialize them only within the disk image.
        for entry in src.infolist():
            path = PurePosixPath(entry.filename)
            if '..' in path.parts or path.is_absolute() or len(entry.filename) > 800 or not entry.filename.isascii():
                raise ValueError(f'Unsupported HFS source name: {entry.filename}')
            if entry.is_dir():
                continue
            if stat.S_ISLNK(entry.external_attr >> 16):
                links[entry.filename] = src.read(entry).decode()
            else:
                src.extract(entry, folder)
                if (entry.external_attr >> 16) & 0o111:
                    executables.append(entry.filename)
                size += entry.file_size
        shutil.copyfile(LAYOUT, folder / '.DS_Store')
        with image.open('xb') as disk:
            disk.truncate(((size + len(src.infolist()) * 4096) // 2**20 + 64) * 2**20)
        run('mkfs.hfsplus', '-s', '-v', VOLUME, image)
        run('hfsplus', image, 'addall', folder)
        for link, target in links.items():
            run('hfsplus', image, 'symlink', '/' + link, target)
        for path in executables:
            run('hfsplus', image, 'chmod', '0755', '/' + path)
        # On HFSX the Linux formatter can leave the root's folder count flag unset.
        # Let Apple's filesystem tool finalize our disposable image, then check read-only.
        run('fsck.hfsplus', '-y', '-f', image)
        run('fsck.hfsplus', '-n', '-f', image)
        run('dmg', 'build', image, destination)
    verify_dmg(archive, destination)
