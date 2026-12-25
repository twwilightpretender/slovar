"""Test the published downloads route without opening any external links."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(sys.argv[1] if len(sys.argv)>1 else 'dist').resolve()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('SLOVAR_BROWSER','/usr/bin/chromium'))
    for desc,width,os,ua,touch,expected in [
        ('Windows',1280,'Win32','Windows NT 10.0; Win64; x64',0,['windows']),
        ('ARM',960,'Win32','Windows NT 10.0; ARM64',0,[]),
        ('Mac',1060,'MacIntel','Macintosh; Intel Mac OS X',0,['arm','intel']),
        ('iPad',820,'MacIntel','Macintosh; Intel Mac OS X',5,[]),
        ('Android',390,'Linux','Android Mobile',5,[]),
        ('unknown',320,'X11','Linux',0,[]),
    ]:
        page=browser.new_page(viewport={'width':width,'height':910},user_agent=ua)
        page.add_init_script(f"""Object.defineProperties(navigator,{{
          platform: {{get:()=>'{os}'}},userAgentData:{{get:()=>undefined}},
          maxTouchPoints:{{get:()=>{touch}}}
        }})""")
        url='http://127.0.0.1:8743/slovar/desktop/'
        page.route(url,lambda r:r.fulfill(path=root/'desktop/index.html',content_type='text/html'))
        hits=[]
        page.on('request',lambda r:hits.append(r.url) if r.url!=url and r.url.startswith('http') else None)
        page.goto(url)
        assert page.locator('.matched').evaluate_all('(rows)=>rows.map(el=>el.dataset.platform)')==expected,desc
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),desc
        if touch:
            assert 'телефоне' in page.locator('#recommend').inner_text()
        assets=page.locator('.files a').evaluate_all('(rows)=>rows.map(a=>a.href)')
        assert len(set(assets))==6 and all(url.startswith('https://github.com/twwilightpretender/slovar/releases/download/') for url in assets)
        assert not hits
        if len(sys.argv)>2 and desc in ['Windows','Android']:
            page.screenshot(path=str(Path(sys.argv[2])/f'Platinum-Downloads-{desc}.png'),full_page=True)
        page.close()
        print('PASS',desc,width)
    browser.close()
