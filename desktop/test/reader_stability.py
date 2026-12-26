"""xvfb-run -a python3 -u desktop/test/reader_stability.py /path/to/Platinum-Start

Linux Electron, disposable profile. Use the same heap limits as retention.py.
Report process memory and wall times separately as these depend on the host.
"""
from pathlib import Path
import signal
from statistics import median, quantiles
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from reader_desktop import active, tabs
from smoke import launch, pdf, ready


def pss_kib(pid):
    # Include the zygotes and their children. PSS apportions shared pages.
    tree = {}
    for row in subprocess.check_output(['ps', '-eo', 'pid=,ppid='], text=True).splitlines():
        child, parent = map(int, row.split())
        tree.setdefault(parent, []).append(child)
    pending = [pid]
    total = 0
    while pending:
        current = pending.pop()
        pending.extend(tree.get(current, []))
        with Path(f'/proc/{current}/smaps_rollup').open() as rollup:
            total += next(int(line.split()[1]) for line in rollup if line.startswith('Pss:'))
    return total


def checkpoint(label, page, client, process):
    client.send('HeapProfiler.collectGarbage')
    counts = client.send('Memory.getDOMCounters')
    counts['jsMiB'] = round(client.send('Runtime.getHeapUsage')['usedSize'] / 2**20, 2)
    counts['workers'] = len(page.workers)
    print(f'{label}, Electron PSS {pss_kib(process.pid)/1024:.1f} MiB', counts)
    return counts


def at_page(page, marker):
    # Waiting on a locator for a text span pins its old PDF canvas in DevTools.
    # Return only a boolean from the renderer, never a reference to the span.
    page.wait_for_function("""marker =>
        [...document.querySelectorAll('#reader-pdf-original [data-pdf-item]')]
            .some(el => el.textContent.includes(marker))""", arg=marker).dispose()
    assert page.locator('#reader-pdf-original canvas').count() == 1


def search(page, word):
    page.fill('#q', word)
    start = monotonic()
    page.press('#q', 'Enter')
    page.wait_for_function("""word => {
        if (document.querySelector('#out h1')?.textContent.toLowerCase() !== word) return false;
        const results = [...document.querySelectorAll('#out .card .body')]
            .map(el => el.shadowRoot?.querySelector('.entry')?.textContent).filter(Boolean);
        return results.length >= 2 && results.some(text => /[а-яё]/i.test(text));
    }""", arg=word).dispose()
    return (monotonic() - start) * 1000


def cycle(page, text, first_page):
    page.locator('.reader-book-nav > button').last.click()
    at_page(page, 'tournée')
    page.locator(active + ' + button').click()
    expect(page.locator(active)).to_have_text(text.stem)
    assert abs(page.locator('#reader-page').evaluate('el => el.scrollTop') - 721) < 2
    assert not page.locator('#reader-pdf-original canvas, .reader-pdf-markup').count()
    book = search(page, 'book')
    livre = search(page, 'livre')
    start = monotonic()
    # Select the saved section without importing another copy of the file.
    page.select_option('#reader-document', first_page, force=True)
    at_page(page, 'pensée')
    reopen = (monotonic() - start) * 1000
    expect(page.locator(tabs)).to_have_count(2)
    return book, livre, reopen


def run(pw, profile):
    text = profile / 'отрывок été.txt'
    text.write_text('The yellow bird and the silver key. A book in the sky.\n' * 100, encoding='utf8')
    source = profile / 'Пример.pdf'
    pdf['fixture'](source)
    errors = []
    with launch(pw, profile) as (page, _, process):
        page.on('pageerror', lambda error: errors.append(str(error)))
        start = monotonic()
        page.click('#desktop-folder')
        ready(page)
        print(f'First folder indexing {monotonic()-start:.2f} s')
        client = page.context.new_cdp_session(page)
        checkpoint('Indexed', page, client, process)
        process.send_signal(signal.SIGUSR2)
        expect(page.locator(active)).to_have_text(text.stem)
        page.locator('#reader-page').evaluate('el => el.scrollTop = 721')
        with page.expect_file_chooser() as picker:
            page.click('#reader-tab-open')
        picker.value.set_files(source)
        at_page(page, 'pensée')
        first_page = page.input_value('#reader-document')
        for _ in range(2):
            cycle(page, text, first_page)
        before = checkpoint('Warmed up', page, client, process)
        timings = []
        for i in range(1, 31):
            timings.append(cycle(page, text, first_page))
            if i % 10 == 0:
                after = checkpoint(f'Cycle {i}', page, client, process)
                assert after['workers'] == before['workers']
                assert after['documents'] <= before['documents'] + 1
                assert after['nodes'] < before['nodes'] + 200
                assert after['jsEventListeners'] < before['jsEventListeners'] + 25
                assert after['jsMiB'] < before['jsMiB'] + 10
                assert not errors, errors
        for label, samples in zip(('book', 'livre', 'Reopen PDF'), zip(*timings)):
            p95 = quantiles(samples, n=100, method='inclusive')[94]
            print(f'{label} median {median(samples):.0f} ms, p95 {p95:.0f} ms')
        page.locator('.reader-book-nav > button').last.click()
        at_page(page, 'tournée')

    start = monotonic()
    with launch(pw, profile) as (page, _, _process):
        page.on('pageerror', lambda error: errors.append(str(error)))
        ready(page)
        assert page.evaluate('__dbg.state.status.every(s => s.fromCache)')
        print(f'Restart through cached dictionaries {monotonic()-start:.2f} s')
        page.click('#pd-launcher [data-pd-action=reader]')
        at_page(page, 'tournée')
        expect(page.locator(tabs)).to_have_count(2)
        page.locator(tabs).first.click()
        expect(page.locator(active)).to_have_text(text.stem)
        assert abs(page.locator('#reader-page').evaluate('el => el.scrollTop') - 721) < 2
        assert not errors, errors
        print('Two book positions and eight dictionary caches restored')


if __name__ == '__main__':
    with TemporaryDirectory() as name, sync_playwright() as pw:
        run(pw, Path(name))
