"""Alternate two local Pages builds against the same generated GLS article.

Run with python3 tools/article-benchmark.py --previous /path/to/old/dist
The first two layouts per build warm up the local index and browser.
"""
import argparse
import os
from pathlib import Path
import runpy
import statistics
import tempfile

from playwright.sync_api import sync_playwright


serve = runpy.run_path(str(Path(__file__).with_name('reader-pdf-annotations-check.py')))['serve']
FRAGMENT = ('<div class="m m1"><b>1.</b> <span class="p">verbe</span> <b>parler</b> '
            '<span class="trn" style="color:#002a51">говорить</span></div>'
            '<div class="m m3"><span class="ex"><i>Je voudrais parler au professeur.</i></span></div>')
MEASURE = """async n => {
    await window.__dbg.show('absent'+n);
    await new Promise(requestAnimationFrame);
    const start = performance.now();
    await window.__dbg.show('parler');
    const art = document.querySelector('#out .card .body').shadowRoot.querySelector('.art');
    if (!art || !art.offsetHeight || art.querySelectorAll('.m').length !== 5000) throw Error('Article missing');
    await new Promise(requestAnimationFrame);
    return performance.now() - start;
}"""


def open_sample(browser, url, width, sample):
    page = browser.new_page(viewport={'width': width, 'height': 844}, service_workers='block')
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith((url, 'blob:', 'data:')) else r.abort())
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no');localStorage.setItem('theme','dark');")
    page.goto(url + '?platinum=0')
    page.wait_for_function('!!window.__dbg')
    page.set_input_files('#fallback', sample)
    page.wait_for_function('window.__dbg.state.ready && window.__dbg.state.sources.length === 1')
    return page


def compare(browser, urls, width, sample, rounds):
    pages = {k: open_sample(browser, url, width, sample) for k, url in urls.items()}
    times = {k: [] for k in pages}
    for i in range(rounds + 2):
        for key in (pages if i % 2 else reversed(pages)):
            page = pages[key]
            page.bring_to_front()
            ms = page.evaluate(MEASURE, i)
            if i >= 2:
                times[key].append(round(ms, 1))
    for page in pages.values():
        page.context.close()
    print(width, 'measurements', times, 'ms median',
          {k: round(statistics.median(v), 2) for k, v in times.items()}, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--current', type=Path, default=Path('dist'))
    parser.add_argument('--previous', type=Path, required=True)
    parser.add_argument('--rounds', type=int, default=12)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error('At least one measurement required')
    with tempfile.TemporaryDirectory() as sample, serve(args.current.resolve()) as current, \
            serve(args.previous.resolve()) as old, sync_playwright() as pw:
        (Path(sample) / 'Makarov.gls').write_text('### Glossary section:\nparler\n' + FRAGMENT * 2500 + '\n', encoding='utf-8')
        browser = pw.chromium.launch(executable_path=os.environ.get('SLOVAR_BROWSER', '/usr/bin/chromium'))
        try:
            for width in [1366, 320]:
                compare(browser, {'old': old, 'current': current}, width, sample, args.rounds)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
