"""Electron shelf, statistics and personal archive check with generated local activity."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from smoke import launch, ready, wait, desktop


def seed(page):
    page.click('#desktop-folder')
    ready(page)
    editions = json.loads((desktop.parent/'src/editions/catalogue.json').read_text(encoding='utf8'))
    sample = [editions[i] for i in [9, 10, 25, 16, 2, 14, 23, 4, 17, 26]]
    return page.evaluate(r'''books => {
      localStorage.setItem('pd-desktop-welcome-v1','1');
      const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
      const known={en:new Set(),de:new Set(),fr:new Set()};
      const documents=books.map(({title,author,source,text,id:edition,language:l},i)=>{
        const id=crypto.randomUUID();
        localStorage.setItem('reader-text-v1:'+id,text);
        put('reader-view-v1:'+id,{editing:false,english:l==='en',german:l==='de',french:l==='fr'});
        put('reader-shelf-v1:'+id,{edition,updated:Date.now()-i*86400000,
          progress:[0,.67,.24,.46,.88,.15,.86,.54,.32,0][i],finished:i%6===0});
        const terms=text.toLowerCase().match(/[\p{L}]+/gu);
        terms.slice(0,Math.round(terms.length*[.8,.33,.15,.76,.1][i%5])).forEach(term=>known[l].add(term));
        return {id,title,author,source};
      });
      for(const [lang,words] of Object.entries(known))put('reader-known-v1:'+lang,[...words]);
      put('reader-library-v1',{documents,active:documents[0].id});
      const activity=[];
      for(let i=0;i<320;i++){
        const d=new Date();d.setDate(d.getDate()-i);
        if(i%9===5||i%21===16)continue;
        const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
        activity.push([day,documents[i%4].id,60000*(3+(i*13)%31)]);
      }
      put('reader-reading-time-v1',activity);
      return documents;
    }''', sample)


def shot(page,name):
    if target := os.getenv('SHELF_SCREENSHOTS'):
        page.evaluate('document.fonts.ready')
        page.screenshot(path=str(Path(target)/(name+'.png')))


def run(pw,profile):
    with launch(pw,profile) as (page,_,__):
        docs=seed(page)
    with launch(pw,profile) as (page,_,__):
        ready(page)
        page.set_viewport_size(dict(width=1280,height=900))
        page.click('#pd-launcher [data-pd-action=reader]')
        page.wait_for_selector('#reader-shelf-open')
        total='''() => JSON.parse(localStorage.getItem('reader-reading-time-v1')).reduce((n,r)=>n+r[2],0)'''
        before=page.evaluate(total)
        page.wait_for_timeout(2400)
        page.click('#reader-shelf-open')
        wait(page, 'document.querySelectorAll(".shelf-score").length===10 && [...document.querySelectorAll(".shelf-score")].every(e=>e.textContent.includes("%"))')
        after=page.evaluate(total)
        print('Reading delta',after-before)
        shot(page,'shelves')
        assert 0<after-before<6000
        assert page.locator('.shelf-lesson').count()==10
        assert page.locator('.shelf-finish[aria-pressed=true]').count()==2
        page.click('#reader-shelf-stats')
        shot(page,'stats')
        for period,cols in [('week',7),('month',30),('year',12)]:
            page.click(f'.shelf-switch [data-period={period}]')
            assert page.locator('.shelf-graph > div').count()==cols
            bars = page.locator('.shelf-graph button')
            assert bars.count() == cols
            bars.last.focus()
            bars.last.press('Home')
            assert bars.first.get_attribute('aria-pressed') == 'true'
            assert page.inner_text('.shelf-chart-head strong') == bars.first.get_attribute('aria-label')
            bars.first.press('ArrowRight')
            assert bars.nth(1).get_attribute('aria-pressed') == 'true'
            assert page.inner_text('.shelf-chart-head strong') == bars.nth(1).get_attribute('aria-label')
        page.wait_for_timeout(1600)
        page.set_viewport_size(dict(width=760,height=650))
        shot(page,'stats-small')
        page.click('#reader-shelf-books')
        shot(page,'shelves-small')
        assert page.evaluate('document.querySelector(".shelf-body").scrollWidth<=document.querySelector(".shelf-body").clientWidth')
        page.select_option('#reader-shelf-filter','read')
        assert page.locator('.shelf-card').count()==2
        page.select_option('#reader-shelf-filter','all')
        page.select_option('#reader-shelf-sort','easy')
        levels=[int(text.split()[-1].strip('%')) for text in page.locator('.shelf-score').all_text_contents()]
        assert levels==sorted(levels,reverse=True)
        page.fill('#reader-shelf-search',docs[2]['title'])
        assert page.locator('.shelf-card').count()==1
        page.click('.shelf-card .shelf-finish')
        assert page.evaluate(total)==after
        page.click('.shelf-go')
        wait(page,'JSON.parse(localStorage.getItem("reader-library-v1")).active==='+json.dumps(docs[2]['id']))
        print('Filters, difficulty, reading, pause, viewport and navigation passed')
        cdp=page.context.browser.new_browser_cdp_session()
        cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
        page.click('#reader-settings-toggle')
        page.click('#reader-archive-export')
        for _ in range(100):
            if list(profile.glob('*.slovar-archive')): break
            page.wait_for_timeout(100)
        [archive]=list(profile.glob('*.slovar-archive'))
        raw=archive.read_bytes()
        manifest=json.loads(raw[12:12+int.from_bytes(raw[8:12],'little')])
        exported=dict(manifest['storage'])
        assert 'reader-reading-time-v1' in exported
    new=profile/'second-profile'
    new.mkdir()
    with launch(pw,new) as (page,_,__):
        assert page.evaluate('localStorage.getItem("reader-reading-time-v1")') is None
        page.click('#desktop-transfer')
        with page.expect_file_chooser() as picker:
            page.click('#desktop-reader-archive')
        picker.value.set_files(archive)
        page.click('#reader-archive-restore')
        page.wait_for_event('load')
        if page.locator('#desktop-welcome[open]').count():
            page.click('#desktop-skip')
        page.click('#pd-launcher [data-pd-action=reader]')
        page.click('#reader-shelf-open')
        assert page.locator('.shelf-finish[aria-pressed=true]').count()==3
        assert page.locator('.shelf-lesson').count()==10
        assert page.evaluate('Object.entries(localStorage).some(([k,v])=>k.endsWith("reader-reading-time-v1")&&JSON.parse(v).length>250)')
        print('Personal book activity and lesson links restored into an isolated profile')


if __name__=='__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        run(pw,Path(folder))
