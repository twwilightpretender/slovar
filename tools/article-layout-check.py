"""Inspect sampled local entries with the public app, without a server account.

Requires a built site, Python 3.10+, Playwright and Chromium. Each profile is
ephemeral. The default JSON report contains no source paths, headings or text.
Optional screenshots may contain dictionary content. Keep those local.
"""
import argparse
import contextlib
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading

from playwright.sync_api import Error as BrowserError, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextlib.contextmanager
def serve(path):
    with ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=path)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


# Browse visible records, then open by index rather than headword, preserving
# homonyms and avoiding the fuzzy/normalized lookup of other dictionaries.
CATALOGUE = """(listNames) => {
    const {sources,status}=window.__dbg.state;
    return sources.map((s,i)=>({
        index:i, format:s.format, ready:status[i]?.s==='ready',
        ...(listNames? {name:s.main.name}: {})
    }));
}"""
SAMPLE = """async ([number,samples]) => {
    const {sources,thematicGeneration:generation}=window.__dbg.state;
    const sourceId=sources[number].id;
    const {total}=await window.__dbg.call({t:'browse',sourceId,generation,offset:0,prefix:'',locale:'en'});
    // Browsing is sorted, duplicates keep their unique record IDs.
    const n=Math.min(total,samples);
    return Array.from({length:n},(_,i)=>n===1?Math.floor(total/2):Math.round(i*(total-1)/(n-1)));
}"""
OPEN = """async ([number,offset]) => {
    const {sources,thematicGeneration:generation}=window.__dbg.state;
    const sourceId=sources[number].id;
    const response=await window.__dbg.call({t:'browse',sourceId,generation,offset,prefix:'',locale:'en'});
    const {entry,h}=response.items[0];
    const {parts}=await window.__dbg.call({t:'source-entry',sourceId,generation,entry});
    if(parts.length!==1||parts[0]?.dict!==number||parts[0].entries[0]?.entryId!==entry)
        throw Error('record identity mismatch');
    await window.__dbg.show(h,h,undefined,{parts,exact:true});
    const host=document.querySelector('#out .card .body');
    const art=host?.shadowRoot?.querySelector('.art');
    const toggle=host?.shadowRoot?.querySelector('.article-presentation-toggle');
    if(!art||!toggle||art.querySelector('.article-error'))throw Error('article missing');
    const signature=()=>JSON.stringify([art.textContent,...Array.from(art.querySelectorAll(
        'a,table,th,td,b,strong,i,em,br,img,audio,video,svg,sup,sub,ruby,rt'
    ),e=>[e.localName,e.getAttribute('href'),e.getAttribute('alt'),e.getAttribute('rowspan'),e.getAttribute('colspan')])]);
    const baseline=signature();
    const density=document.querySelector('#article-density');
    window.checkSample=async mode=>{
        const original=mode==='original';
        if((toggle.getAttribute('aria-pressed')==='true')!==original)toggle.click();
        if(!original){
           density.value=mode;
           density.dispatchEvent(new Event('change'));
        }
        await document.fonts.ready;
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const reflow=el=>Math.max(0,el.scrollWidth-el.clientWidth);
        const header=host.closest('.card').querySelector('header');
        const title=header.querySelector('b');
        const label=document.createRange();
        label.selectNodeContents(title);
        // Reject accidental splitting of a short name by a long path.
        const titleWrapped=title.innerText.length<=12 &&
          label.getBoundingClientRect().height>1.8*parseFloat(getComputedStyle(title).fontSize);
        const metrics={
            mode, preserved:signature()===baseline,
            selected:original?!art.classList.contains('ap-custom'):
                art.classList.contains('ap-custom')&&art.dataset.apDensity===mode,
            visible:art.offsetWidth>0&&art.offsetHeight>0&&!!(art.innerText.trim()||art.querySelector('img,svg,video,audio')),
            headerOverflow:reflow(header), titleWrapped, hostOverflow:reflow(host), pageOverflow:reflow(document.documentElement)
        };
        return metrics;
    };
    return entry;
}"""


def inspect(browser, base, args, view, width):
    name = f'{view}-{width}'
    with browser.new_context(viewport={'width': width, 'height': 850}, has_touch=width < 500,
                             service_workers='block', reduced_motion='reduce') as context:
        context.route('**/*', lambda r: r.continue_() if r.request.url.startswith((base, 'blob:', 'data:')) else r.abort())
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda _: errors.append('pageerror'))
        page.set_default_timeout(30000)
        page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
        page.goto(base + '?platinum=' + str(int(view == 'Platinum')), wait_until='domcontentloaded')
        if view == 'Platinum':
            menu = page.locator('#pd-launcher[open]')
            menu.locator('.pd-choice button').nth(int(width < 500)).click()
            menu.locator('[data-pd-action="search"]').click()
        page.locator('#fallback').set_input_files(str(args.library))
        page.wait_for_function('''() => {
            const s=window.__dbg?.state;
            return s?.ready && s.sources.length && s.sources.every((_,i)=>['ready','error'].includes(s.status[i]?.s));
        }''', timeout=args.timeout * 1000)
        rows = page.evaluate(CATALOGUE, args.names)
        issues = 0
        total = 0
        for row in rows:
            results = row['samples'] = []
            number = row['index']
            if not row['ready']:
                issues += 1
                continue
            try:
                offsets = page.evaluate(SAMPLE, [number, args.samples])
            except BrowserError:
                issues += 1
                row['error'] = 'index unavailable'
                continue
            if not offsets:
                issues += 1
                row['error'] = 'no visible entries'
            for offset in offsets:
                sample = {'offset': offset, 'modes': []}
                results.append(sample)
                total += 1
                try:
                    sample['entry'] = page.evaluate(OPEN, [number, offset])
                    for mode in ('book', 'original', 'compact'):
                        found = page.evaluate('mode=>window.checkSample(mode)', mode)
                        sample['modes'].append(found)
                        if (not found['visible'] or not found['preserved'] or not found['selected']
                                or found['titleWrapped']
                                or max(found['headerOverflow'], found['hostOverflow'], found['pageOverflow']) > 2):
                            issues += 1
                            found['issue'] = True
                        if args.screenshots:
                            target = args.output / f'{name}-{number:03}-{offset}-{mode}.png'
                            page.screenshot(path=target)
                except BrowserError:
                    # No exception message: the browser may include dictionary text.
                    sample['error'] = 'cannot render'
                    issues += 1
        if args.expected and len(rows) != args.expected:
            issues += 1
        print(name, 'sources', len(rows), 'samples', total, 'issues', issues, 'page errors', len(errors), flush=True)
        return {'mode': view, 'width': width, 'issues': issues, 'pageErrors': len(errors), 'sources': rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('library', type=Path)
    parser.add_argument('output', type=Path, help='New directory outside the library and build')
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--samples', type=int, default=3, help='Visible records per source, first through last')
    parser.add_argument('--expected', type=int, help='Also verify that this many sources were recognized')
    parser.add_argument('--timeout', type=int, default=300, help='Indexing timeout in seconds per profile')
    parser.add_argument('--names', action='store_true', help='Include dictionary filenames in the local report')
    parser.add_argument('--screenshots', action='store_true', help='Write article screenshots. These contain source data.')
    args = parser.parse_args()
    args.library, args.dist, args.output = [path.resolve() for path in (args.library, args.dist, args.output)]
    if not args.library.is_dir() or not (args.dist / 'index.html').is_file():
        parser.error('Specify a dictionary folder and a built public site')
    if args.samples < 1 or args.timeout < 1 or (args.expected is not None and args.expected < 1):
        parser.error('Numeric arguments must be positive')
    if args.output.is_relative_to(args.library) or args.output.is_relative_to(args.dist):
        parser.error('Save the report outside the library and build')
    if args.dist.is_relative_to(args.library) or args.library.is_relative_to(args.dist):
        parser.error('Keep source files outside the public site')
    if args.output.exists():
        parser.error('Choose a new report directory')
    args.output.mkdir(mode=0o700, parents=True, exist_ok=False)
    report = []
    with serve(args.dist) as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('SLOVAR_BROWSER', '/usr/bin/chromium'))
        try:
            for view in ('Classic', 'Platinum'):
                for width in (390, 1366):
                    report.append(inspect(browser, base, args, view, width))
                    (args.output / 'layouts.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        finally:
            browser.close()
    if any(test['issues'] or test['pageErrors'] for test in report):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
