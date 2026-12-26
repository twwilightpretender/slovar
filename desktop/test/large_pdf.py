"""Near-limit PDF import, annotation and restart. Run as for smoke.py.

The test creates synthetic pages inside the temporary profile. No book,
raster file or personal profile is needed. Keep ~1 GiB of scratch space.
"""

from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

import fitz
from playwright.sync_api import expect, sync_playwright
from smoke import launch, pdf

PAGES = 490
NOTE = "Проверено на первой странице"


def digest(path):
    h = sha256()
    with path.open('rb') as stream:
        while block := stream.read(1024 * 1024):
            h.update(block)
    return h.digest()


def marker(n):
    return f'Platinum reader page {n:03d}'


def fixture(path):
    with fitz.open() as doc:
        for n in range(1, PAGES + 1):
            page = doc.new_page(width=565, height=735)
            page.insert_text((55, 75), marker(n), fontsize=18)
            page.insert_text((55, 105), 'An independent test of the reading library.', fontsize=14)
            if n == 1 or n % 10 == 0:
                # A different uncompressed RGB raster on each illustrated page.
                row = b''.join(bytes(((x+n) % 255, (x//7+n) % 255, (x//2+n) % 255))
                               for x in range(960))
                pix = fitz.Pixmap(fitz.csRGB, 960, 696, row * 696, False)
                page.insert_image(fitz.Rect(55, 145, 505, 493), pixmap=pix)
            if n == PAGES:
                # Dense selectable text under the open annotation palette
                # used to intercept clicks on otherwise visible swatches.
                for y in range(125, 725, 14):
                    page.insert_text((42, y), 'A line of text underneath the annotation toolbar.', fontsize=14)
        doc.save(path, deflate=False)
    mib = path.stat().st_size / 2**20
    print(f'Generated {PAGES} pages with 50 unique raster images, {mib:.2f} MiB')
    assert 95 < mib < 100


def at(page, n):
    item = page.locator('#reader-pdf-original [data-pdf-item]').filter(has_text=marker(n))
    expect(item).to_be_visible(timeout=90000)
    expect(page.locator('.reader-book-nav > span')).to_have_text(f'{n} / {PAGES}')
    assert page.locator('#reader-pdf-original canvas').evaluate('el=>el.width>200 && el.height>200')


def go(page, n):
    page.click('#reader-book-tools')
    field = page.locator('#reader-book-dialog input[type=search]')
    field.fill(str(n))
    field.press('Enter')
    at(page, n)


def verify_copy(output):
    with fitz.open(output) as doc:
        assert len(doc) == PAGES
        assert sum(len(p.get_images()) for p in doc) == 50
        assert all(marker(page.number+1) in page.get_text() for page in doc)
        first, last = doc[0], doc[-1]
        assert ('Highlight', NOTE) in [(a.type[1], a.info['content']) for a in first.annots()]
        assert 'Underline' in [a.type[1] for a in last.annots()]


def run(pw, profile):
    source = profile / 'Большая книга.pdf'
    fixture(source)
    before = digest(source)
    start = monotonic()
    with launch(pw, profile, source) as (page, _, _process):
        at(page, 1)
        expect(page.locator('#reader-document')).to_be_enabled(timeout=90000)
        print(f'Start and import took {monotonic()-start:.2f}s')
        pdf['select'](page, marker(1))
        page.click('#reader-pdf-highlight')
        page.click('.reader-pdf-pin[data-kind=Highlight]')
        pdf['comment'](page, NOTE)
        go(page, 260)
        go(page, PAGES)
        pdf['annotate'](page, marker(PAGES))
        print('Visited pages 1, 260 and 490, highlighted first and underlined last')
        start = monotonic()
        page.click('#reader-pdf-save')
        output = source.with_name(source.stem + '-annotated.pdf')
        while monotonic()-start < 90:
            if output.exists() and output.stat().st_size > 0:
                with output.open('rb') as stream:
                    stream.seek(max(0, output.stat().st_size-128))
                    if b'%%EOF' in stream.read():
                        break
            page.wait_for_timeout(200)
        verify_copy(output)
        assert before == digest(source)
        print(f'Save and independent verification took {monotonic()-start:.2f}s')
        print(f'All {PAGES} page markers, 50 image references and both annotations verified')
    with launch(pw, profile) as (page, _, _process):
        if page.locator('#desktop-welcome[open]').count():
            page.click('#desktop-skip')
        page.click('#pd-launcher [data-pd-action=reader]')
        at(page, PAGES)
        page.wait_for_selector('.reader-pdf-pin[data-kind=Underline]')
        go(page, 1)
        expect(page.locator('.reader-pdf-pin[data-kind=Highlight]')).to_have_attribute('title', NOTE)
        assert before == digest(source)
        print('Position, annotations and Cyrillic note restored after restart, original unchanged')


if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw, Path(name))
