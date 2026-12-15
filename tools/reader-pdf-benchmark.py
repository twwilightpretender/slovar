"""Local benchmark for two synthetic PDFs and an optional previous web build.

python3 tools/reader-pdf-benchmark.py --current dist --previous /path/to/old/dist
Requires PyMuPDF, Playwright and Chromium (SLOVAR_BROWSER overrides the binary).
A fresh browser context measures each build. Service workers are blocked so a
same-origin upgrade can change the shell without clearing localStorage or IDB.
"""
import argparse
import contextlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import statistics
import tempfile
import threading
from urllib.parse import urlsplit

import fitz
from playwright.sync_api import sync_playwright


class Static(SimpleHTTPRequestHandler):
    def __init__(self, request, address, server):
        super().__init__(request, address, server, directory=server.root)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


@contextlib.contextmanager
def serve():
    with ThreadingHTTPServer(('127.0.0.1', 0), Static) as server:
        runner = threading.Thread(target=server.serve_forever, daemon=True)
        runner.start()
        try:
            yield server, 'http://127.0.0.1:%d/' % server.server_port
        finally:
            server.shutdown()
            runner.join()


BOOKS = [
    ('Alpes', 160, 'La lumière du matin éclaire les grandes routes de la vallée.'),
    ('Rhein', 184, 'Zwischen den Bergen liegt eine kleine Stadt am breiten Fluss.'),
]
TARGET = 137
PASSAGE = f'{TARGET:03d}.52 {BOOKS[0][2]}'
COMMENT = 'Тест переноса старой цитаты'


def header(title, page):
    return f'{title} page {page:03d}'


def fixture(folder, title, pages, body):
    path = folder / (title + '.pdf')
    with fitz.open() as pdf:
        pdf.set_metadata({'title': title})
        for i in range(1, pages + 1):
            page = pdf.new_page(width=600, height=920)
            lines = [header(title, i)] + [f'{i:03d}.{j:02d} {body}' for j in range(1, 53)]
            page.insert_text((38, 40), '\n'.join(lines), fontsize=11, lineheight=1.44)
        pdf.save(path, expand=1)
    with fitz.open(path) as pdf:
        size = sum(len(page.get_text()) for page in pdf)
    return dict(pages=pages, chars=size, bytes=path.stat().st_size)


def start_page(context, url):
    page = context.new_page()
    page.add_init_script("localStorage.setItem('pd-public-analytics-basic-v3','no')")
    page.set_default_timeout(20000)
    page.on('pageerror', lambda e: print('Page error:', str(e)[:150]))
    page.goto(url + '?platinum=1', wait_until='domcontentloaded')
    page.wait_for_function("""()=>document.querySelector('#reader-file')?.onchange &&
      document.querySelector('#pd-launcher[open],.workspace[data-reader=reading]')""")
    if page.locator('#pd-launcher[open]').count():
        if page.locator('#pd-launcher .pd-choice').count():
            page.locator('#pd-launcher .pd-choice button').last.tap()
        page.locator('#pd-launcher [data-pd-action=reader]').tap()
    page.wait_for_selector('.workspace[data-reader=reading] #reader-panel')
    page.evaluate("""async()=>{
      await document.fonts.ready;
      window.peakCanvas=0;
      const host=document.querySelector('#reader-pdf-original');
      const count=()=>window.peakCanvas=Math.max(window.peakCanvas,host.querySelectorAll('canvas').length);
      new MutationObserver(count).observe(host,{childList:true,subtree:true});count();
      window.afterRender=(text,quote='')=>new Promise((resolve,reject)=>{
        const ready=()=>{
          if(performance.now()-window.started>30000){
            const s=getSelection(),bounds=host.getBoundingClientRect();
            const r=s.rangeCount?s.getRangeAt(0).getBoundingClientRect():null;
            reject(Error('Timed out waiting for '+text+' '+JSON.stringify({
              error:document.querySelector('#reader-error').textContent.slice(0,120),
              showing:host.querySelector('[data-pdf-item]')?.textContent?.slice(0,40),
              exactQuote:s.toString()===quote, range:[r?.top,r?.bottom], host:[bounds.top,bounds.bottom],
              scroll:[host.scrollTop,host.clientHeight,host.scrollHeight]})));
            return;
          }
          const canvas=host.querySelector('canvas'),s=getSelection();
          const selected=!quote||s.toString()===quote&&host.contains(s.anchorNode);
          if(selected&&canvas?.offsetWidth&&canvas.style.visibility!=='hidden'&&
            !document.querySelector('#reader-document').disabled&&
            host.querySelector('[data-pdf-item]')?.textContent===text){
            requestAnimationFrame(()=>resolve(Math.round(performance.now()-window.started)));
          }else requestAnimationFrame(ready);
        };
        requestAnimationFrame(ready);
      });
      // Start import timing at the actual file input change, excluding the
      // test harness's file transfer and the OS file chooser.
      document.querySelector('#reader-file').addEventListener('change',()=>window.started=performance.now(),true);
    }""")
    return page


def heap(cdp):
    cdp.send('HeapProfiler.collectGarbage')
    return round(cdp.send('Runtime.getHeapUsage')['usedSize'] / 1048576, 2)


def switch(page, title, number):
    return page.evaluate("""([title,n,text])=>{
        const lib=JSON.parse(localStorage.getItem('reader-library-v1'));
        const id=lib.documents.find(x=>x.book?.title===title&&x.book.page===n).id;
        const picker=document.querySelector('#reader-document');
        if(picker.value===id)throw Error('Expected to change document');
        window.started=performance.now();picker.value=id;picker.dispatchEvent(new Event('change'));
        return window.afterRender(text);
    }""", [title, number, header(title, number)])


def save_quote(page):
    # Text mode produces the same coordinate-free citation on both builds.
    page.locator('#reader-pdf-text').tap()
    page.evaluate("""quote=>{
      const root=document.querySelector('#reader-page'),text=root.textContent;
      const start=text.lastIndexOf(quote),end=start+quote.length;
      if(start<0)throw Error('Missing fixture text');
      const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),range=document.createRange();
      let offset=0;
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        const next=offset+node.length;
        if(start>=offset&&start<next)range.setStart(node,start-offset);
        if(end<=next){range.setEnd(node,end-offset);break;}
        offset=next;
      }
      getSelection().removeAllRanges();getSelection().addRange(range);
      if(getSelection().toString()!==quote)throw Error('Inexact selection');
    }""", PASSAGE)
    page.once('dialog', lambda d: d.accept(COMMENT))
    page.locator('.reader-research >button:nth-child(2)').tap()
    page.locator('#reader-notes article').filter(has_text=COMMENT).wait_for()
    page.locator('.reader-notes-head button').last.tap()
    page.locator('#reader-pdf-mode').tap()
    page.wait_for_selector('#reader-pdf-original [data-pdf-item]')


def jump(page):
    page.locator('.reader-research button[aria-controls=reader-notes]').tap()
    article = page.locator('#reader-notes article').filter(has_text=COMMENT)
    article.wait_for()
    return article.evaluate("""async(article,[text,quote])=>{
      if(article.querySelector('blockquote').textContent!==quote)throw Error('Citation changed');
      window.started=performance.now();
      article.querySelector('button').click();
      const ms=await window.afterRender(text,quote);
      // Mobile selection controls can shrink the visible page asynchronously.
      // Measure settled visibility separately from the time to exact selection.
      await new Promise(resolve=>setTimeout(resolve,200));
      const s=getSelection(),host=document.querySelector('#reader-pdf-original');
      if(s.toString()!==quote||!host.contains(s.anchorNode))throw Error('Selection lost after layout');
      const box=s.getRangeAt(0).getBoundingClientRect(),bounds=host.getBoundingClientRect();
      return {ms,visible:box.bottom<=bounds.bottom&&box.top>=bounds.top};
    }""", [header('Alpes', TARGET), PASSAGE])


def scroll(page):
    # Increase the scale to ensure at least 280 CSS pixels of vertical travel.
    page.locator('#reader-settings-toggle').tap()
    for _ in range(3):
        page.locator('#reader-pdf-plus').tap()
    page.locator('#reader-settings-toggle').tap()
    page.wait_for_selector('#reader-pdf-original [data-pdf-item]')
    page.wait_for_timeout(300)
    return page.evaluate("""async()=>{
      const host=document.querySelector('#reader-pdf-original'),distance=280;
      if(host.scrollHeight-host.clientHeight<distance)throw Error('Insufficient scroll range');
      const frame=()=>new Promise(requestAnimationFrame),times=[];
      host.scrollTop=0;await frame();
      let last=await frame(),peak=0;
      for(let i=1;i<=90;i++){
        host.scrollTop=Math.round(distance*(1-Math.abs(i/45-1)));
        peak=Math.max(peak,host.scrollTop);
        const t=await frame();times.push(t-last);last=t;
      }
      if(peak!==distance||host.scrollTop!==0)throw Error('Scroll failed');
      times.sort((a,b)=>a-b);
      return {fps:+(90000/times.reduce((a,b)=>a+b)).toFixed(1),p95_ms:+times[85].toFixed(1),
        max_ms:+times[89].toFixed(1),over_32ms:times.filter(x=>x>32).length};
    }""")


def snapshot(page):
    return page.evaluate("""async()=>{
      const library=JSON.parse(localStorage.getItem('reader-library-v1'));
      const docs=library.documents.filter(d=>d.book);
      const notes=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('slovar-reader-research-v1');
        req.onerror=()=>reject(req.error);req.onsuccess=()=>{
          const db=req.result,r=db.transaction('notes').objectStore('notes').getAll();
          r.onerror=()=>reject(r.error);r.onsuccess=()=>{db.close();resolve(r.result)};
        };
      });
      return {ids:docs.map(d=>d.id),notes};
    }""")


def run(browser, server, url, root, files, upgrade=None):
    server.root = root
    context = browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=2,
                                  is_mobile=True,has_touch=True,service_workers='block')
    context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url) else route.abort())
    try:
        page = start_page(context,url)
        cdp = context.new_cdp_session(page)
        initial = heap(cdp)
        opens = []
        for title, _, _ in BOOKS:
            page.locator('#reader-file').set_input_files(files / (title+'.pdf'))
            opens.append(page.evaluate('text=>window.afterRender(text)',header(title,1)))
        after_import = heap(cdp)
        switches = []
        for _ in range(3):
            switches.extend([switch(page,'Alpes',1),switch(page,'Rhein',1)])
        switch(page,'Alpes',TARGET)
        save_quote(page)
        jumps = []
        for _ in range(3):
            switch(page,'Alpes',1)
            jumps.append(jump(page))
        scrolling = scroll(page)
        switch(page,'Rhein',1)
        final = heap(cdp)
        state = snapshot(page)
        assert len(state['ids'])==sum(n for _,n,_ in BOOKS)
        assert len(state['notes'])==1 and not state['notes'][0].get('pdf')
        assert state['notes'][0]['page']==TARGET and state['notes'][0]['quote']==PASSAGE
        peak = page.evaluate('window.peakCanvas')
        assert peak==1, peak
        result = dict(open_ms=opens,switch_ms=switches,jump_ms=[j['ms'] for j in jumps],
                      visible_jumps=sum(j['visible'] for j in jumps),heap_mib=[initial,after_import,final],
                      scroll=scrolling,peak_canvas=peak)
        if upgrade:
            page.close()
            server.root = upgrade
            page = start_page(context, url)
            page.wait_for_selector('#reader-pdf-save')
            assert urlsplit(page.url).netloc==urlsplit(url).netloc
            assert snapshot(page)==state
            if page.locator('[data-pdf-item]').first.text_content()!=header('Rhein',1):
                switch(page,'Rhein',1)
            switch(page,'Alpes',1)
            upgraded=jump(page)
            assert upgraded['visible'], 'Old citation hidden after upgrading'
            result.update(upgrade_jump_ms=upgraded['ms'],upgrade_visible=upgraded['visible'])
            assert snapshot(page)==state
            assert page.evaluate('window.peakCanvas')==1
        else:
            assert all(j['visible'] for j in jumps), 'Last-line citation hidden by mobile controls'
        return result
    finally:
        context.close()


def summarize(samples):
    med=statistics.median
    def column(name):
        return [round(med(group),2) for group in zip(*(s[name] for s in samples))]
    def combine(name):
        return med(x for s in samples for x in s[name])
    stats=dict(open_ms=column('open_ms'),switch_ms=combine('switch_ms'),jump_ms=combine('jump_ms'),
               heap_mib=column('heap_mib'),peak_canvas=max(s['peak_canvas'] for s in samples))
    stats['scroll']={k:med(s['scroll'][k] for s in samples) for k in samples[0]['scroll']}
    stats['visible_jumps']=sum(s['visible_jumps'] for s in samples)
    if 'upgrade_jump_ms' in samples[0]:
        stats['upgrade_jump_ms']=med(s['upgrade_jump_ms'] for s in samples)
        stats['upgrade_visible']=sum(s['upgrade_visible'] for s in samples)
    return stats


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--current',type=Path,default=Path('dist'))
    parser.add_argument('--previous',type=Path)
    parser.add_argument('--rounds',type=int,default=3)
    args=parser.parse_args()
    if args.rounds<1 or args.rounds>10:
        parser.error('Choose 1 to 10 rounds')
    with tempfile.TemporaryDirectory() as temp, serve() as (server,url),sync_playwright() as pw:
        files=Path(temp)
        sources={'current':args.current}
        if args.previous:
            sources['previous']=args.previous
        for key,source in sources.items():
            assert (source/'index.html').is_file(),source
            shutil.copytree(source,files/key)
            print(key,sorted(item.name for item in (files/key/'assets').glob('index-*.js'))[:3],flush=True)
        sizes={title:fixture(files,title,pages,body) for title,pages,body in BOOKS}
        print(json.dumps(sizes),flush=True)
        browser=pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER') or shutil.which('chromium'),
            args=['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        print('Chromium', browser.version, '390x844 DPR 2, no CPU throttle, rounds',args.rounds,flush=True)
        results={key:[] for key in sources}
        try:
            for i in range(args.rounds):
                # Alternate order to distribute host contention between builds.
                for key in (list(sources) if i%2 else list(reversed(sources))):
                    sample=run(browser,server,url,files/key,files,files/'current' if key=='previous' else None)
                    results[key].append(sample)
                    print(key,i+1,json.dumps(sample),flush=True)
        finally:
            browser.close()
        for key,samples in results.items():
            print(key,'medians',json.dumps(summarize(samples)),flush=True)


if __name__=='__main__':
    main()
