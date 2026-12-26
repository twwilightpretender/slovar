"""Measure reachable nodes after 30 searches. Run inside an isolated Electron."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from smoke import launch,ready,wait

def run(page, context):
    ready(page)
    page.wait_for_selector('[data-shortcut=everywhere]')
    if not page.evaluate("localStorage.getItem('pd-desktop-welcome-v1')"):page.click("#desktop-skip")
    client=context.new_cdp_session(page)
    def usage():
        # A closed dialog can keep the previous results alive until the next
        # paint. Sample both ends at the same point in the rendering cycle.
        page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        client.send('HeapProfiler.collectGarbage')
        count=client.send('Memory.getDOMCounters')
        count['jsMiB']=round(client.send('Runtime.getHeapUsage')['usedSize']/1048576,2)
        return count
    def search():
        page.click('[data-shortcut=everywhere]')
        page.fill('#global-query','book')
        page.evaluate("document.querySelector('#global-query').form.requestSubmit()")
        # Never retain an ElementHandle to a result, even in the test driver.
        wait(page,"!!document.querySelector('[data-group=dictionaries] .pj-hit')")
        page.evaluate("document.querySelector('#pd-global').close()")
        page.wait_for_selector('#pd-global',state='hidden')
        wait(page,'document.querySelector(".pj-results").childElementCount===0')
    for _ in range(4):search()
    before=usage()
    for _ in range(30):search()
    after=usage()
    print('Reachable counters before',before,'after',after)
    assert after['documents']<=before['documents']+1
    assert after['nodes']<before['nodes']+200
    assert after['jsEventListeners']<before['jsEventListeners']+25
    assert after['jsMiB']<before['jsMiB']+10
    print('PASS 30 search cycles with bounded live heap, documents and listeners')

if __name__=='__main__':
    with TemporaryDirectory() as work,sync_playwright() as pw:
        with launch(pw,Path(work)) as (page,_,_):
            page.click('#desktop-folder')
            ready(page)
        with launch(pw,Path(work)) as (page,_,_):run(page,page.context)
